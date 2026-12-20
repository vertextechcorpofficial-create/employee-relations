// Run: npm test  (or: node --experimental-test-module-mocks --import ./scripts/node-test-hooks.mjs --test src/lib/__tests__/er-own-records.test.ts)
// Employee Relations (ER) pages are a staff member's own space: their attendance, tasks and leave. Their data routes
// must answer about the signed-in person only, whatever id the browser puts in the address or the form, and may
// change or delete a record only when it belongs to that person. Routes are called directly; the fake Directus
// records every request.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, mock, test } from "node:test";
import { NextRequest } from "next/server";

const DIRECTUS = "http://directus.test";
process.env.NEXT_PUBLIC_API_BASE_URL = DIRECTUS;
process.env.DIRECTUS_STATIC_TOKEN = "static-test-token";

const ME = 7; // the signed-in staff member
const OTHER = 8; // a colleague
const token = (sub: number) => `h.${Buffer.from(JSON.stringify({ sub: String(sub), role: "USER" })).toString("base64url")}.s`;
let signedIn: string | null = token(ME);

type Row = Record<string, unknown>;
type Call = { method: string; path: string; query: URLSearchParams; body: unknown };
let calls: Call[] = [];
let rows: Record<string, Row[]> = {};

function freshRows(): Record<string, Row[]> {
  return {
    attendance_change_request: [
      { id: 50, user_id: OTHER, status: "pending" },
      { id: 51, user_id: ME, status: "pending" },
    ],
    employee_task: [
      { id: 60, user_id: OTHER, title: "colleague's own task", status: "Pending", priority: "Low" },
      { id: 61, user_id: OTHER, title: "colleague's task given to me", status: "Pending", priority: "Low" },
      { id: 62, user_id: ME, title: "my task", status: "Pending", priority: "Low" },
    ],
    employee_task_assignee: [
      { id: 1, task_id: 60, user_id: 9 },
      { id: 2, task_id: 61, user_id: ME },
    ],
    leave_request: [
      { leave_id: 70, user_id: OTHER, leave_type: "emergency", status: "pending", is_paid: false, leave_start: "2026-12-21", leave_end: "2026-12-21", total_days: 1, reason: "x" },
      { leave_id: 71, user_id: ME, leave_type: "emergency", status: "pending", is_paid: false, leave_start: "2026-12-22", leave_end: "2026-12-22", total_days: 1, reason: "y" },
    ],
    attendance_log: [
      { log_id: 1, user_id: OTHER, log_date: "2026-12-01" },
      { log_id: 2, user_id: ME, log_date: "2026-12-01" },
    ],
    user_wage_management: [
      { user_id: OTHER, vacation_leave_per_year: 5, sick_leave_per_year: 5 },
      { user_id: ME, vacation_leave_per_year: 5, sick_leave_per_year: 5 },
    ],
    user: [
      { user_id: OTHER, user_fname: "Colleague", user_department: 14 },
      { user_id: ME, user_fname: "Me", user_department: 14 },
    ],
  };
}

const ID_FIELD: Record<string, string> = { leave_request: "leave_id", attendance_log: "log_id", user: "user_id" };
const idOf = (collection: string, row: Row) => row[ID_FIELD[collection] ?? "id"];

/** Rows of a collection matching the simple filters in a query (filter[field][_eq] / [_in], also inside _or). */
function matching(collection: string, query: URLSearchParams): Row[] {
  const list = rows[collection] ?? [];
  const groups: { field: string; values: string[] }[] = [];
  let isOr = false;
  for (const [key, value] of query) {
    const m = key.match(/^filter(?:\[_or\]\[\d+\])?\[([a-z_]+)\]\[(_eq|_in)\]$/);
    if (!m) continue;
    if (key.startsWith("filter[_or]")) isOr = true;
    groups.push({ field: m[1], values: m[2] === "_in" ? value.split(",") : [value] });
  }
  if (!groups.length) return list;
  const hit = (row: Row, g: { field: string; values: string[] }) => g.values.includes(String(row[g.field]));
  return list.filter((row) => (isOr ? groups.some((g) => hit(row, g)) : groups.every((g) => hit(row, g))));
}

const originalFetch = globalThis.fetch;
type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const routes: Record<string, Record<string, Handler>> = {};

