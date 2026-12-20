// Run: npm test  (or: node --experimental-test-module-mocks --import ./scripts/node-test-hooks.mjs --test src/lib/__tests__/er-own-requests.test.ts)
// Employee Relations (ER) request pages (overtime, undertime, certificate of employment, concerns, travel): a staff
// member files and changes their OWN requests only. Filing is always for the signed-in person; changing or cancelling
// works only on their own request, only while it is pending, and cannot move it to someone else, approve it or fill in
// HR's or the approver's fields. Lists show only their own; uploads take only the file types the page offers. Routes
// are called directly; the fake Directus records every request.
import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { NextRequest } from "next/server";

const DIRECTUS = "http://directus.test";
process.env.NEXT_PUBLIC_API_BASE_URL = DIRECTUS;
process.env.DIRECTUS_STATIC_TOKEN = "static-test-token";

const ME = 7; // the signed-in staff member
const OTHER = 8; // a colleague
const token = (sub: number) => `h.${Buffer.from(JSON.stringify({ sub: String(sub), role: "USER" })).toString("base64url")}.s`;
const signedIn = token(ME);
const noIdSignIn = `h.${Buffer.from(JSON.stringify({ role: "USER" })).toString("base64url")}.s`; // a sign-in without a user id
let currentSignIn = signedIn;

type Row = Record<string, unknown>;
type Call = { method: string; path: string; query: URLSearchParams; body: unknown };
let calls: Call[] = [];
let rows: Record<string, Row[]> = {};

const ID_FIELD: Record<string, string> = {
  overtime_request: "overtime_id",
  undertime_request: "undertime_id",
  travel_request: "travel_id",
  user: "user_id",
};
const idOf = (collection: string, row: Row) => row[ID_FIELD[collection] ?? "id"];

function freshRows(): Record<string, Row[]> {
  const ot = { request_date: "2026-12-01", sched_timeout: "17:00", ot_from: "17:00", ot_to: "18:00", duration_minutes: 60, status: "pending" };
  const ut = { request_date: "2026-12-01", sched_timeout: "17:00", actual_timeout: "16:00", duration_minutes: 60, status: "pending" };
  return {
    overtime_request: [
      { overtime_id: 80, user_id: OTHER, purpose: "colleague's", ...ot },
      { overtime_id: 81, user_id: ME, purpose: "mine", ...ot },
      { overtime_id: 82, user_id: ME, purpose: "mine, approved", ...ot, status: "approved" },
    ],
    undertime_request: [
      { undertime_id: 90, user_id: OTHER, reason: "colleague's", ...ut },
      { undertime_id: 91, user_id: ME, reason: "mine", ...ut },
      { undertime_id: 92, user_id: ME, reason: "mine, approved", ...ut, status: "approved" },
    ],
    coe_requests: [
      { id: 100, employee_id: OTHER, purpose: "colleague's", status: "PENDING" },
      { id: 101, employee_id: ME, purpose: "mine", status: "PENDING" },
      { id: 102, employee_id: ME, purpose: "mine, approved", status: "APPROVED" },
    ],
    travel_request: [
      { travel_id: 130, user_id: OTHER, purpose: "colleague's trip", status: "pending", requires_budget: false },
      { travel_id: 131, user_id: ME, purpose: "my trip", status: "pending", requires_budget: false },
    ],
    employee_concerns: [
      { id: 110, user_id: OTHER, subject_of_concern: "colleague's", concern: "x", status: "PENDING" },
      { id: 111, user_id: ME, subject_of_concern: "mine", concern: "y", status: "PENDING" },
    ],
    employee_concern_attachments: [
      { id: 120, concern_id: 110, file_path: "f0000000-0000-4000-8000-000000000120", file_name: "colleague.pdf" },
      { id: 121, concern_id: 111, file_path: "f0000000-0000-4000-8000-000000000121", file_name: "mine.pdf" },
    ],
    user: [
      { user_id: OTHER, user_department: 14 },
      { user_id: ME, user_department: 14 },
    ],
  };
}

