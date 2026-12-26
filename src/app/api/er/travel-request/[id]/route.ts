/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { isOwnRecord, signedInUserId } from "@/lib/er-signed-in-user";
import {
  fetchTravelRequestById,
  fetchTravelRequestBudgets,
  updateTravelRequestStatus,
  deleteTravelRequest
} from "@/modules/er/travel-request/services/travel-request.service";

// This staff page works only on the signed-in person's own travel requests: any other id answers "not found".
// Approving and rejecting are done on HR's travel request approval page.
const notFound = () => NextResponse.json({ message: "Travel request not found" }, { status: 404 });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await signedInUserId();
    if (!userId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const p = await params;
    const id = Number(p.id);
    if (!id) return NextResponse.json({ message: "Invalid ID" }, { status: 400 });

    if (!(await isOwnRecord("travel_request", id, "user_id", userId))) return notFound();

    const travelRequest = await fetchTravelRequestById(id);

    // Also fetch budgets if needed
    let budgets: any[] = [];
    if (travelRequest.requires_budget) {
      budgets = await fetchTravelRequestBudgets(id);
    }

    return NextResponse.json({ data: { ...travelRequest, budgets } }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await signedInUserId();
    if (!userId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const p = await params;
    const id = Number(p.id);
    if (!id) return NextResponse.json({ message: "Invalid ID" }, { status: 400 });

    if (!(await isOwnRecord("travel_request", id, "user_id", userId))) return notFound();

    const body = await request.json();
    if (!body.status) {
      return NextResponse.json({ message: "Status is required" }, { status: 400 });
    }
    // Staff may only cancel their own request.
    if (body.status !== "cancelled") {
      return NextResponse.json(
        { message: "You can only cancel your own travel request; approving is done on HR's travel request approval page" },
        { status: 400 }
      );
    }

    const updated = await updateTravelRequestStatus(
      id,
      body.status,
      userId,
      body.remarks || body.approval_remarks
    );
    return NextResponse.json({ data: updated }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await signedInUserId();
    if (!userId) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const p = await params;
    const id = Number(p.id);
    if (!id) return NextResponse.json({ message: "Invalid ID" }, { status: 400 });

    if (!(await isOwnRecord("travel_request", id, "user_id", userId))) return notFound();

    await deleteTravelRequest(id);
    return NextResponse.json({ message: "Deleted successfully" }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ message: error.message || "Internal Server Error" }, { status: 500 });
  }
}
