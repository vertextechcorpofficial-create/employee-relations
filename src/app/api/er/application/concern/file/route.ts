import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { directusFileIdFromPath, directusFileUrl } from "@/lib/directus-file";

const COOKIE_NAME = "vos_access_token";
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL;

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const rawPath = req.nextUrl.searchParams.get("path");
  if (!rawPath) {
    return NextResponse.json({ ok: false, message: "Missing path parameter" }, { status: 400 });
  }

  // Only a Directus file (its id, "/assets/<id>" or this Directus's own /assets/<id> address) may be fetched.
  const fileId = directusFileIdFromPath(rawPath);
  if (!fileId) {
    return NextResponse.json({ ok: false, message: "Not a file path" }, { status: 400 });
  }

  const staticToken = process.env.DIRECTUS_STATIC_TOKEN;
  if (!staticToken || !API_BASE_URL) {
    return NextResponse.json({ ok: false, message: "Server configuration error" }, { status: 500 });
  }

  try {
    const fileUrl = directusFileUrl(fileId);
    const fileRes = await fetch(fileUrl, {
      headers: { Authorization: `Bearer ${staticToken}` },
    });

    if (!fileRes.ok) {
      return NextResponse.json(
        { ok: false, message: `File fetch failed: ${fileRes.statusText}` },
        { status: fileRes.status },
      );
    }

    const contentType = fileRes.headers.get("content-type") || "application/octet-stream";
    const contentDisposition = fileRes.headers.get("content-disposition") || "inline";
    const arrayBuffer = await fileRes.arrayBuffer();

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": contentDisposition,
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error: unknown) {
    console.error("[Concern File Proxy] Error:", error);
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }
}