/** Rows of a collection matching the simple filters in a query (filter[field][_eq] / [_in]). */
function matching(collection: string, query: URLSearchParams): Row[] {
  let list = rows[collection] ?? [];
  for (const [key, value] of query) {
    const m = key.match(/^filter\[([a-z_]+)\]\[(_eq|_in)\]$/);
    if (m) list = list.filter((row) => (m[2] === "_in" ? value.split(",") : [value]).includes(String(row[m[1]])));
  }
  const json = query.get("filter");
  if (json) {
    const walk = (f: Row): ((r: Row) => boolean) => {
      const tests = Object.entries(f).map(([field, cond]) => {
        const c = cond as Row;
        if ("_eq" in c) return (r: Row) => String(r[field]) === String(c._eq);
        if ("_in" in c) return (r: Row) => (c._in as unknown[]).map(String).includes(String(r[field]));
        return () => true;
      });
      return (r) => tests.every((t) => t(r));
    };
    list = list.filter(walk(JSON.parse(json)));
  }
  return list;
}

const originalFetch = globalThis.fetch;
type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const routes: Record<string, Record<string, Handler>> = {};

before(async () => {
  // ER routes read the sign-in cookie through next/headers; outside Next there is no request scope, so it is faked.
  mock.module("next/headers", {
    namedExports: { cookies: async () => ({ get: (name: string) => (name === "vos_access_token" ? { name, value: currentSignIn } : undefined) }) },
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown = null;
    if (typeof init?.body === "string") {
      try { body = JSON.parse(init.body); } catch { body = init.body; }
    }
    calls.push({ method, path: url.pathname, query: url.searchParams, body });
    // File uploads (Directus /files) and the folder lookup that follows them.
    if (url.pathname === "/files" && method === "POST") {
      const file = (init?.body as FormData).get("file") as File;
      return Response.json({ data: { id: "f0000000-0000-4000-8000-000000000777", filename_download: file.name, type: file.type } });
    }
    if (url.pathname === "/folders") return Response.json({ data: [] });
    const one = url.pathname.match(/^\/items\/([a-z_]+)\/([^/]+)$/);
    const many = url.pathname.match(/^\/items\/([a-z_]+)$/);
    const collection = (one ?? many)?.[1];
    if (!collection) return Response.json({ errors: [{ message: "no route" }] }, { status: 404 });
    if (one) {
      const row = (rows[collection] ?? []).find((r) => String(idOf(collection, r)) === one[2]);
      if (method === "DELETE") return new Response(null, { status: 204 });
      if (!row) return Response.json({ errors: [{ message: "Forbidden" }] }, { status: 403 });
      if (method === "PATCH") return Response.json({ data: { ...row, ...(body as Row) } });
      return Response.json({ data: row });
    }
    if (method === "POST") return Response.json({ data: { [ID_FIELD[collection] ?? "id"]: 999, ...(body as Row) } });
    return Response.json({ data: matching(collection, url.searchParams) });
  }) as typeof fetch;

  const load = async (name: string, modulePath: string) => {
    routes[name] = (await import(modulePath)) as Record<string, Handler>;
  };
  await load("overtime", "@/app/api/er/application/overtime/route");
  await load("overtimeById", "@/app/api/er/application/overtime/[overtimeId]/route");
  await load("undertime", "@/app/api/er/application/undertime/route");
  await load("undertimeById", "@/app/api/er/application/undertime/[undertimeId]/route");
  await load("coeById", "@/app/api/er/application/coe/[coeId]/route");
  await load("concernById", "@/app/api/er/application/concern/[concernId]/route");
  await load("attachment", "@/app/api/er/application/concern/attachment/route");
  await load("coeList", "@/app/api/er/application/coe/route");
  await load("concernList", "@/app/api/er/application/concern/route");
  await load("concernUpload", "@/app/api/er/application/concern/upload/route");
  await load("travel", "@/app/api/er/travel-request/route");
  await load("travelById", "@/app/api/er/travel-request/[id]/route");
});

after(() => {
  globalThis.fetch = originalFetch;
});

beforeEach(() => {
  calls = [];
  rows = freshRows();
  currentSignIn = signedIn;
});

