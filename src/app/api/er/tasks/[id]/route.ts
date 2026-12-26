import { NextRequest, NextResponse } from "next/server";
import { taskService } from "../../../../../modules/er/tasks/services/taskService";
import { UpdateTaskSchema } from "../../../../../modules/er/tasks/type";
import { signedInUserId } from "@/lib/er-signed-in-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = (await params).id;
    const userId = await signedInUserId();
    if (!userId) {
      return NextResponse.json({ message: "Not signed in" }, { status: 401 });
    }
    if (!(await taskService.isCreatorOrAssignee(id, userId))) {
      return NextResponse.json({ message: "Task not found" }, { status: 404 });
    }
    const body = await request.json();
    const validatedData = UpdateTaskSchema.parse(body);
    delete validatedData.user_id; // the creator stays the creator

    const updatedTask = await taskService.update(id, validatedData);
    return NextResponse.json(updatedTask, { status: 200 });
  } catch (error) {
    const err = error as Error & { errors?: unknown };
    console.error("Error updating task:", err);
    if (err.name === "ZodError") {
      return NextResponse.json({ message: "Validation error", errors: err.errors }, { status: 400 });
    }
    return NextResponse.json({ message: "Failed to update task" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = (await params).id;
    const userId = await signedInUserId();
    if (!userId) {
      return NextResponse.json({ message: "Not signed in" }, { status: 401 });
    }
    if (!(await taskService.isCreatorOrAssignee(id, userId))) {
      return NextResponse.json({ message: "Task not found" }, { status: 404 });
    }
    await taskService.delete(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("Error deleting task:", error);
    return NextResponse.json({ message: "Failed to delete task" }, { status: 500 });
  }
}
