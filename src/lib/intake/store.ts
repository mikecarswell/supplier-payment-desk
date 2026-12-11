// Server-only data access for the live intake desk. Uses the service key: these tables have
// row level security on and no policies, so nothing reaches them from the browser.
import { createServiceClient } from "@/lib/supabase/server";
import type { Check, FieldChange, InboundEmail, IntakeResult, VendorFields, VendorView } from "./types";

export type ChangeStatus = "auto_applied" | "pending_approval" | "approved" | "rejected" | "on_hold";

export interface StoredEmail extends InboundEmail {
  state: "new" | "processing" | "done" | "error";
  result?: IntakeResult;
  error?: string;
}

export interface StoredChange {
  id: string;
  emailId: string;
  vendorId: string | null;
  vendorName: string;
  status: ChangeStatus;
  changes: FieldChange[];
  checks: Check[];
  approverEmail: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
  emailSent: boolean;
  createdAt: string;
}

export interface AuditEntry {
  id: number;
  vendorId: string;
  at: string;
  actor: string;
  action: string;
  detail: Record<string, unknown>;
}

const db = () => createServiceClient();

// Unwraps a Supabase result. These tables have no generated types, so rows come back untyped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function must(r: { data: unknown; error: { message: string } | null }): any {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const toEmail = (r: any): StoredEmail => ({
  id: r.id,
  from: r.from_email,
  fromName: r.from_name,
  subject: r.subject,
  body: r.body,
  receivedAt: r.received_at,
  state: r.state,
  result: r.result ?? undefined,
  error: r.error ?? undefined,
});
const toChange = (r: any): StoredChange => ({
  id: r.id,
  emailId: r.email_id,
  vendorId: r.vendor_id,
  vendorName: r.vendor_name,
  status: r.status,
  changes: r.changes,
  checks: r.checks,
  approverEmail: r.approver_email,
  decidedBy: r.decided_by,
  decidedAt: r.decided_at,
  rejectReason: r.reject_reason,
  emailSent: r.email_sent,
  createdAt: r.created_at,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function getVendors(): Promise<VendorView[]> {
  const rows = must(await db().from("intake_vendors").select("*").order("id"));
  return rows.map((r: { id: string; fraud_watch: boolean; callback_phone: string; record: VendorFields }) => ({
    id: r.id,
    fraudWatch: r.fraud_watch,
    callbackPhone: r.callback_phone,
    record: r.record,
  }));
}

export async function insertEmail(e: Omit<InboundEmail, "id" | "receivedAt">, messageId?: string): Promise<string | null> {
  const { data, error } = await db()
    .from("intake_emails")
    .insert({ message_id: messageId ?? null, from_email: e.from, from_name: e.fromName, subject: e.subject, body: e.body })
    .select("id")
    .single();
  if (error?.code === "23505") return null; // same provider message delivered twice
  if (error) throw new Error(error.message);
  return data.id;
}

// Id of an email already stored under this provider message id, if it was never processed.
export async function unprocessedEmailId(messageId: string): Promise<string | null> {
  const row = must(await db().from("intake_emails").select("id, state").eq("message_id", messageId).maybeSingle());
  return row && row.state === "new" ? row.id : null;
}

export async function getEmail(id: string): Promise<StoredEmail | null> {
  const row = must(await db().from("intake_emails").select("*").eq("id", id).maybeSingle());
  return row ? toEmail(row) : null;
}

export async function updateEmail(id: string, patch: { state: StoredEmail["state"]; result?: IntakeResult; error?: string }) {
  must(await db().from("intake_emails").update(patch).eq("id", id));
}

export async function createChange(c: {
  emailId: string;
  vendorId: string | null;
  vendorName: string;
  status: ChangeStatus;
  changes: FieldChange[];
  checks: Check[];
  tokenHash?: string;
  approverEmail?: string;
}): Promise<string> {
  const row = must(
    await db()
      .from("intake_changes")
      .insert({
        email_id: c.emailId,
        vendor_id: c.vendorId,
        vendor_name: c.vendorName,
        status: c.status,
        changes: c.changes,
        checks: c.checks,
        token_hash: c.tokenHash ?? null,
        token_expires_at: c.tokenHash ? new Date(Date.now() + 7 * 86400_000).toISOString() : null,
        approver_email: c.approverEmail ?? null,
      })
      .select("id")
      .single(),
  );
  return row.id;
}

export async function markEmailSent(changeId: string) {
  must(await db().from("intake_changes").update({ email_sent: true }).eq("id", changeId));
}

export async function getChangeByTokenHash(hash: string) {
  const row = must(await db().from("intake_changes").select("*").eq("token_hash", hash).maybeSingle());
  if (!row) return null;
  return { change: toChange(row), expiresAt: row.token_expires_at as string };
}

// Moves a pending change to approved or rejected exactly once. Returns false if it was already decided.
export async function decideChange(id: string, status: "approved" | "rejected", by: string, reason?: string): Promise<boolean> {
  const rows = must(
    await db()
      .from("intake_changes")
      .update({ status, decided_by: by, decided_at: new Date().toISOString(), reject_reason: reason ?? null })
      .eq("id", id)
      .eq("status", "pending_approval")
      .select("id"),
  );
  return rows.length === 1;
}

// Writes field changes into the vendor record. Returns the changes with the values actually replaced.
export async function applyToVendor(vendorId: string, changes: FieldChange[]): Promise<FieldChange[]> {
  const row = must(await db().from("intake_vendors").select("record").eq("id", vendorId).single());
  const record = { ...(row.record as VendorFields) };
  const applied = changes.map((c) => ({ ...c, from: record[c.field] }));
  for (const c of changes) record[c.field] = c.to;
  must(await db().from("intake_vendors").update({ record }).eq("id", vendorId));
  return applied;
}

export async function audit(vendorId: string, actor: string, action: string, detail: Record<string, unknown> = {}) {
  must(await db().from("intake_audit").insert({ vendor_id: vendorId, actor, action, detail }));
}

export async function liveState() {
  const client = db();
  const [vendors, emails, changes, auditRows] = await Promise.all([
    getVendors(),
    client.from("intake_emails").select("*").order("received_at", { ascending: false }).limit(30),
    client.from("intake_changes").select("*").order("created_at", { ascending: false }).limit(50),
    client.from("intake_audit").select("*").order("at", { ascending: false }).limit(300),
  ]);
  return {
    vendors,
    emails: must(emails).map(toEmail),
    changes: must(changes).map(toChange),
    audit: must(auditRows).map(
      (r: { id: number; vendor_id: string; at: string; actor: string; action: string; detail: Record<string, unknown> }): AuditEntry => ({
        id: r.id,
        vendorId: r.vendor_id,
        at: r.at,
        actor: r.actor,
        action: r.action,
        detail: r.detail,
      }),
    ),
  };
}

// Contacts registered by earlier approved or automatic changes, so a new AR contact can send the next request.
export async function contactsFromRecords(): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const v of await getVendors()) if (v.record.contactEmail) out[v.id] = [v.record.contactEmail.toLowerCase()];
  return out;
}

export async function resetDemo() {
  const client = db();
  must(await client.from("intake_emails").delete().not("id", "is", null)); // cascades to changes
  must(await client.from("intake_audit").delete().gt("id", 0));
  const rows = must(await client.from("intake_vendors").select("id, seed"));
  for (const r of rows as { id: string; seed: VendorFields }[])
    must(await client.from("intake_vendors").update({ record: r.seed }).eq("id", r.id));
}