function req(method: string, route: string, opts: { query?: string; json?: object; form?: FormData } = {}): NextRequest {
  return new NextRequest(`http://localhost:3000${route}${opts.query ?? ""}`, {
    method,
    headers: { cookie: `vos_access_token=${currentSignIn}`, ...(opts.json ? { "content-type": "application/json" } : {}) },
    body: opts.json ? JSON.stringify(opts.json) : opts.form,
  });
}
const ctx = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });
const writes = (method: string, collection: string) =>
  calls.filter((c) => c.method === method && (c.path === `/items/${collection}` || c.path.startsWith(`/items/${collection}/`)));
const sentBodies = (method: string, collection: string) => writes(method, collection).map((c) => c.body as Row);

// ---------------------------------------------------------------- overtime and undertime
const overtimeForm = { request_date: "2026-12-02", sched_timeout: "17:00", ot_from: "17:00", ot_to: "19:00", duration_minutes: 120, purpose: "inventory" };
const undertimeForm = { request_date: "2026-12-02", sched_timeout: "17:00", actual_timeout: "15:00", duration_minutes: 120, reason: "check-up" };

test("overtime: filed for me even when the form names someone else", async () => {
  const res = await routes.overtime.POST(req("POST", "/api/er/application/overtime", { json: { ...overtimeForm, user_id: OTHER } }), ctx());
  assert.ok(res.status < 300, `status ${res.status}`);
  const created = sentBodies("POST", "overtime_request");
  assert.equal(created.length, 1);
  assert.equal(created[0].user_id, ME);
});

test("overtime: a colleague's request cannot be changed", async () => {
  const res = await routes.overtimeById.PATCH(req("PATCH", "/api/er/application/overtime/80", { json: { purpose: "changed" } }), ctx({ overtimeId: "80" }));
  assert.ok([403, 404].includes(res.status), `status ${res.status}`);
  assert.equal(writes("PATCH", "overtime_request").length, 0);
});

test("overtime: my own request can still be changed, but not moved to someone else", async () => {
  const res = await routes.overtimeById.PATCH(req("PATCH", "/api/er/application/overtime/81", { json: { purpose: "changed", user_id: OTHER } }), ctx({ overtimeId: "81" }));
  assert.equal(res.status, 200);
  const sent = sentBodies("PATCH", "overtime_request");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].purpose, "changed");
  assert.notEqual(sent[0].user_id, OTHER);
});

test("undertime: filed for me even when the form names someone else", async () => {
  const res = await routes.undertime.POST(req("POST", "/api/er/application/undertime", { json: { ...undertimeForm, user_id: OTHER } }), ctx());
  assert.ok(res.status < 300, `status ${res.status}`);
  const created = sentBodies("POST", "undertime_request");
  assert.equal(created.length, 1);
  assert.equal(created[0].user_id, ME);
});

test("undertime: a colleague's request cannot be changed", async () => {
  const res = await routes.undertimeById.PATCH(req("PATCH", "/api/er/application/undertime/90", { json: { reason: "changed" } }), ctx({ undertimeId: "90" }));
  assert.ok([403, 404].includes(res.status), `status ${res.status}`);
  assert.equal(writes("PATCH", "undertime_request").length, 0);
});

test("undertime: my own request can still be changed, but not moved to someone else", async () => {
  const res = await routes.undertimeById.PATCH(req("PATCH", "/api/er/application/undertime/91", { json: { reason: "changed", user_id: OTHER } }), ctx({ undertimeId: "91" }));
  assert.equal(res.status, 200);
  const sent = sentBodies("PATCH", "undertime_request");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].reason, "changed");
  assert.notEqual(sent[0].user_id, OTHER);
});

// ---------------------------------------------------------------- certificate of employment (COE)
test("COE: a colleague's request cannot be changed or cancelled", async () => {
  const res = await routes.coeById.PATCH(req("PATCH", "/api/er/application/coe/100", { json: { status: "CANCELLED" } }), ctx({ coeId: "100" }));
  assert.ok([403, 404].includes(res.status), `status ${res.status}`);
  assert.equal(writes("PATCH", "coe_requests").length, 0);
});

