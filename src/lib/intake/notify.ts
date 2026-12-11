// Sends the approval request email through Gmail (app password) or Postmark.
import { intakeConfig } from "./config";
import { gmailEnabled, sendViaGmail } from "./gmail";
import { FIELD_LABELS, type Check, type FieldChange } from "./types";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface ApprovalEmail {
  vendorName: string;
  vendorId: string;
  changes: FieldChange[];
  checks: Check[];
  callbackPhone?: string;
  needsCallback: boolean;
  sourceFrom: string;
  sourceSubject: string;
  link: string; // approval page for this request
}

export function approvalEmailContent(a: ApprovalEmail) {
  const subject = `Approval needed: ${a.vendorName}, ${a.changes.map((c) => FIELD_LABELS[c.field].toLowerCase()).join(", ")} change`;
  const rows = a.changes
    .map(
      (c) =>
        `<tr><td style="padding:6px 10px;color:#64748b">${esc(FIELD_LABELS[c.field])}</td>` +
        `<td style="padding:6px 10px;color:#94a3b8;text-decoration:line-through">${esc(c.from ?? "not on file")}</td>` +
        `<td style="padding:6px 10px;font-weight:600">${esc(c.to)}</td></tr>`,
    )
    .join("");
  const checks = a.checks.map((c) => `<li>${c.level === "ok" ? "✓" : "!"} ${esc(c.text)}</li>`).join("");
  const button = (label: string, color: string, d: string) =>
    `<a href="${esc(a.link)}?d=${d}" style="display:inline-block;padding:10px 22px;margin-right:8px;border-radius:6px;background:${color};color:#fff;font-weight:600;text-decoration:none">${label}</a>`;
  const callback = a.needsCallback
    ? `<p style="background:#fef3c7;padding:10px;border-radius:6px">Before approving, call ${esc(a.vendorName)} on the number already on file: <b>${esc(a.callbackPhone ?? "")}</b>. Do not use any number in the supplier's email.</p>`
    : "";
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f172a;max-width:560px">
<p>The intake agent received a vendor change request and needs your approval.</p>
<p><b>${esc(a.vendorName)}</b> (${esc(a.vendorId)})<br><span style="color:#64748b">From ${esc(a.sourceFrom)}: &ldquo;${esc(a.sourceSubject)}&rdquo;</span></p>
<table style="border-collapse:collapse;border:1px solid #e2e8f0;margin:10px 0"><tr style="background:#f8fafc"><th style="padding:6px 10px;text-align:left">Field</th><th style="padding:6px 10px;text-align:left">Current</th><th style="padding:6px 10px;text-align:left">Requested</th></tr>${rows}</table>
${callback}
<p style="margin-bottom:4px"><b>Agent checks</b></p><ul style="margin-top:0">${checks}</ul>
<p>${button("Approve", "#059669", "approve")}${button("Reject", "#e11d48", "reject")}</p>
<p style="color:#94a3b8;font-size:12px">Nothing changes in the vendor record until you confirm on the next screen. This link works once and expires in 7 days.</p>
</div>`;
  const text = `Approval needed for ${a.vendorName} (${a.vendorId}).
${a.changes.map((c) => `${FIELD_LABELS[c.field]}: ${c.from ?? "not on file"} -> ${c.to}`).join("\n")}
${a.needsCallback ? `Call ${a.callbackPhone} (number on file) before approving.\n` : ""}
Approve or reject: ${a.link}`;
  return { subject, html, text };
}

// Returns true if the email was sent. Without Postmark settings it does nothing, and the
// live desk shows the approval link instead so the flow can still be tested.
export async function sendApprovalEmail(a: ApprovalEmail): Promise<boolean> {
  const cfg = intakeConfig();
  if (gmailEnabled() && cfg.approverEmail) return sendViaGmail({ to: cfg.approverEmail, ...approvalEmailContent(a) });
  if (!cfg.postmarkToken || !cfg.fromEmail || !cfg.approverEmail) return false;
  const { subject, html, text } = approvalEmailContent(a);
  const res = await fetch("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "X-Postmark-Server-Token": cfg.postmarkToken },
    body: JSON.stringify({
      From: cfg.fromEmail,
      To: cfg.approverEmail,
      Subject: subject,
      HtmlBody: html,
      TextBody: text,
      MessageStream: "outbound",
    }),
  });
  if (!res.ok) {
    console.error("Postmark send failed", res.status, await res.text());
    return false;
  }
  return true;
}

// Never throws: on any failure the desk shows the approval link instead.
export async function trySendApprovalEmail(a: ApprovalEmail): Promise<boolean> {
  try {
    return await sendApprovalEmail(a);
  } catch (e) {
    console.error("Approval email failed", e instanceof Error ? e.message : e);
    return false;
  }
}
