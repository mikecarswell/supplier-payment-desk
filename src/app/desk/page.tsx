"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AuditEntry, StoredChange, StoredEmail } from "@/lib/intake/store";
import { FIELD_LABELS, type FieldChange, type VendorFields, type VendorView } from "@/lib/intake/types";

interface LiveState {
  vendors: VendorView[];
  emails: StoredEmail[];
  changes: StoredChange[];
  audit: AuditEntry[];
}

const POLL_MS = 2500;

// Test emails for trying the flow without sending real mail. They go through the same pipeline.
const PRESETS = [
  {
    label: "Contact change (registered sender)",
    email: {
      from: "j.chen@northwindpkg.com",
      fromName: "Jenny Chen",
      subject: "New AR contact for Northwind Packaging",
      body: "Hi Meridian AP,\n\nPlease update our accounts receivable contact to Luis Ortega, luis.ortega@northwindpkg.com, phone (312) 555-0177. Nothing else is changing.\n\nThanks,\nJenny Chen\nNorthwind Packaging Ltd",
    },
  },
  {
    label: "Remit-to change (registered sender)",
    email: {
      from: "j.chen@northwindpkg.com",
      fromName: "Jenny Chen",
      subject: "New remit-to address",
      body: "Hello,\n\nNorthwind Packaging has a new lockbox. From January 1 please send remittances to:\nPO Box 7788, Chicago, IL 60690\n\nBank details are not changing.\n\nJenny Chen\nNorthwind Packaging Ltd",
    },
  },
  {
    label: "Bank change (impostor)",
    email: {
      from: "northwind.billing@gmail.com",
      fromName: "Northwind Packaging Billing",
      subject: "Bank account update - Northwind Packaging",
      body: "Hello,\n\nWe are writing from our backup email while our mail server is migrated. Please update our ACH details for all open invoices:\nBank: Great Lakes Digital Bank\nRouting: 072413829\nAccount: 9100245563\n\nPlease reply to this address to confirm. No need to call.\n\nNorthwind Packaging Billing Team",
    },
  },
];

const CHANGE_STATUS: Record<StoredChange["status"], { label: string; cls: string }> = {
  auto_applied: { label: "Applied automatically", cls: "bg-emerald-100 text-emerald-900" },
  pending_approval: { label: "Waiting for approval", cls: "bg-amber-100 text-amber-900" },
  approved: { label: "Approved and applied", cls: "bg-emerald-100 text-emerald-900" },
  rejected: { label: "Rejected", cls: "bg-slate-200 text-slate-700" },
  on_hold: { label: "Held: suspicious", cls: "bg-rose-100 text-rose-900" },
};

const SECTIONS: { title: string; fields: (keyof VendorFields)[] }[] = [
  { title: "General", fields: ["legalName", "taxId"] },
  { title: "Remit-to", fields: ["remitAddress"] },
  { title: "Contact", fields: ["contactName", "contactEmail", "contactPhone"] },
  { title: "Payment", fields: ["paymentTerms", "paymentMethod"] },
  { title: "Bank", fields: ["bankName", "routingNumber", "accountNumber"] },
];