test("COE: I can still change my request's purpose and cancel it", async () => {
  const edited = await routes.coeById.PATCH(req("PATCH", "/api/er/application/coe/101", { json: { purpose: "visa" } }), ctx({ coeId: "101" }));
  assert.equal(edited.status, 200);
  const cancelled = await routes.coeById.PATCH(req("PATCH", "/api/er/application/coe/101", { json: { status: "CANCELLED" } }), ctx({ coeId: "101" }));
  assert.equal(cancelled.status, 200);
  const sent = sentBodies("PATCH", "coe_requests");
  assert.deepEqual(sent.map((b) => b.purpose ?? b.status), ["visa", "CANCELLED"]);
});

test("COE: I cannot approve my own request, fill in HR's fields or move it to someone else", async () => {
  await routes.coeById.PATCH(
    req("PATCH", "/api/er/application/coe/101", {
      json: { status: "APPROVED", approved_by: ME, approval_date: "2026-12-17", ecopy_file_url: "x", doc_title: "x", hr_remarks: "x", employee_id: OTHER },
    }),
    ctx({ coeId: "101" }),
  );
  for (const body of sentBodies("PATCH", "coe_requests")) {
    for (const field of ["approved_by", "approval_date", "ecopy_file_url", "doc_title", "hr_remarks", "employee_id"]) {
      assert.equal(field in body, false, `${field} was sent`);
    }
    assert.ok(body.status === undefined || body.status === "CANCELLED", `status ${String(body.status)} was sent`);
  }
});

// ---------------------------------------------------------------- concerns
test("concern: a colleague's concern cannot be changed", async () => {
  const res = await routes.concernById.PATCH(req("PATCH", "/api/er/application/concern/110", { json: { concern: "changed" } }), ctx({ concernId: "110" }));
  assert.ok([403, 404].includes(res.status), `status ${res.status}`);
  assert.equal(writes("PATCH", "employee_concerns").length, 0);
});

test("concern: my own concern can be changed, but not its status or owner", async () => {
  const res = await routes.concernById.PATCH(
    req("PATCH", "/api/er/application/concern/111", { json: { concern: "more detail", status: "RESOLVED", user_id: OTHER, created_by: OTHER } }),
    ctx({ concernId: "111" }),
  );
  assert.equal(res.status, 200);
  const sent = sentBodies("PATCH", "employee_concerns");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].concern, "more detail");
  for (const field of ["status", "user_id", "created_by"]) assert.equal(field in sent[0], false, `${field} was sent`);
});

test("concern attachments: a colleague's concern's files are not listed", async () => {
  const res = await routes.attachment.GET(req("GET", "/api/er/application/concern/attachment", { query: "?concern_id=110" }), ctx());
  const data = res.status === 200 ? ((await res.json()).data as Row[]) : [];
  assert.ok([200, 403, 404].includes(res.status), `status ${res.status}`);
  assert.equal(data.length, 0);
  assert.equal(calls.some((c) => c.path === "/items/employee_concern_attachments"), false, "colleague's attachments were fetched");
});

test("concern attachments: my own concern's files are listed", async () => {
  const res = await routes.attachment.GET(req("GET", "/api/er/application/concern/attachment", { query: "?concern_id=111" }), ctx());
  assert.equal(res.status, 200);
  const data = (await res.json()).data as Row[];
  assert.deepEqual(data.map((a) => a.id), [121]);
});

test("concern attachments: nothing can be attached to a colleague's concern", async () => {
  const res = await routes.attachment.POST(
    req("POST", "/api/er/application/concern/attachment", { json: { concern_id: 110, file_path: "f0000000-0000-4000-8000-000000000999", file_name: "x.pdf" } }),
    ctx(),
  );
  assert.ok([403, 404].includes(res.status), `status ${res.status}`);
  assert.equal(writes("POST", "employee_concern_attachments").length, 0);
});

test("concern attachments: a file can still be attached to my own concern", async () => {
  const res = await routes.attachment.POST(
    req("POST", "/api/er/application/concern/attachment", { json: { concern_id: 111, file_path: "f0000000-0000-4000-8000-000000000998", file_name: "y.pdf" } }),
    ctx(),
  );
  assert.ok(res.status < 300, `status ${res.status}`);
  assert.equal(writes("POST", "employee_concern_attachments").length, 1);
});

