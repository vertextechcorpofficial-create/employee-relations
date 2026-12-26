import { z } from "zod";

export function getGMT8Timestamp(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string): string =>
    parts.find((p) => p.type === type)?.value ?? "00";

  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
}

export const CONCERN_STATUS_VALUES = [
  "PENDING",
  "IN_REVIEW",
  "RESOLVED",
  "DISMISSED",
] as const;

export const ConcernStatusEnum = z.enum(CONCERN_STATUS_VALUES);
export type ConcernStatus = z.infer<typeof ConcernStatusEnum>;

export const ConcernSchema = z.object({
  id: z.number().optional(),
  user_id: z.number(),
  subject_of_concern: z.string().min(1),
  concern: z.string().min(1),
  is_anonymous: z.boolean().default(false),
  status: z.string().default("PENDING"),
  created_at: z.string().nullable().optional(),
  created_by: z.number().nullable().optional(),
});

export type Concern = z.infer<typeof ConcernSchema>;

export const CreateConcernSchema = z.object({
  user_id: z.number(),
  subject_of_concern: z.string().min(1, "Subject is required"),
  concern: z.string().min(1, "Concern description is required"),
  is_anonymous: z.boolean().default(false),
  created_at: z.string().optional(),
});

export type CreateConcernInput = z.infer<typeof CreateConcernSchema>;

export const UpdateConcernSchema = ConcernSchema.omit({
  id: true,
  created_at: true,
}).partial();

export type UpdateConcernInput = z.infer<typeof UpdateConcernSchema>;

/** What staff may change on their own concern: its subject, text and whether it is anonymous. HR sets the status. */
export const OwnConcernUpdateSchema = z.object({
  subject_of_concern: z.string().min(1, "Subject is required").optional(),
  concern: z.string().min(1, "Concern description is required").optional(),
  is_anonymous: z.boolean().optional(),
});

export const ConcernAttachmentSchema = z.object({
  id: z.number().optional(),
  concern_id: z.number(),
  file_path: z.string(),
  file_name: z.string(),
  file_type: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  created_by: z.number().nullable().optional(),
});

export type ConcernAttachment = z.infer<typeof ConcernAttachmentSchema>;

export interface UploadedFileResult {
  file_id: string;
  file_url: string;
  filename_download: string;
  filesize?: number;
  type?: string;
}
