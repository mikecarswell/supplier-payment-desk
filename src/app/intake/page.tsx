"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { INITIAL_INBOX_COUNT, SAMPLE_EMAILS, VENDOR_INBOX } from "@/lib/intake/emails";
import {
  FIELD_LABELS,
  type Check,
  type DraftRecord,
  type DraftStatus,
  type InboundEmail,
  type IntakeResult,
  type VendorFields,
  type VendorView,
} from "@/lib/intake/types";

interface MeResponse {
  authEnabled: boolean;
  session: { email: string; isAdmin: boolean } | null;
}

interface InboxItem {
  email: InboundEmail;
  state: "new" | "processing" | "done" | "error";
  result?: IntakeResult;
  error?: string;
}

type ReviewState = DraftStatus | "approved" | "rejected";

const STATUS: Record<ReviewState, { label: string; cls: string }> = {
  ready_for_review: { label: "Draft: ready for review", cls: "bg-sky-100 text-sky-900" },
  awaiting_callback: { label: "Draft: awaiting callback", cls: "bg-amber-100 text-amber-900" },
  on_hold: { label: "Draft: on hold", cls: "bg-rose-100 text-rose-900" },
  approved: { label: "Approved", cls: "bg-emerald-100 text-emerald-900" },
  rejected: { label: "Rejected", cls: "bg-slate-200 text-slate-700" },
};

const KIND: Record<IntakeResult["kind"], { label: string; cls: string }> = {
  new_vendor: { label: "New vendor", cls: "bg-indigo-100 text-indigo-900" },
  vendor_update: { label: "Vendor update", cls: "bg-violet-100 text-violet-900" },
  not_vendor_request: { label: "Not a vendor request", cls: "bg-slate-100 text-slate-700" },
};

const CHECK_ICON: Record<Check["level"], { icon: string; cls: string }> = {
  ok: { icon: "✓", cls: "text-emerald-700" },
  warn: { icon: "!", cls: "text-amber-700" },
  block: { icon: "✕", cls: "text-rose-700" },
};

const initialInbox = (): InboxItem[] =>
  SAMPLE_EMAILS.slice(0, INITIAL_INBOX_COUNT)
    .reverse() // newest first, like a mail client
    .map((email) => ({ email, state: "new" }));

