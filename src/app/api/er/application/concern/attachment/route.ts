import { NextRequest, NextResponse } from "next/server";
import { ConcernService } from "@/modules/er/application/concern/services/concernService";
import { isOwnRecord, signedInUserId } from "@/lib/er-signed-in-user";
import { z } from "zod";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

const CreateAttachmentSchema = z.object({
  concern_id: z.number(),
  file_path: z.string().min(1),
  file_name: z.string().min(1),
  file_type: z.string().nullable().optional(),
});

/** Only the signed-in person's own concern has files they may list or add; any other concern answers "not found". */
const concernNotFound = () => NextResponse.json({ ok: false, message: "Concern not found" }, { status: 404 });

export async function GET(req: NextRequest) {
  const userId = await signedInUserId();

  if (!userId) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const concernId = req.nextUrl.searchParams.get("concern_id");
  if (!concernId) {
    return NextResponse.json({ ok: false, message: "Missing concern_id parameter" }, { status: 400 });
  }

  if (!(await isOwnRecord("employee_concerns", concernId, "user_id", userId))) {
    return concernNotFound();
  }

  try {
    const attachments = await ConcernService.fetchAttachments(parseInt(concernId));
    return NextResponse.json({ ok: true, data: attachments });
  } catch (error: unknown) {
    console.error("[GET attachments] error:", error);
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const userId = await signedInUserId();

  if (!userId) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const validated = CreateAttachmentSchema.parse(body);

    if (!(await isOwnRecord("employee_concerns", validated.concern_id, "user_id", userId))) {
      return concernNotFound();
    }

    const staticToken = process.env.DIRECTUS_STATIC_TOKEN;
    const res = await fetch(`${API_BASE_URL}/items/employee_concern_attachments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${staticToken}`,
      },
      body: JSON.stringify({
        concern_id: validated.concern_id,
        file_path: validated.file_path,
        file_name: validated.file_name,
        file_type: validated.file_type ?? null,
        created_by: userId,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "Unknown error");
      throw new Error(`Failed to create attachment: ${res.statusText} (${res.status}) - ${errText}`);
    }

    const { data: created } = await res.json();
    return NextResponse.json({ ok: true, data: created });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ ok: false, message: "Validation error", errors: error.issues }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}
