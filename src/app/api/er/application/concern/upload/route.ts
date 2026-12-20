import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";

const COOKIE_NAME = "vos_access_token";
const DIRECTUS_URL = process.env.NEXT_PUBLIC_API_BASE_URL;
const FOLDER_NAME = "employee_concern";

export const runtime = "nodejs";

// The same file types the concern form offers. Anything else (a web page, an SVG image) is refused: files are shown on
// the site itself, where such a file could run a script for whoever opens it.
const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
  "video/x-matroska",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];
const ALLOWED_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png", ".gif", ".webp", ".mp4", ".webm", ".mov", ".avi", ".mkv", ".doc", ".docx"];

function isAllowedFile(filename: string, mimeType: string): boolean {
  const ext = filename.includes(".") ? filename.substring(filename.lastIndexOf(".")).toLowerCase() : "";
  return ALLOWED_EXTENSIONS.includes(ext) && (ALLOWED_MIME_TYPES.includes(mimeType) || mimeType === "application/octet-stream");
}

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!DIRECTUS_URL) {
    return NextResponse.json({ error: "Upstream API not configured" }, { status: 500 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!isAllowedFile(file.name, file.type)) {
      return NextResponse.json(
        { error: "Invalid file type. Only PDF, Word, image (JPG, PNG, GIF, WEBP) and video files are allowed." },
        { status: 400 },
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: "File size exceeds 10MB limit" }, { status: 400 });
    }

    const staticToken = process.env.DIRECTUS_STATIC_TOKEN;
    const directusForm = new FormData();
    directusForm.append("file", file, file.name);

    const uploadRes = await fetch(`${DIRECTUS_URL}/files`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staticToken}`,
      },
      body: directusForm,
    });

    if (!uploadRes.ok) {
      const errText = await uploadRes.text();
      throw new Error(`Directus upload failed: ${uploadRes.status} - ${errText}`);
    }

    const uploadData = await uploadRes.json();
    const fileId = uploadData.data?.id;

    if (fileId) {
      const folderRes = await fetch(
        `${DIRECTUS_URL}/folders?filter[name][_eq]=${FOLDER_NAME}`,
        { headers: { Authorization: `Bearer ${staticToken}` } },
      );
      const folderData = await folderRes.json();
      const folderId =
        folderData.data && folderData.data.length > 0
          ? folderData.data[0].id
          : undefined;

      if (folderId) {
        await fetch(`${DIRECTUS_URL}/files/${fileId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${staticToken}`,
          },
          body: JSON.stringify({ folder: folderId }),
        });
      }
    }

    return NextResponse.json({
      success: true,
      file_id: fileId,
      file_url: `/assets/${fileId}`,
      filename_download: uploadData.data?.filename_download || file.name,
      filesize: uploadData.data?.filesize,
      type: uploadData.data?.type,
    });
  } catch (error) {
    console.error("[Concern upload] error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to upload file" },
      { status: 500 },
    );
  }
}