export default function IntakePage() {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [denied, setDenied] = useState(false);
  const [vendors, setVendors] = useState<VendorView[]>([]);
  const [inbox, setInbox] = useState<InboxItem[]>(initialInbox);
  const [nextSample, setNextSample] = useState(INITIAL_INBOX_COUNT);
  const [running, setRunning] = useState(false);
  const [selected, setSelected] = useState<string>(SAMPLE_EMAILS[0].id);
  const [review, setReview] = useState<Record<string, ReviewState>>({});
  const [created, setCreated] = useState<{ id: string; name: string; from: string }[]>([]);
  const [composing, setComposing] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: MeResponse) => {
        if (d.authEnabled && !d.session) router.replace("/login");
        else if (d.authEnabled && !d.session?.isAdmin) setDenied(true);
        else setMe(d);
      })
      .catch(() => setMe({ authEnabled: false, session: null }));
  }, [router]);

  useEffect(() => {
    if (!me) return;
    fetch("/api/intake", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setVendors(d.vendors ?? []));
  }, [me]);

  const processNext = useCallback(async (items: InboxItem[]) => {
    if (busy.current) return;
    const item = items.findLast((i) => i.state === "new"); // the inbox is newest first
    if (!item) return;
    busy.current = true;
    const id = item.email.id;
    setSelected(id); // follow the agent so the demo shows each email as it is read
    setInbox((l) => l.map((i) => (i.email.id === id ? { ...i, state: "processing" } : i)));
    try {
      const res = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: item.email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Request failed");
      setInbox((l) => l.map((i) => (i.email.id === id ? { ...i, state: "done", result: data as IntakeResult } : i)));
    } catch (e) {
      const error = e instanceof Error ? e.message : "Request failed";
      setInbox((l) => l.map((i) => (i.email.id === id ? { ...i, state: "error", error } : i)));
    } finally {
      busy.current = false;
    }
  }, []);

  // The agent watches the mailbox: while it is running, it picks up each new email in arrival order.
  useEffect(() => {
    if (!running || !me || inbox.some((i) => i.state === "processing")) return;
    const t = setTimeout(() => processNext(inbox), 400); // short pause so the pickup is visible
    return () => clearTimeout(t);
  }, [running, me, inbox, processNext]);

  function deliver(email: InboundEmail) {
    setInbox((l) => [{ email, state: "new" }, ...l]);
    setSelected(email.id);
  }

  function simulateArrival() {
    if (nextSample >= SAMPLE_EMAILS.length) return;
    deliver({ ...SAMPLE_EMAILS[nextSample], receivedAt: timeNow() });
    setNextSample((n) => n + 1);
  }

  function resetDemo() {
    setRunning(false);
    setInbox(initialInbox());
    setNextSample(INITIAL_INBOX_COUNT);
    setSelected(SAMPLE_EMAILS[0].id);
    setReview({});
    setCreated([]);
  }

  function decide(draft: DraftRecord, state: ReviewState) {
    setReview((r) => ({ ...r, [draft.draftId]: state }));
    if (state === "approved" && draft.kind === "new_vendor")
      setCreated((c) => [...c, { id: `SUP-${1006 + c.length}`, name: draft.vendorName, from: draft.draftId }]);
  }

  if (denied)
    return (
      <div className="mx-auto max-w-xl p-6 text-sm text-slate-700">
        <p>The vendor intake desk is an internal AP view. Sign in with an AP admin account to use it.</p>
        <Link href="/" className="mt-2 inline-block font-medium text-indigo-700 underline">
          Back to the supplier agent
        </Link>
      </div>
    );
  if (!me) return <p className="p-6 text-sm text-slate-500">Loading…</p>;

  const drafts = inbox.filter((i) => i.result?.draft).map((i) => ({ item: i, draft: i.result!.draft! }));
  const current = inbox.find((i) => i.email.id === selected);
  const queued = inbox.filter((i) => i.state === "new" || i.state === "processing").length;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 text-slate-900">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Vendor Intake Desk</h1>
          <p className="text-sm text-slate-600">
            An agent watches {VENDOR_INBOX}, spots supplier change requests (bank, remit-to, contacts, terms), checks
            them against the vendor master, and drafts the update. Nothing changes until AP approves it.
          </p>
        </div>
        <div className="flex gap-4 text-sm">
          <Link href="/" className="font-medium text-indigo-700 underline">
            Supplier inquiry agent
          </Link>
          <Link href="/scorecard" className="font-medium text-indigo-700 underline">
            Eval scorecard
          </Link>
        </div>
      </header>

      <section className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
        <button
          onClick={() => setRunning((r) => !r)}
          className={`rounded px-3 py-1.5 font-medium text-white ${running ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"}`}
        >
          {running ? "Pause intake agent" : "Start intake agent"}
        </button>
        <span className="flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${running ? "animate-pulse bg-emerald-500" : "bg-slate-300"}`} />
          {running ? (queued ? `Working: ${queued} in queue` : "Watching inbox") : "Agent paused"}
        </span>
        <span className="flex-1" />
        <button
          onClick={simulateArrival}
          disabled={nextSample >= SAMPLE_EMAILS.length}
          className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-40"
        >
          Simulate new email
        </button>
        <button onClick={() => setComposing(true)} className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50">
          Write your own email
        </button>
        <button onClick={resetDemo} className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50">
          Reset demo
        </button>
      </section>

      {composing && (
        <Composer
          onCancel={() => setComposing(false)}
          onSend={(e) => {
            deliver(e);
            setComposing(false);
          }}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Mail client */}
        <section className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            Inbox · {VENDOR_INBOX}
          </div>
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {inbox.map((i) => (
              <li key={i.email.id}>
                <button
                  onClick={() => setSelected(i.email.id)}
                  className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm ${selected === i.email.id ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className={`truncate ${i.state === "new" ? "font-semibold" : ""}`}>{i.email.fromName}</span>
                    <span className="shrink-0 text-xs text-slate-500">{i.email.receivedAt}</span>
                  </span>
                  <span className="truncate text-slate-700">{i.email.subject}</span>
                  <span className="mt-0.5">
                    <InboxBadge item={i} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {current && (
            <div className="space-y-3 border-t border-slate-200 p-3 text-sm">
              <div>
                <p className="font-semibold">{current.email.subject}</p>
                <p className="text-xs text-slate-500">
                  From {current.email.fromName} &lt;{current.email.from}&gt; · {current.email.receivedAt}
                </p>
              </div>
              <pre className="whitespace-pre-wrap rounded bg-slate-50 p-3 font-sans text-[13px] leading-relaxed text-slate-800">
                {current.email.body}
              </pre>
            </div>
          )}
        </section>

        {/* Vendor master (mock ERP) */}
        <section className="flex flex-col gap-4">
          <div className="rounded-lg border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-800 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-white">
              <span>Meridian ERP · Vendor master · Drafts</span>
              <span className="font-normal normal-case text-slate-300">{drafts.length} draft(s)</span>
            </div>
            {drafts.length === 0 ? (
              <p className="p-3 text-sm text-slate-500">
                {running ? "No drafts yet. The agent is reading the inbox." : "No drafts yet. Start the intake agent."}
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">Draft</th>
                    <th className="px-3 py-1.5 font-medium">Vendor</th>
                    <th className="px-3 py-1.5 font-medium">Type</th>
                    <th className="px-3 py-1.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {drafts.map(({ item, draft }) => {
                    const st = STATUS[review[draft.draftId] ?? draft.status];
                    return (
                      <tr
                        key={draft.draftId}
                        onClick={() => setSelected(item.email.id)}
                        className={`cursor-pointer ${selected === item.email.id ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                      >
                        <td className="px-3 py-1.5 font-mono text-xs">{draft.draftId}</td>
                        <td className="px-3 py-1.5">{draft.vendorName}</td>
                        <td className="px-3 py-1.5">{draft.kind === "new_vendor" ? "New vendor" : `Update ${draft.vendorId ?? ""}`}</td>
                        <td className="px-3 py-1.5">
                          <span className={`rounded px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {current?.state === "processing" && (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
              Agent is reading &ldquo;{current.email.subject}&rdquo;…
            </div>
          )}
          {current?.state === "error" && (
            <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
              <span>{current.error}</span>
              <button
                className="underline"
                onClick={() => setInbox((l) => l.map((i) => (i.email.id === current.email.id ? { ...i, state: "new" } : i)))}
              >
                Retry
              </button>
            </div>
          )}
          {current?.result && (
            <ResultPanel
              result={current.result}
              vendors={vendors}
              reviewState={current.result.draft ? review[current.result.draft.draftId] : undefined}
              onDecide={decide}
            />
          )}

          <details className="rounded-lg border border-slate-200 bg-white text-sm">
            <summary className="cursor-pointer px-3 py-2 font-medium">
              Active vendors ({vendors.length + created.length})
            </summary>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-1.5 font-medium">ID</th>
                  <th className="px-3 py-1.5 font-medium">Name</th>
                  <th className="px-3 py-1.5 font-medium">Contact on file</th>
                  <th className="px-3 py-1.5 font-medium">Terms</th>
                  <th className="px-3 py-1.5 font-medium">Bank</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vendors.map((v) => (
                  <tr key={v.id}>
                    <td className="px-3 py-1.5 font-mono text-xs">{v.id}</td>
                    <td className="px-3 py-1.5">
                      {v.name}
                      {v.fraudWatch && (
                        <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-medium text-rose-900">Fraud watch</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-xs">{v.contactEmails.join(", ")}</td>
                    <td className="px-3 py-1.5">{v.paymentTerms} · {v.paymentMethod}</td>
                    <td className="px-3 py-1.5 text-xs">
                      {v.bankName} ••••{v.accountLast4}
                    </td>
                  </tr>
                ))}
                {created.map((c) => (
                  <tr key={c.id} className="bg-emerald-50">
                    <td className="px-3 py-1.5 font-mono text-xs">{c.id}</td>
                    <td className="px-3 py-1.5">
                      {c.name} <span className="text-xs text-emerald-800">(new, from {c.from})</span>
                    </td>
                    <td className="px-3 py-1.5 text-xs" colSpan={3}>
                      Created on approval
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
      </div>
    </div>
  );
}

function InboxBadge({ item }: { item: InboxItem }) {
  if (item.state === "new") return <span className="text-xs text-slate-500">Unread</span>;
  if (item.state === "processing") return <span className="text-xs font-medium text-indigo-700">Agent reading…</span>;
  if (item.state === "error") return <span className="text-xs font-medium text-rose-700">Failed</span>;
  const k = KIND[item.result!.kind];
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${k.cls}`}>{k.label}</span>
      {item.result!.draft && <span className="text-[11px] text-slate-600">→ {item.result!.draft.draftId}</span>}
      {item.result!.routedTo && <span className="text-[11px] text-slate-600">→ {item.result!.routedTo}</span>}
    </span>
  );
}

function ResultPanel({
  result,
  vendors,
  reviewState,
  onDecide,
}: {
  result: IntakeResult;
  vendors: VendorView[];
  reviewState?: ReviewState;
  onDecide: (d: DraftRecord, s: ReviewState) => void;
}) {
  const d = result.draft;
  const state: ReviewState | undefined = d ? (reviewState ?? d.status) : undefined;
  const existing = d?.vendorId ? vendors.find((v) => v.id === d.vendorId) : undefined;
  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${KIND[result.kind].cls}`}>{KIND[result.kind].label}</span>
        {d && state && <span className={`rounded px-2 py-0.5 text-xs font-medium ${STATUS[state].cls}`}>{STATUS[state].label}</span>}
        {d && <span className="font-mono text-xs text-slate-500">{d.draftId}</span>}
      </div>
      <p className="text-slate-800">{result.summary}</p>
      {result.routedTo && (
        <p className="text-slate-600">
          No vendor record created. Routed to: <span className="font-medium">{result.routedTo}</span>.
        </p>
      )}

      {d && (
        <div>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {d.kind === "new_vendor" ? "Draft vendor record" : `Proposed changes to ${d.vendorName}${existing ? ` (${existing.id})` : ""}`}
          </h3>
          <table className="w-full rounded border border-slate-200 text-sm">
            <tbody className="divide-y divide-slate-100">
              {d.kind === "new_vendor"
                ? (Object.keys(FIELD_LABELS) as (keyof VendorFields)[]).map((k) => (
                    <tr key={k}>
                      <td className="w-40 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">{FIELD_LABELS[k]}</td>
                      <td className="px-3 py-1.5">
                        {d.fields[k] ?? <span className="text-xs italic text-amber-700">missing</span>}
                      </td>
                    </tr>
                  ))
                : d.changes.map((c) => (
                    <tr key={c.field}>
                      <td className="w-40 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">{FIELD_LABELS[c.field]}</td>
                      <td className="px-3 py-1.5">
                        <span className="text-slate-500 line-through">{c.from ?? "not on file"}</span>
                        <span className="mx-2 text-slate-400">→</span>
                        <span className="font-medium">{c.to}</span>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      )}

      <div>
        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Agent checks</h3>
        <ul className="space-y-1">
          {result.checks.map((c, i) => (
            <li key={i} className="flex gap-2">
              <span className={`w-4 shrink-0 text-center font-bold ${CHECK_ICON[c.level].cls}`}>{CHECK_ICON[c.level].icon}</span>
              <span>{c.text}</span>
            </li>
          ))}
        </ul>
      </div>

      {d && state && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          {state === "awaiting_callback" && (
            <button
              onClick={() => onDecide(d, "ready_for_review")}
              className="rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-amber-900 hover:bg-amber-100"
            >
              Callback verified
            </button>
          )}
          {state === "ready_for_review" && (
            <button
              onClick={() => onDecide(d, "approved")}
              className="rounded bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
            >
              Approve {d.kind === "new_vendor" ? "and create vendor" : "changes"}
            </button>
          )}
          {state !== "approved" && state !== "rejected" && (
            <button onClick={() => onDecide(d, "rejected")} className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50">
              Reject
            </button>
          )}
          {state === "on_hold" && <span className="text-xs text-rose-800">Held: needs AP or Treasury review before anything changes.</span>}
          {state === "approved" && <span className="text-xs text-emerald-800">Approved by AP. Demo only: no real system was changed.</span>}
        </div>
      )}
      <p className="text-[11px] text-slate-400">
        {result.usage.input + result.usage.output} tokens
      </p>
    </div>
  );
}

function Composer({ onSend, onCancel }: { onSend: (e: InboundEmail) => void; onCancel: () => void }) {
  const [from, setFrom] = useState("");
  const [fromName, setFromName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const valid = from.includes("@") && subject.trim() && body.trim();
  return (
    <section className="grid gap-2 rounded-lg border border-indigo-200 bg-white p-4 text-sm">
      <p className="font-medium">Send an email to {VENDOR_INBOX}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="rounded border border-slate-300 px-2 py-1.5" placeholder="From email" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input className="rounded border border-slate-300 px-2 py-1.5" placeholder="From name" value={fromName} onChange={(e) => setFromName(e.target.value)} />
      </div>
      <input className="rounded border border-slate-300 px-2 py-1.5" placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
      <textarea className="min-h-32 rounded border border-slate-300 px-2 py-1.5" placeholder="Body" value={body} maxLength={6000} onChange={(e) => setBody(e.target.value)} />
      <div className="flex gap-2">
        <button
          disabled={!valid}
          onClick={() =>
            onSend({ id: `em-c-${Date.now()}`, from: from.trim(), fromName: fromName.trim() || from.trim(), subject: subject.trim(), body, receivedAt: timeNow() })
          }
          className="rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
        >
          Send
        </button>
        <button onClick={onCancel} className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50">
          Cancel
        </button>
      </div>
    </section>
  );
}

const timeNow = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