// ---------------------------------------------------------------- approval level, department, approved requests
test("overtime and undertime: the form cannot set the approval level or the department", async () => {
  await routes.overtime.POST(req("POST", "/api/er/application/overtime", { json: { ...overtimeForm, current_approval_level: 5, department_id: 99 } }), ctx());
  await routes.undertime.POST(req("POST", "/api/er/application/undertime", { json: { ...undertimeForm, current_approval_level: 5, department_id: 99 } }), ctx());
  await routes.overtimeById.PATCH(req("PATCH", "/api/er/application/overtime/81", { json: { purpose: "changed", current_approval_level: 5, department_id: 99 } }), ctx({ overtimeId: "81" }));
  await routes.undertimeById.PATCH(req("PATCH", "/api/er/application/undertime/91", { json: { reason: "changed", current_approval_level: 5, department_id: 99 } }), ctx({ undertimeId: "91" }));
  const sent = [...sentBodies("POST", "overtime_request"), ...sentBodies("POST", "undertime_request"), ...sentBodies("PATCH", "overtime_request"), ...sentBodies("PATCH", "undertime_request")];
  assert.equal(sent.length, 4);
  for (const body of sent) {
    // Filing or changing a request (re)starts its approval at the first level, whatever the form says.
    assert.equal(body.current_approval_level, 1, `current_approval_level ${String(body.current_approval_level)} was sent`);
    assert.equal(body.department_id, 14, "the department must be the person's own (14)");
  }
});

test("overtime and undertime: an approved request can no longer be changed", async () => {
  const ot = await routes.overtimeById.PATCH(req("PATCH", "/api/er/application/overtime/82", { json: { purpose: "changed" } }), ctx({ overtimeId: "82" }));
  const ut = await routes.undertimeById.PATCH(req("PATCH", "/api/er/application/undertime/92", { json: { reason: "changed" } }), ctx({ undertimeId: "92" }));
  assert.ok([403, 409].includes(ot.status), `overtime status ${ot.status}`);
  assert.ok([403, 409].includes(ut.status), `undertime status ${ut.status}`);
  assert.equal(writes("PATCH", "overtime_request").length + writes("PATCH", "undertime_request").length, 0);
});

test("COE: an approved request can no longer be changed or cancelled", async () => {
  const cancelled = await routes.coeById.PATCH(req("PATCH", "/api/er/application/coe/102", { json: { status: "CANCELLED" } }), ctx({ coeId: "102" }));
  const edited = await routes.coeById.PATCH(req("PATCH", "/api/er/application/coe/102", { json: { purpose: "visa" } }), ctx({ coeId: "102" }));
  assert.ok([403, 409].includes(cancelled.status), `cancel status ${cancelled.status}`);
  assert.ok([403, 409].includes(edited.status), `edit status ${edited.status}`);
  assert.equal(writes("PATCH", "coe_requests").length, 0);
});

// ---------------------------------------------------------------- COE and concern lists
test("COE and concern lists: a sign-in without a user id lists nothing (not everyone's)", async () => {
  currentSignIn = noIdSignIn;
  for (const [name, collection] of [["coeList", "coe_requests"], ["concernList", "employee_concerns"]] as const) {
    const res = await routes[name].GET(req("GET", "/api/er/application/x"), ctx());
    const data = res.status === 200 ? ((await res.json()).data as Row[]) : [];
    assert.ok([200, 401].includes(res.status), `${name} status ${res.status}`);
    assert.equal(data.length, 0, `${name} listed ${data.length}`);
    assert.equal(calls.some((c) => c.path === `/items/${collection}`), false, `${collection} was fetched without a person`);
  }
});

test("COE and concern lists: my own requests are still listed", async () => {
  const coe = (await (await routes.coeList.GET(req("GET", "/api/er/application/coe"), ctx())).json()).data as Row[];
  const concerns = (await (await routes.concernList.GET(req("GET", "/api/er/application/concern"), ctx())).json()).data as Row[];
  assert.deepEqual(coe.map((r) => r.id).sort(), [101, 102]);
  assert.deepEqual(concerns.map((r) => r.id), [111]);
});

