// The signed-in staff member's id for the Employee Relations (ER) data routes. ER pages are each person's own space
// (their attendance, tasks, leave, requests), so these routes take the id from the sign-in, never from the address or
// the form, and change a record only when it is the person's own.
// The middleware has already checked the sign-in before a data route runs.
import { cookies } from "next/headers";
import { COOKIE_NAME, decodeJwtPayload } from "@/lib/auth-utils";

/** The signed-in user's id, or null when there is no usable sign-in. */
export async function signedInUserId(): Promise<number | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = decodeJwtPayload(token) as Record<string, unknown> | null;
  const id = Number(payload?.sub ?? payload?.user_id ?? payload?.userId ?? payload?.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * The Directus record `collection/id` (its `ownerField` plus `fields`) when it belongs to the user, that is its
 * `ownerField` holds the user's id; otherwise null. An id that is not a whole number, an unknown record or one that
 * cannot be read all count as "not theirs".
 */
export async function findOwnRecord(
  collection: string,
  id: string | number,
  ownerField: string,
  userId: number,
  fields: string[] = [],
): Promise<Record<string, unknown> | null> {
  const recordId = Number(id);
  if (!Number.isInteger(recordId) || recordId <= 0) return null;
  const headers: Record<string, string> = {};
  if (process.env.DIRECTUS_STATIC_TOKEN) headers.Authorization = `Bearer ${process.env.DIRECTUS_STATIC_TOKEN}`;
  try {
    const wanted = [ownerField, ...fields].join(",");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/items/${collection}/${recordId}?fields=${wanted}`, {
      headers,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const record = (await res.json())?.data;
    return record && Number(record[ownerField]) === userId ? record : null;
  } catch {
    return null;
  }
}

/** Whether the Directus record `collection/id` belongs to the user (see findOwnRecord). */
export async function isOwnRecord(collection: string, id: string | number, ownerField: string, userId: number): Promise<boolean> {
  return (await findOwnRecord(collection, id, ownerField, userId)) !== null;
}

/** Whether a request is still waiting for a decision, the only time staff may change or cancel it. */
export function isPending(record: Record<string, unknown>): boolean {
  return String(record.status ?? "").toLowerCase() === "pending";
}
