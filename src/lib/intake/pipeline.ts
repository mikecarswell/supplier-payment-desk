// What happens to one inbound email: the agent reads it, then the change is applied,
// sent to a person for approval, or held. Every step lands in the vendor's audit trail.
import crypto from "node:crypto";
import { processEmail } from "./agent";
import { intakeConfig } from "./config";
import { trySendApprovalEmail } from "./notify";
import {
  applyToVendor,
  audit,
  contactsFromRecords,
  createChange,
  decideChange,
  getChangeByTokenHash,
  getEmail,
  getVendors,
  markEmailSent,
  updateEmail,
} from "./store";
import { BANK_FIELDS, FIELD_LABELS, type IntakeResult } from "./types";

export const AGENT = "Intake agent";
export const hashToken = (t: string) => crypto.createHash("sha256").update(t).digest("hex");

export async function handleEmail(emailId: string, baseUrl: string) {
  const email = await getEmail(emailId);
  if (!email || email.state !== "new") return;
  await updateEmail(emailId, { state: "processing" });

  let result: IntakeResult;
  try {
    const cfg = intakeConfig();
    const registered = await contactsFromRecords();
    for (const [e, id] of Object.entries(cfg.registeredSenders)) (registered[id] ??= []).push(e);
    result = await processEmail(email, registered);
  } catch (e) {
    console.error("intake processing failed", e);
    await updateEmail(emailId, { state: "error", error: "The agent could not read this email." });
    return;
  }

  const draft = result.draft;
  const vendorId = draft?.vendorId;
  if (!draft || draft.kind !== "vendor_update" || !vendorId) {
    // Not a supplier change (or no vendor matched): nothing touches the vendor master.
    await updateEmail(emailId, { state: "done", result });
    return;
  }

  // Compare against the live record, not the seed data, and drop values that already match.
  const vendor = (await getVendors()).find((v) => v.id === vendorId);
  const changes = draft.changes
    .map((c) => ({ ...c, from: vendor?.record[c.field] }))
    .filter((c) => c.from !== c.to);
  draft.changes = changes;
  try {
    await route(emailId, email, result, vendorId, vendor?.callbackPhone, baseUrl);
  } finally {
    // Marked done last, so the desk never shows a finished email without its outcome.
    await updateEmail(emailId, { state: "done", result });
  }
}

async function route(
  emailId: string,
  email: { from: string; subject: string },
  result: IntakeResult,
  vendorId: string,
  callbackPhone: string | undefined,
  baseUrl: string,
) {
  const draft = result.draft!;
  const changes = draft.changes;
  const fields = changes.map((c) => FIELD_LABELS[c.field]);
  await audit(vendorId, AGENT, "received", { from: email.from, subject: email.subject, emailId });
  await audit(vendorId, AGENT, "parsed", { summary: result.summary, fields, checks: result.checks });
  if (!changes.length) return;

  if (draft.status === "auto_applied") {
    await createChange({ emailId, vendorId, vendorName: draft.vendorName, status: "auto_applied", changes, checks: result.checks });
    const applied = await applyToVendor(vendorId, changes);
    await audit(vendorId, AGENT, "auto_applied", { changes: applied, rule: "Contact-only change from a registered sender" });
    return;
  }

  if (draft.status === "on_hold") {
    await createChange({ emailId, vendorId, vendorName: draft.vendorName, status: "on_hold", changes, checks: result.checks });
    await audit(vendorId, AGENT, "held", {
      reasons: result.checks.filter((c) => c.level === "block").map((c) => c.text),
      fields,
    });
    return;
  }

  // Needs a person: create a one-time approval link and email it to the approver.
  const cfg = intakeConfig();
  const token = crypto.randomBytes(24).toString("base64url");
  const changeId = await createChange({
    emailId,
    vendorId,
    vendorName: draft.vendorName,
    status: "pending_approval",
    changes,
    checks: result.checks,
    tokenHash: hashToken(token),
    approverEmail: cfg.approverEmail || undefined,
  });
  const link = `${cfg.publicBaseUrl || baseUrl}/approve/${token}`;
  const needsCallback = changes.some((c) => BANK_FIELDS.includes(c.field) || c.field === "remitAddress");
  const sent = await trySendApprovalEmail({
    vendorName: draft.vendorName,
    vendorId,
    changes,
    checks: result.checks,
    callbackPhone,
    needsCallback,
    sourceFrom: email.from,
    sourceSubject: email.subject,
    link,
  });
  if (sent) await markEmailSent(changeId);
  await audit(vendorId, AGENT, "sent_for_approval", {
    to: sent ? cfg.approverName : "Approval link (email not configured)",
    fields,
    emailId,
    // Without email settings, the desk shows the link so the flow can still be tested.
    ...(sent ? {} : { link }),
  });
}

// The approver's decision, from the approval page.
export async function decide(token: string, decision: "approve" | "reject", reason?: string) {
  const found = await getChangeByTokenHash(hashToken(token));
  if (!found) return { ok: false as const, error: "This approval link is not valid." };
  const { change, expiresAt } = found;
  if (change.status !== "pending_approval") return { ok: false as const, error: `Already ${change.status.replace("_", " ")}.` };
  if (new Date(expiresAt).getTime() < Date.now()) return { ok: false as const, error: "This approval link has expired." };

  const cfg = intakeConfig();
  const who = cfg.approverEmail ? `${cfg.approverName} (${cfg.approverEmail})` : cfg.approverName;
  const status = decision === "approve" ? "approved" : "rejected";
  if (!(await decideChange(change.id, status, who, reason))) return { ok: false as const, error: "Already decided." };

  const vendorId = change.vendorId!;
  if (decision === "reject") {
    await audit(vendorId, who, "rejected", { fields: change.changes.map((c) => FIELD_LABELS[c.field]), reason: reason ?? "" });
    return { ok: true as const, status };
  }
  await audit(vendorId, who, "approved", { fields: change.changes.map((c) => FIELD_LABELS[c.field]) });
  const applied = await applyToVendor(vendorId, change.changes);
  await audit(vendorId, AGENT, "applied", { changes: applied, approvedBy: who });
  return { ok: true as const, status };
}
