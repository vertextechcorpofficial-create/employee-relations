import { NextRequest, NextResponse } from "next/server";
import { COEService } from "@/modules/er/application/coe/services/coeService";
import { OwnCOEUpdateSchema } from "@/modules/er/application/coe/type";
import { findOwnRecord, isPending, signedInUserId } from "@/lib/er-signed-in-user";
import { ZodError } from "zod";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ coeId: string }> }
) {
  const userId = await signedInUserId();
  const { coeId } = await params;

  if (!userId) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  // Only the signed-in person's own request; any other id answers "not found". Only while it is still pending.
  const own = await findOwnRecord("coe_requests", coeId, "employee_id", userId, ["status"]);
  if (!own) {
    return NextResponse.json({ ok: false, message: "COE request not found" }, { status: 404 });
  }
  if (!isPending(own)) {
    return NextResponse.json({ ok: false, message: "Only a pending COE request can be changed or cancelled" }, { status: 409 });
  }

  try {
    const body = await req.json();
    // Staff change their purpose and remarks or cancel; approving and HR's fields are not theirs to set.
    const validatedData = OwnCOEUpdateSchema.parse(body);

    const updatedRequest = await COEService.update(parseInt(coeId), validatedData);
    return NextResponse.json({ ok: true, data: updatedRequest });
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