// ---------------------------------------------------------------- concern file upload
const uploadOf = (name: string, type: string) => {
  const form = new FormData();
  form.append("file", new File(["<svg onload=alert(1)>"], name, { type }));
  return req("POST", "/api/er/application/concern/upload", { form });
};

test("concern upload: web pages and SVG images are refused (they could run a script for whoever opens them)", async () => {
  for (const [name, type] of [["note.svg", "image/svg+xml"], ["note.html", "text/html"], ["photo.png", "text/html"]]) {
    const res = await routes.concernUpload.POST(uploadOf(name, type), ctx());
    assert.equal(res.status, 400, `${name} (${type}) status ${res.status}`);
  }
  assert.equal(calls.some((c) => c.path === "/files"), false, "a refused file reached Directus");
});

test("concern upload: the types the concern page offers are still accepted", async () => {
  for (const [name, type] of [["letter.pdf", "application/pdf"], ["photo.jpg", "image/jpeg"], ["clip.mp4", "video/mp4"], ["memo.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]]) {
    const res = await routes.concernUpload.POST(uploadOf(name, type), ctx());
    assert.equal(res.status, 200, `${name} status ${res.status}`);
  }
  assert.equal(calls.filter((c) => c.path === "/files" && c.method === "POST").length, 4);
});

// ---------------------------------------------------------------- travel requests
test("travel: the list of everyone's requests (approvals) is refused; approving is done on HR's page", async () => {
  const res = await routes.travel.GET(req("GET", "/api/er/travel-request", { query: "?scope=approvals" }), ctx());
  assert.ok([403, 404].includes(res.status), `status ${res.status}`);
  const unfiltered = calls.filter((c) => c.path === "/items/travel_request" && c.query.get("filter[user_id][_eq]") !== String(ME));
  assert.equal(unfiltered.length, 0, "travel requests were fetched for everyone");
});

test("travel: my own requests are still listed", async () => {
  const res = await routes.travel.GET(req("GET", "/api/er/travel-request"), ctx());
  assert.equal(res.status, 200);
  assert.deepEqual(((await res.json()).data as Row[]).map((r) => r.travel_id), [131]);
});

test("travel: a colleague's request cannot be opened, approved, rejected, cancelled or deleted", async () => {
  const opened = await routes.travelById.GET(req("GET", "/api/er/travel-request/130"), ctx({ id: "130" }));
  assert.equal(opened.status, 404, `open status ${opened.status}`);
  for (const status of ["approved", "rejected", "cancelled"]) {
    const res = await routes.travelById.PATCH(req("PATCH", "/api/er/travel-request/130", { json: { status } }), ctx({ id: "130" }));
    assert.equal(res.status, 404, `${status} status ${res.status}`);
  }
  const deleted = await routes.travelById.DELETE(req("DELETE", "/api/er/travel-request/130"), ctx({ id: "130" }));
  assert.equal(deleted.status, 404, `delete status ${deleted.status}`);
  assert.equal(writes("PATCH", "travel_request").length + writes("DELETE", "travel_request").length, 0);
});

test("travel: I cannot approve or reject my own request", async () => {
  for (const status of ["approved", "rejected"]) {
    const res = await routes.travelById.PATCH(req("PATCH", "/api/er/travel-request/131", { json: { status } }), ctx({ id: "131" }));
    assert.ok([400, 403].includes(res.status), `${status} status ${res.status}`);
  }
  assert.equal(writes("PATCH", "travel_request").length, 0);
});

test("travel: I can still open and cancel my own request", async () => {
  const opened = await routes.travelById.GET(req("GET", "/api/er/travel-request/131"), ctx({ id: "131" }));
  assert.equal(opened.status, 200);
  const res = await routes.travelById.PATCH(req("PATCH", "/api/er/travel-request/131", { json: { status: "cancelled" } }), ctx({ id: "131" }));
  assert.equal(res.status, 200);
  assert.deepEqual(sentBodies("PATCH", "travel_request").map((b) => b.status), ["cancelled"]);
});
