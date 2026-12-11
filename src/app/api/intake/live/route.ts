import { after, connection } from "next/server";
import { isIntakeAdmin } from "@/lib/intake/access";
import { checkInbox } from "@/lib/intake/gmail";
import { handleEmail } from "@/lib/intake/pipeline";
import { insertEmail, liveState, resetDemo } from "@/lib/intake/store";

export const maxDuration = 60;

// Live intake desk state: vendor records, recent emails, change requests and the audit trail.
export async function GET(request: Request) {
  await connection();
  if (!(await isIntakeAdmin())) return Response.json({ error: "AP admins only." }, { status: 403 });
  // While the desk is open, check the Gmail inbox for new supplier emails (throttled). Runs after
  // the response, so new emails show up on the next poll.
  const base = new URL(request.url).origin;
  after(() => checkInbox(base));
  return Response.json(await liveState());
}

// Desk actions: "test" injects an email into the same pipeline as Postmark (for testing and as a
// demo fallback), "reset" restores the demo vendor records and clears emails and the audit trail.
export async function POST(request: Request) {
  if (!(await isIntakeAdmin())) return Response.json({ error: "AP admins only." }, { status: 403 });
  const body = await request.json().catch(() => ({}));

  if (body.action === "reset") {
    await resetDemo();
    return Response.json({ ok: true });
  }
  if (body.action === "test") {
    const e = body.email ?? {};
    const ok = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
    if (!ok(e.from, 200) || !e.from.includes("@") || !ok(e.subject, 300) || !ok(e.body, 6000))
      return Response.json({ error: "Email needs a sender, subject and body." }, { status: 400 });
    const id = await insertEmail({
      from: e.from.trim().toLowerCase(),
      fromName: typeof e.fromName === "string" && e.fromName.trim() ? e.fromName.trim().slice(0, 200) : e.from.trim(),
      subject: e.subject.trim(),
      body: e.body,
    });
    if (id) {
      const base = new URL(request.url).origin;
      after(() => handleEmail(id, base));
    }
    return Response.json({ ok: true, id });
  }
  return Response.json({ error: "Unknown action" }, { status: 400 });
}