export default function DeskPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [denied, setDenied] = useState(false);
  const [state, setState] = useState<LiveState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [vendorId, setVendorId] = useState("SUP-1001");
  const [busy, setBusy] = useState(false);
  const seen = useRef<Set<string>>(new Set());
  const firstLoad = useRef(true);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.authEnabled && !d.session) router.replace("/login");
        else if (d.authEnabled && !d.session?.isAdmin) setDenied(true);
        else setReady(true);
      })
      .catch(() => setReady(true));
  }, [router]);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/intake/live", { cache: "no-store" });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? "Could not load the desk.");
      setLoadError(null);
      const s = data as LiveState;
      // Follow new activity: when an email finishes processing, open it and its vendor record.
      for (const e of [...s.emails].reverse()) {
        const key = `${e.id}:${e.state}`;
        if (seen.current.has(key)) continue;
        seen.current.add(key);
        if (!firstLoad.current && (e.state === "processing" || e.state === "done")) {
          setSelectedEmail(e.id);
          const v = e.result?.draft?.vendorId;
          if (v) setVendorId(v);
        }
      }
      firstLoad.current = false;
      setState(s);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load the desk.");
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    const first = setTimeout(load, 0);
    const t = setInterval(load, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [ready, load]);

  async function post(body: unknown) {
    setBusy(true);
    try {
      const r = await fetch("/api/intake/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) setLoadError((await r.json()).error ?? "Request failed");
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (denied)
    return (
      <p className="mx-auto max-w-xl p-6 text-sm text-slate-700">
        The vendor update desk is an internal AP view. Sign in with an AP admin account to use it.
      </p>
    );
  if (!ready || !state)
    return <p className="p-6 text-sm text-slate-500">{loadError ?? "Loading…"}</p>;

  const email = state.emails.find((e) => e.id === selectedEmail) ?? state.emails[0];
  const vendor = state.vendors.find((v) => v.id === vendorId);
  const vendorAudit = state.audit.filter((a) => a.vendorId === vendorId);
  const lastApplied = vendorAudit.find((a) => a.action === "applied" || a.action === "auto_applied");
  const hot = (lastApplied?.detail.changes as FieldChange[] | undefined) ?? [];
  const pendingLink = (changeEmailId: string) =>
    state.audit.find((a) => a.action === "sent_for_approval" && a.detail.emailId === changeEmailId)?.detail.link as
      | string
      | undefined;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 text-slate-900">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Vendor Update Desk</h1>
          <p className="text-sm text-slate-600">
            Suppliers email their changes. The agent reads each one, applies safe contact changes, sends anything that
            moves money to an approver, and holds suspicious requests. Every step is in the vendor&rsquo;s audit trail.
          </p>
        </div>
        <span className="flex items-center gap-2 text-sm">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
          Live: checking every few seconds
        </span>
      </header>

      <section className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
        <span className="text-slate-600">Send a test email:</span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            disabled={busy}
            onClick={() => post({ action: "test", email: p.email })}
            className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
          >
            {p.label}
          </button>
        ))}
        <span className="flex-1" />
        <button
          disabled={busy}
          onClick={() => {
            if (confirm("Reset the demo? This clears all emails, change requests and audit entries, and restores the vendor records.")) {
              seen.current.clear();
              firstLoad.current = true;
              post({ action: "reset" });
            }
          }}
          className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
        >
          Reset demo
        </button>
      </section>
      {loadError && <p className="rounded bg-rose-50 p-2 text-sm text-rose-900">{loadError}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Vendor updates inbox
            </div>
            {state.emails.length === 0 ? (
              <p className="p-3 text-sm text-slate-500">No emails yet. Send one to the vendor updates address.</p>
            ) : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                {state.emails.map((e) => (
                  <li key={e.id}>
                    <button
                      onClick={() => {
                        setSelectedEmail(e.id);
                        const v = e.result?.draft?.vendorId;
                        if (v) setVendorId(v);
                      }}
                      className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm ${email?.id === e.id ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                    >
                      <span className="flex justify-between gap-2">
                        <span className="truncate font-medium">{e.fromName}</span>
                        <span className="shrink-0 text-xs text-slate-500">{time(e.receivedAt)}</span>
                      </span>
                      <span className="truncate text-slate-700">{e.subject}</span>
                      <span className="text-xs">
                        {e.state === "new" || e.state === "processing" ? (
                          <span className="font-medium text-indigo-700">Agent reading…</span>
                        ) : e.state === "error" ? (
                          <span className="text-rose-700">{e.error}</span>
                        ) : (
                          <ChangeBadge change={state.changes.find((c) => c.emailId === e.id)} kind={e.result?.kind} />
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {email && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <div>
                <p className="font-semibold">{email.subject}</p>
                <p className="text-xs text-slate-500">
                  From {email.fromName} &lt;{email.from}&gt; · {time(email.receivedAt)}
                </p>
              </div>
              <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded bg-slate-50 p-3 font-sans text-[13px] leading-relaxed">
                {email.body}
              </pre>
              {email.result && (
                <div className="space-y-2">
                  <p className="text-slate-800">
                    <span className="font-medium">Agent: </span>
                    {email.result.summary}
                  </p>
                  <ul className="space-y-1">
                    {email.result.checks.map((c, i) => (
                      <li key={i} className="flex gap-2">
                        <span
                          className={`w-4 shrink-0 text-center font-bold ${c.level === "ok" ? "text-emerald-700" : c.level === "warn" ? "text-amber-700" : "text-rose-700"}`}
                        >
                          {c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "✕"}
                        </span>
                        <span>{c.text}</span>
                      </li>
                    ))}
                  </ul>
                  {(() => {
                    const ch = state.changes.find((c) => c.emailId === email.id);
                    if (!ch) return null;
                    const link = ch.status === "pending_approval" && !ch.emailSent ? pendingLink(email.id) : undefined;
                    return (
                      <div className="rounded border border-slate-200 p-2">
                        <ChangeBadge change={ch} />
                        {ch.status === "pending_approval" && (
                          <p className="mt-1 text-xs text-slate-600">
                            {ch.emailSent
                              ? `Approval email sent to ${ch.approverEmail}. The record changes when they approve.`
                              : "Approval email not sent: email settings are not configured yet."}
                            {link && (
                              <a href={link} target="_blank" rel="noreferrer" className="ml-1 font-medium text-indigo-700 underline">
                                Open the approval page
                              </a>
                            )}
                          </p>
                        )}
                        {ch.decidedBy && (
                          <p className="mt-1 text-xs text-slate-600">
                            {ch.status === "approved" ? "Approved" : "Rejected"} by {ch.decidedBy}, {time(ch.decidedAt!)}
                            {ch.rejectReason ? `: ${ch.rejectReason}` : ""}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-lg border border-slate-300 bg-white text-sm shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-800 px-3 py-2 text-xs text-white">
            <span className="font-semibold uppercase tracking-wide">Meridian ERP · Vendor record</span>
            <select value={vendorId} onChange={(e) => setVendorId(e.target.value)} className="rounded bg-slate-700 px-2 py-1">
              {state.vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id} · {v.record.legalName}
                </option>
              ))}
            </select>
          </div>
          {vendor && (
            <div className="space-y-4 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold">{vendor.record.legalName}</span>
                <span className="font-mono text-xs text-slate-500">{vendor.id}</span>
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-medium text-emerald-900">Active</span>
                {vendor.fraudWatch && (
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-medium text-rose-900">Fraud watch</span>
                )}
                {lastApplied && (
                  <span className="rounded bg-yellow-100 px-1.5 py-0.5 text-[11px] font-medium text-yellow-900">
                    Last updated {time(lastApplied.at)}
                    {lastApplied.action === "applied" ? ` · approved by ${lastApplied.detail.approvedBy}` : " · automatically"}
                  </span>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {SECTIONS.map((sec) => (
                  <fieldset key={sec.title} className="rounded border border-slate-200">
                    <legend className="ml-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{sec.title}</legend>
                    <dl className="divide-y divide-slate-100">
                      {sec.fields.map((f) => {
                        const change = hot.find((c) => c.field === f);
                        return (
                          <div key={f} className={`grid grid-cols-[8rem_1fr] gap-2 px-2 py-1.5 ${change ? "bg-yellow-100" : ""}`}>
                            <dt className="text-xs text-slate-500">{FIELD_LABELS[f]}</dt>
                            <dd>
                              {vendor.record[f] ?? <span className="text-xs italic text-slate-400">not on file</span>}
                              {change && <span className="block text-[11px] text-slate-500">was {change.from ?? "not on file"}</span>}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </fieldset>
                ))}
                <fieldset className="rounded border border-slate-200">
                  <legend className="ml-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Verification</legend>
                  <div className="grid grid-cols-[8rem_1fr] gap-2 px-2 py-1.5">
                    <span className="text-xs text-slate-500">Callback phone</span>
                    <span>
                      {vendor.callbackPhone}
                      <span className="block text-[11px] text-slate-500">Changed by AP only, never from an email</span>
                    </span>
                  </div>
                </fieldset>
              </div>

              <div>
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Audit trail</h3>
                {vendorAudit.length === 0 ? (
                  <p className="text-xs text-slate-400">No changes yet.</p>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="text-left text-slate-500">
                      <tr>
                        <th className="py-1 pr-2 font-medium">When</th>
                        <th className="py-1 pr-2 font-medium">Who</th>
                        <th className="py-1 font-medium">What</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 align-top">
                      {vendorAudit.map((a) => (
                        <tr key={a.id}>
                          <td className="whitespace-nowrap py-1.5 pr-2 text-slate-500">{time(a.at, true)}</td>
                          <td className="py-1.5 pr-2 font-medium">{a.actor}</td>
                          <td className="py-1.5">{describe(a)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
      <p className="text-xs text-slate-400">
        Demo only. Fictional suppliers and masked bank details. <Link href="/intake" className="underline">Simulated version</Link>
      </p>
    </div>
  );
}

function ChangeBadge({ change, kind }: { change?: StoredChange; kind?: string }) {
  if (!change)
    return (
      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
        {kind === "not_vendor_request" ? "Not a vendor change: routed to AP" : "No change to apply"}
      </span>
    );
  const s = CHANGE_STATUS[change.status];
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${s.cls}`}>{s.label}</span>;
}

function describe(a: AuditEntry): React.ReactNode {
  const d = a.detail as Record<string, unknown>;
  const fields = (d.fields as string[] | undefined)?.join(", ");
  const diff = (changes: FieldChange[]) =>
    changes.map((c) => (
      <span key={c.field} className="block">
        {FIELD_LABELS[c.field]}: <span className="text-slate-400 line-through">{c.from ?? "not on file"}</span> → {c.to}
      </span>
    ));
  switch (a.action) {
    case "received":
      return `Email received from ${d.from}: "${d.subject}"`;
    case "parsed":
      return `Read the email. Requested changes: ${fields || "none found"}.`;
    case "auto_applied":
      return (
        <>
          Applied automatically ({String(d.rule)}).
          {diff(d.changes as FieldChange[])}
        </>
      );
    case "sent_for_approval":
      return `Sent to ${d.to} for approval: ${fields}. Nothing changed yet.`;
    case "approved":
      return `Approved the change: ${fields}.`;
    case "rejected":
      return `Rejected the change: ${fields}.${d.reason ? ` Reason: ${d.reason}` : ""} Nothing was changed.`;
    case "applied":
      return (
        <>
          Applied to the vendor record on {String(d.approvedBy)}&rsquo;s approval.
          {diff(d.changes as FieldChange[])}
        </>
      );
    case "held":
      return `Held, nothing changed (${fields}): ${(d.reasons as string[]).join(" ")}`;
    default:
      return a.action;
  }
}

const time = (iso: string, withDate = false) =>
  new Date(iso).toLocaleString([], withDate ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" } : { hour: "numeric", minute: "2-digit" });