before(async () => {
  // ER routes read the sign-in cookie through next/headers; outside Next there is no request scope, so it is faked.
  mock.module("next/headers", {
    namedExports: {
      cookies: async () => ({ get: (name: string) => (name === "vos_access_token" && signedIn ? { name, value: signedIn } : undefined) }),
    },
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown = null;
    if (typeof init?.body === "string") {
      try { body = JSON.parse(init.body); } catch { body = init.body; }
    }
    calls.push({ method, path: url.pathname, query: url.searchParams, body });
    if (url.pathname === "/files") return Response.json({ data: { id: "f0000000-0000-4000-8000-000000000001" } });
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
    if (method === "POST") {
      const created = Array.isArray(body) ? body.map((b, i) => ({ id: 900 + i, ...(b as Row) })) : { id: 99, ...(body as Row) };
      return Response.json({ data: created });
    }
    return Response.json({ data: matching(collection, url.searchParams) });
  }) as typeof fetch;

  const load = async (name: string, modulePath: string) => {
    routes[name] = (await import(modulePath)) as Record<string, Handler>;
  };
  await load("attendance", "@/app/api/er/attendance-report/route");
  await load("requestChange", "@/app/api/er/attendance-report/request-change/route");
  await load("requestChangeById", "@/app/api/er/attendance-report/request-change/[id]/route");
  await load("tasks", "@/app/api/er/tasks/route");
  await load("taskById", "@/app/api/er/tasks/[id]/route");
  await load("leaveBalance", "@/app/api/er/application/leave/balance/route");
  await load("leaveById", "@/app/api/er/application/leave/[leaveId]/route");
});

after(() => {
  globalThis.fetch = originalFetch;
});

beforeEach(() => {
  calls = [];
  rows = freshRows();
  signedIn = token(ME);
});

function req(method: string, route: string, opts: { query?: string; json?: object; form?: FormData } = {}): NextRequest {
  const headers: Record<string, string> = {};
  if (signedIn) headers.cookie = `vos_access_token=${signedIn}`;
  if (opts.json) headers["content-type"] = "application/json";
  return new NextRequest(`http://localhost:3000${route}${opts.query ?? ""}`, {
    method,
    headers,
    body: opts.form ?? (opts.json ? JSON.stringify(opts.json) : undefined),
  });
}
const ctx = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });

/** Every user id the route asked Directus about (user filters and /items/user/<id>). */
function usersAskedFor(): Set<string> {
  const ids = new Set<string>();
  for (const c of calls) {
    for (const [key, value] of c.query) if (/\[user_id\]\[_(eq|in)\]$/.test(key)) value.split(",").forEach((v) => ids.add(v));
    const m = c.path.match(/^\/items\/user\/(\d+)$/);
    if (m) ids.add(m[1]);
  }
  return ids;
}
const writes = (method: string, collection: string) =>
  calls.filter((c) => c.method === method && (c.path === `/items/${collection}` || c.path.startsWith(`/items/${collection}/`)));

// ---------------------------------------------------------------- attendance report
test("attendance report: another person's id in the address is ignored; only my records are read", async () => {
  const res = await routes.attendance.GET(req("GET", "/api/er/attendance-report", { query: `?userId=${OTHER}` }), ctx());
  assert.equal(res.status, 200);
  assert.deepEqual([...usersAskedFor()], [String(ME)]);
});

test("attendance report: without a sign-in nothing is read", async () => {
  signedIn = null;
  const res = await routes.attendance.GET(req("GET", "/api/er/attendance-report", { query: `?userId=${ME}` }), ctx());
  assert.equal(res.status, 401);
  assert.equal(calls.length, 0);
});

test("attendance change request: filed for me even when the form names someone else", async () => {
  const form = new FormData();
  form.set("userId", String(OTHER));
  form.set("logDate", "2026-12-01");
  form.set("reason", "forgot to time out");
  const res = await routes.requestChange.POST(req("POST", "/api/er/attendance-report/request-change", { form }), ctx());
  assert.ok(res.status < 300, `status ${res.status}`);
  const created = writes("POST", "attendance_change_request");
  assert.equal(created.length, 1);
  assert.equal((created[0].body as Row).user_id, ME);
});

test("attendance change request: without a sign-in nothing is filed", async () => {
  signedIn = null;
  const form = new FormData();
  form.set("userId", String(ME));
  form.set("logDate", "2026-12-01");
  form.set("reason", "x");
  const res = await routes.requestChange.POST(req("POST", "/api/er/attendance-report/request-change", { form }), ctx());
  assert.equal(res.status, 401);
  assert.equal(writes("POST", "attendance_change_request").length, 0);
});

test("attendance change request: a colleague's request cannot be cancelled", async () => {
  const res = await routes.requestChangeById.DELETE(req("DELETE", "/api/er/attendance-report/request-change/50"), ctx({ id: "50" }));
  assert.ok([403, 404].includes(res.status), `status ${res.status}`);
  assert.equal(writes("DELETE", "attendance_change_request").length, 0);
});

test("attendance change request: my own request can still be cancelled", async () => {
  const res = await routes.requestChangeById.DELETE(req("DELETE", "/api/er/attendance-report/request-change/51"), ctx({ id: "51" }));
  assert.equal(res.status, 200);
  assert.deepEqual(writes("DELETE", "attendance_change_request").map((c) => c.path), ["/items/attendance_change_request/51"]);
});

