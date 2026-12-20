import { NextRequest, NextResponse } from "next/server";
import { taskService } from "../../../../modules/er/tasks/services/taskService";
import { CreateTaskSchema } from "../../../../modules/er/tasks/type";
import { signedInUserId } from "@/lib/er-signed-in-user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Always the signed-in person's tasks (created by them or given to them); a userId in the address is ignored.
    const userId = await signedInUserId();
    if (!userId) {
      return NextResponse.json({ message: "Not signed in" }, { status: 401 });
    }

    const tasks = await taskService.fetchAll(userId);
    return NextResponse.json(tasks, { status: 200 });
  } catch (error) {
    console.error("Error fetching tasks:", error);
    return NextResponse.json({ message: "Failed to fetch tasks" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await signedInUserId();
    if (!userId) {
      return NextResponse.json({ message: "Not signed in" }, { status: 401 });
    }
    const body = await request.json();
    // The signed-in person is always the task's creator; assignees may be anyone.
    const validatedData = CreateTaskSchema.parse({ ...body, user_id: userId });

    const newTask = await taskService.create(validatedData);
    return NextResponse.json(newTask, { status: 201 });
  } catch (error) {
    const err = error as Error & { errors?: unknown };
    console.error("Error creating task:", err);
    if (err.name === "ZodError") {
      return NextResponse.json({ message: "Validation error", errors: err.errors }, { status: 400 });
    }
    return NextResponse.json({ message: "Failed to create task" }, { status: 500 });
  }
}
