import { NextRequest, NextResponse } from "next/server";
import { OvertimeService } from "@/modules/er/application/overtime/services/overtimeService";
import { UpdateOvertimeSchema } from "@/modules/er/application/overtime/types";
import { findOwnRecord, isPending, signedInUserId } from "@/lib/er-signed-in-user";
import { ZodError } from "zod";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ overtimeId: string }> }
) {
  const userId = await signedInUserId();

  if (!userId) return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });

  const overtimeId = (await params).overtimeId;

  // Only the signed-in person's own request; any other id answers "not found". Only while it is still pending.
  const own = await findOwnRecord("overtime_request", overtimeId, "user_id", userId, ["status"]);
  if (!own) {
    return NextResponse.json({ ok: false, message: "Overtime request not found" }, { status: 404 });
  }
  if (!isPending(own)) {
    return NextResponse.json({ ok: false, message: "Only a pending overtime request can be changed" }, { status: 409 });
  }

  try {
    const body = await req.json();
    // The request stays with the person who filed it (their department is looked up again from them), and a change
    // restarts its approval at the first level; the form's values for these are ignored.
    const validatedData = UpdateOvertimeSchema.parse({ ...body, user_id: userId });
    delete validatedData.department_id;
    validatedData.current_approval_level = 1;

    const updatedRequest = await OvertimeService.update(parseInt(overtimeId), validatedData);
    return NextResponse.json({ ok: true, data: updatedRequest });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json({ ok: false, message: "Validation error", errors: error.issues }, { status: 400 });
    }
    return NextResponse.json({ ok: false, message: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