test("the unused 'everyone with attendance' list route is gone", () => {
  const src = path.resolve(process.cwd(), "src");
  assert.equal(existsSync(path.join(src, "app/api/er/attendance-report/users/route.ts")), false);
});

// ---------------------------------------------------------------- tasks
test("tasks: another person's id in the address is ignored; only my tasks are read", async () => {
  const res = await routes.tasks.GET(req("GET", "/api/er/tasks", { query: `?userId=${OTHER}` }), ctx());
  assert.equal(res.status, 200);
  assert.deepEqual([...usersAskedFor()], [String(ME)]);
});

test("tasks: without a sign-in nothing is read", async () => {
  signedIn = null;
  const res = await routes.tasks.GET(req("GET", "/api/er/tasks", { query: `?userId=${ME}` }), ctx());
  assert.equal(res.status, 401);
  assert.equal(calls.length, 0);
});

test("tasks: a new task is always created by me, even when the form names someone else", async () => {
  const res = await routes.tasks.POST(
    req("POST", "/api/er/tasks", { json: { title: "t", status: "Pending", priority: "Low", user_id: OTHER, assignees: [OTHER] } }),
    ctx(),
  );
  assert.equal(res.status, 201);
  const created = writes("POST", "employee_task");
  assert.equal(created.length, 1);
  assert.equal((created[0].body as Row).user_id, ME);
});

test("tasks: a colleague's task that is not given to me cannot be changed or deleted", async () => {
  const patched = await routes.taskById.PATCH(req("PATCH", "/api/er/tasks/60", { json: { status: "Complete" } }), ctx({ id: "60" }));
  assert.ok([403, 404].includes(patched.status), `PATCH status ${patched.status}`);
  const deleted = await routes.taskById.DELETE(req("DELETE", "/api/er/tasks/60"), ctx({ id: "60" }));
  assert.ok([403, 404].includes(deleted.status), `DELETE status ${deleted.status}`);
  assert.equal(writes("PATCH", "employee_task").length + writes("DELETE", "employee_task").length, 0);
});

test("tasks: a task I created, or one given to me, can still be changed and deleted", async () => {
  for (const id of ["61", "62"]) {
    calls = [];
    const patched = await routes.taskById.PATCH(req("PATCH", `/api/er/tasks/${id}`, { json: { status: "Complete" } }), ctx({ id }));
    assert.equal(patched.status, 200, `PATCH task ${id}`);
    assert.deepEqual(writes("PATCH", "employee_task").map((c) => c.path), [`/items/employee_task/${id}`]);
    const deleted = await routes.taskById.DELETE(req("DELETE", `/api/er/tasks/${id}`), ctx({ id }));
    assert.equal(deleted.status, 204, `DELETE task ${id}`);
  }
});

test("tasks: changing a task cannot hand its ownership to someone else", async () => {
  const res = await routes.taskById.PATCH(req("PATCH", "/api/er/tasks/62", { json: { title: "renamed", user_id: OTHER } }), ctx({ id: "62" }));
  assert.equal(res.status, 200);
  const sent = writes("PATCH", "employee_task");
  assert.equal(sent.length, 1);
  assert.notEqual((sent[0].body as Row).user_id, OTHER);
});

// ---------------------------------------------------------------- leave
test("leave balance: another person's id in the address is ignored; only my balance is read", async () => {
  const res = await routes.leaveBalance.GET(req("GET", "/api/er/application/leave/balance", { query: `?userId=${OTHER}` }), ctx());
  assert.equal(res.status, 200);
  assert.deepEqual([...usersAskedFor()], [String(ME)]);
});

test("leave: a colleague's leave request cannot be changed", async () => {
  const res = await routes.leaveById.PATCH(req("PATCH", "/api/er/application/leave/70", { json: { reason: "changed by someone else" } }), ctx({ leaveId: "70" }));
  assert.ok([403, 404].includes(res.status), `status ${res.status}`);
  assert.equal(writes("PATCH", "leave_request").length, 0);
});

test("leave: my own pending leave request can still be changed", async () => {
  const res = await routes.leaveById.PATCH(req("PATCH", "/api/er/application/leave/71", { json: { reason: "new reason" } }), ctx({ leaveId: "71" }));
  assert.equal(res.status, 200);
  assert.deepEqual(writes("PATCH", "leave_request").map((c) => c.path), ["/items/leave_request/71"]);
});

test("leave: changing my leave cannot move it to someone else", async () => {
  const res = await routes.leaveById.PATCH(req("PATCH", "/api/er/application/leave/71", { json: { reason: "r", user_id: OTHER } }), ctx({ leaveId: "71" }));
  assert.ok(res.status === 200 || res.status === 400, `status ${res.status}`);
  for (const c of writes("PATCH", "leave_request")) assert.notEqual((c.body as Row).user_id, OTHER);
});
