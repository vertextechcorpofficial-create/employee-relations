import { NextRequest, NextResponse } from "next/server";
import { signedInUserId } from "@/lib/er-signed-in-user";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getAuthHeader(): Record<string, string> {
  if (process.env.DIRECTUS_STATIC_TOKEN) {
    return {
      Authorization: `Bearer ${process.env.DIRECTUS_STATIC_TOKEN}`,
    };
  }
  return {};
}

export async function POST(request: NextRequest) {
  try {
    // Always filed for the signed-in person; a userId in the form is ignored.
    const userId = await signedInUserId();
    if (!userId) {
      return NextResponse.json({ message: "Not signed in" }, { status: 401 });
    }

    const formData = await request.formData();

    const logDate = formData.get("logDate");
    const reason = formData.get("reason");
    const proofs = formData.getAll("proof") as File[];

    // Time fields
    const time_in = formData.get("time_in") as string | null;
    const lunch_start = formData.get("lunch_start") as string | null;
    const lunch_end = formData.get("lunch_end") as string | null;
    const break_start = formData.get("break_start") as string | null;
    const break_end = formData.get("break_end") as string | null;
    const time_out = formData.get("time_out") as string | null;
    const time_out_next_day = formData.get("time_out_next_day") === "true";

    if (!userId || !logDate || !reason) {
      return NextResponse.json(
        { message: "Missing required fields" },
        { status: 400 }
      );
    }

    // Step 1: Upload files to Directus if there are any
    const uploadedFileIds: string[] = [];

    for (const file of proofs) {
      const fileFormData = new FormData();
      fileFormData.append("file", file);
      // Optional: add a folder id if needed, e.g., fileFormData.append("folder", "FOLDER_ID");

      const uploadResponse = await fetch(`${API_BASE_URL}/files`, {
        method: "POST",
        headers: {
          ...getAuthHeader(),
          // Note: DO NOT set Content-Type here, let fetch handle the boundary for FormData
        },
        body: fileFormData,
      });

      if (!uploadResponse.ok) {
        const errorText = await uploadResponse.text();
        console.error("Directus file upload error:", uploadResponse.status, errorText);
        throw new Error(`Failed to upload file: ${file.name}`);
      }

      const uploadData = await uploadResponse.json();
      if (uploadData.data && uploadData.data.id) {
        uploadedFileIds.push(uploadData.data.id);
      }
    }

    let finalReason = String(reason);
    if (time_out && time_out_next_day) {
      const logDatePart = String(logDate).split("T")[0];
      const parts = logDatePart.split("-");
      let nextDateStr = "";
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        d.setDate(d.getDate() + 1);
        nextDateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }
      const nextDayTag = nextDateStr
        ? `[Time Out: Next Day (${nextDateStr})]`
        : "[Time Out: Next Day (+1d)]";
      if (!finalReason.includes("[Time Out: Next Day")) {
        finalReason = `${nextDayTag}\n${finalReason}`;
      }
    }

    const payload: Record<string, unknown> = {
      user_id: Number(userId),
      log_date: logDate,
      reason: finalReason,
      status: "pending",
    };

    if (time_in) payload.time_in = time_in;
    if (lunch_start) payload.lunch_start = lunch_start;
    if (lunch_end) payload.lunch_end = lunch_end;
    if (break_start) payload.break_start = break_start;
    if (break_end) payload.break_end = break_end;
    if (time_out) payload.time_out = time_out;

    // Step 1.5: Fetch original attendance log to store "old_" values
    try {
      const logResponse = await fetch(
        `${API_BASE_URL}/items/attendance_log?filter[user_id][_eq]=${userId}&filter[log_date][_eq]=${logDate}`,
        { headers: getAuthHeader() }
      );
      if (logResponse.ok) {
        const logData = await logResponse.json();
        const existingLog = logData.data?.[0];
        if (existingLog) {
          payload.old_time_in = existingLog.time_in || null;
          payload.old_lunch_start = existingLog.lunch_start || null;
          payload.old_lunch_end = existingLog.lunch_end || null;
          payload.old_break_start = existingLog.break_start || null;
          payload.old_break_end = existingLog.break_end || null;
          payload.old_time_out = existingLog.time_out || null;
        }
      }
    } catch (err) {
      console.warn("Failed to fetch existing attendance log for snapshot:", err);
    }

    const recordResponse = await fetch(`${API_BASE_URL}/items/attendance_change_request`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeader(),
      },
      body: JSON.stringify(payload),
    });

    if (!recordResponse.ok) {
      const errorText = await recordResponse.text();
      console.error("Directus record creation error:", recordResponse.status, errorText);
      throw new Error(`Failed to create change request record in Directus`);
    }

    const recordData = await recordResponse.json();
    const newRecordId = recordData.data.id;

    // Step 3: Explicitly create junction records in attendance_change_request_files
    if (uploadedFileIds.length > 0) {
      const junctionPayload = uploadedFileIds.map((fileId) => ({
        attendance_change_request_id: newRecordId,
        directus_files_id: fileId,
      }));

      const junctionResponse = await fetch(`${API_BASE_URL}/items/attendance_change_request_files`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeader(),
        },
        // Directus allows bulk creation by passing an array of objects
        body: JSON.stringify(junctionPayload),
      });

      if (!junctionResponse.ok) {
        const errorText = await junctionResponse.text();
        console.error("Directus junction table error:", junctionResponse.status, errorText);
        // We log the error but don't fail the whole request since the main record was created
      }
    }

    return NextResponse.json(
      { success: true, data: recordData.data },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error submitting attendance change request:", error);
    const message = error instanceof Error ? error.message : "Failed to submit request";
    return NextResponse.json({ message }, { status: 500 });
  }
}
