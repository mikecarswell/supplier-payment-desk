import { connection } from "next/server";
import { decide, hashToken } from "@/lib/intake/pipeline";
import { getChangeByTokenHash, getEmail, getVendors } from "@/lib/intake/store";
import { BANK_FIELDS } from "@/lib/intake/types";

// The approval link is the approver's credential: it is random, single-use and expires after
// 7 days. Only its hash is stored. (In production, also require the approver to sign in.)

export async function GET(request: Request) {
  await connection();
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (token.length < 20) return Response.json({ error: "This approval link is not valid." }, { status: 404 });
  const found = await getChangeByTokenHash(hashToken(token));
  if (!found) return Response.json({ error: "This approval link is not valid." }, { status: 404 });
  const { change, expiresAt } = found;
  const [email, vendors] = await Promise.all([getEmail(change.emailId), getVendors()]);
  const vendor = vendors.find((v) => v.id === change.vendorId);
  return Response.json({
    vendorId: change.vendorId,
    vendorName: change.vendorName,
    status: change.status,
    changes: change.changes,
    checks: change.checks,
    decidedBy: change.decidedBy,
    decidedAt: change.decidedAt,
    expired: new Date(expiresAt).getTime() < Date.now(),
    callbackPhone: vendor?.callbackPhone,
    needsCallback: change.changes.some((c) => BANK_FIELDS.includes(c.field) || c.field === "remitAddress"),
    source: email ? { from: email.from, subject: email.subject, body: email.body } : null,
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token : "";
  if (body.decision !== "approve" && body.decision !== "reject")
    return Response.json({ error: "Decision must be approve or reject." }, { status: 400 });
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 500) : undefined;
  const result = await decide(token, body.decision, reason);
  if (!result.ok) return Response.json({ error: result.error }, { status: 409 });
  return Response.json(result);
}
