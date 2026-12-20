import { NextRequest, NextResponse } from "next/server";
import { ConcernService } from "@/modules/er/application/concern/services/concernService";
import { OwnConcernUpdateSchema } from "@/modules/er/application/concern/type";
import { isOwnRecord, signedInUserId } from "@/lib/er-signed-in-user";
import { ZodError } from "zod";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ concernId: string }> }
) {
  const userId = await signedInUserId();
  const { concernId } = await params;

  if (!userId) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  // Only the signed-in person's own concern; any other id answers "not found".
  if (!(await isOwnRecord("employee_concerns", concernId, "user_id", userId))) {
    return NextResponse.json({ ok: false, message: "Concern not found" }, { status: 404 });
  }

  try {
    const body = await req.json();
    // Staff change the text of their concern only; its status and owner are not theirs to set.
    const validatedData = OwnConcernUpdateSchema.parse(body);

    const updatedConcern = await ConcernService.update(parseInt(concernId), validatedData);
    return NextResponse.json({ ok: true, data: updatedConcern });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json({ ok: false, message: "Validation error", errors: error.issues }, { status: 400 });
    }
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
