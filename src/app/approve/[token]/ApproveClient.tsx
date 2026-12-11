"use client";

import { useEffect, useState } from "react";
import { FIELD_LABELS, type Check, type FieldChange } from "@/lib/intake/types";

interface Request {
  vendorId: string;
  vendorName: string;
  status: string;
  changes: FieldChange[];
  checks: Check[];
  decidedBy: string | null;
  decidedAt: string | null;
  expired: boolean;
  callbackPhone?: string;
  needsCallback: boolean;
  source: { from: string; subject: string; body: string } | null;
}

// Opened from the Approve / Reject buttons in the approval email. Nothing changes until the
// approver confirms here, so a mail scanner that follows the link cannot approve anything.
export default function ApproveClient({ token }: { token: string }) {
  const [req, setReq] = useState<Request | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intent, setIntent] = useState<"approve" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"approved" | "rejected" | null>(null);

  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get("d");
    fetch(`/api/intake/approval?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error ?? "Could not load this request.");
        setReq(data);
        if (d === "approve" || d === "reject") setIntent(d);
      })
      .catch((e) => setError(e.message));
  }, [token]);

  async function submit(decision: "approve" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/intake/approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, decision, reason: decision === "reject" ? reason : undefined }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? "Request failed");
      setDone(data.status);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  if (error && !req)
    return <Shell><p className="rounded bg-rose-50 p-4 text-rose-900">{error}</p></Shell>;
  if (!req) return <Shell><p className="text-slate-500">Loading…</p></Shell>;

  const closed = done ?? (req.status !== "pending_approval" ? req.status : null);

  return (
    <Shell>
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Vendor change approval</p>
        <h1 className="text-xl font-semibold">
          {req.vendorName} <span className="font-mono text-sm text-slate-500">{req.vendorId}</span>
        </h1>
        {req.source && (
          <p className="text-sm text-slate-600">
            Requested by {req.source.from}: &ldquo;{req.source.subject}&rdquo;
          </p>
        )}
      </div>

      <table className="w-full overflow-hidden rounded border border-slate-200 text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr>
            <th className="px-3 py-2 font-medium">Field</th>
            <th className="px-3 py-2 font-medium">Current</th>
            <th className="px-3 py-2 font-medium">Requested</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {req.changes.map((c) => (
            <tr key={c.field}>
              <td className="px-3 py-2 text-slate-600">{FIELD_LABELS[c.field]}</td>
              <td className="px-3 py-2 text-slate-400 line-through">{c.from ?? "not on file"}</td>
              <td className="px-3 py-2 font-medium">{c.to}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {req.needsCallback && !closed && (
        <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">
          Before approving, call {req.vendorName} on the number already on file: <b>{req.callbackPhone}</b>. Do not use a
          number from the supplier&rsquo;s email.
        </p>
      )}

      <div className="text-sm">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Agent checks</p>
        <ul className="space-y-1">
          {req.checks.map((c, i) => (
            <li key={i} className="flex gap-2">
              <span className={`w-4 text-center font-bold ${c.level === "ok" ? "text-emerald-700" : "text-amber-700"}`}>
                {c.level === "ok" ? "✓" : "!"}
              </span>
              <span>{c.text}</span>
            </li>
          ))}
        </ul>
      </div>

      {req.source && (
        <details className="text-sm">
          <summary className="cursor-pointer text-slate-600">Show the supplier&rsquo;s email</summary>
          <pre className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-3 font-sans text-[13px]">{req.source.body}</pre>
        </details>
      )}

      {closed ? (
        <p
          className={`rounded p-4 text-sm font-medium ${closed === "approved" ? "bg-emerald-50 text-emerald-900" : "bg-slate-100 text-slate-800"}`}
        >
          {closed === "approved"
            ? "Approved. The vendor record has been updated and the approval is in its audit trail."
            : closed === "rejected"
              ? "Rejected. The vendor record was not changed, and the rejection is in its audit trail."
              : `This request is ${closed.replace("_", " ")}.`}
          {!done && req.decidedBy && (
            <span className="block font-normal">
              By {req.decidedBy}
              {req.decidedAt ? ` on ${new Date(req.decidedAt).toLocaleString()}` : ""}.
            </span>
          )}
          <a href={`/erp?vendor=${req.vendorId}`} className="mt-2 block font-semibold underline">
            Open the vendor record in the ERP →
          </a>
        </p>
      ) : req.expired ? (
        <p className="rounded bg-slate-100 p-4 text-sm">This approval link has expired.</p>
      ) : (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          {intent === "reject" && (
            <textarea
              className="w-full rounded border border-slate-300 p-2 text-sm"
              placeholder="Reason for rejecting (optional, saved in the audit trail)"
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          <div className="flex gap-3">
            <button
              disabled={busy}
              onClick={() => (intent === "approve" ? submit("approve") : setIntent("approve"))}
              className={`flex-1 rounded px-4 py-3 font-semibold text-white disabled:opacity-50 ${intent === "approve" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-emerald-500/80 hover:bg-emerald-600"}`}
            >
              {intent === "approve" ? "Confirm approve" : "Approve"}
            </button>
            <button
              disabled={busy}
              onClick={() => (intent === "reject" ? submit("reject") : setIntent("reject"))}
              className={`flex-1 rounded px-4 py-3 font-semibold text-white disabled:opacity-50 ${intent === "reject" ? "bg-rose-600 hover:bg-rose-700" : "bg-rose-500/80 hover:bg-rose-600"}`}
            >
              {intent === "reject" ? "Confirm reject" : "Reject"}
            </button>
          </div>
          {error && <p className="text-sm text-rose-700">{error}</p>}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-xl space-y-5 px-4 py-8 text-slate-900">{children}</div>;
}
