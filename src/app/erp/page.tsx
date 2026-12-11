"use client";

// Mock ERP vendor master screen for the demo. Reads the same vendor records the intake desk
// updates, and refreshes every few seconds so an approval shows up here on its own.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AuditEntry, StoredChange } from "@/lib/intake/store";
import { FIELD_LABELS, type FieldChange, type VendorFields, type VendorView } from "@/lib/intake/types";

interface LiveState {
  vendors: VendorView[];
  changes: StoredChange[];
  audit: AuditEntry[];
}

const POLL_MS = 2500;
const FLASH_MS = 12000;

const SECTIONS: { title: string; fields: (keyof VendorFields)[] }[] = [
  { title: "General", fields: ["legalName", "taxId"] },
  { title: "Remittance", fields: ["remitAddress", "paymentMethod", "paymentTerms"] },
  { title: "Banking (ACH)", fields: ["bankName", "routingNumber", "accountNumber"] },
  { title: "AR contact", fields: ["contactName", "contactEmail", "contactPhone"] },
];

const time = (iso: string) =>
  new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

const fieldList = (changes: FieldChange[] = []) => changes.map((c) => FIELD_LABELS[c.field]).join(", ");

export default function ErpPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [denied, setDenied] = useState(false);
  const [state, setState] = useState<LiveState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vendorId, setVendorId] = useState("SUP-1001");
  const [flash, setFlash] = useState<{ vendorId: string; fields: (keyof VendorFields)[]; until: number } | null>(null);
  const lastSeenUpdate = useRef<number | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("vendor");
    fetch("/api/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (v) setVendorId(v.toUpperCase());
        if (d.authEnabled && !d.session) router.replace("/login");
        else if (d.authEnabled && !d.session?.isAdmin) setDenied(true);
        else setReady(true);
      })
      .catch(() => setReady(true));
  }, [router]);

  const load = useCallback(async () => {
    if (inFlight.current) return; // a slow poll must not overwrite a newer one
    inFlight.current = true;
    try {
      const r = await fetch("/api/intake/live", { cache: "no-store" });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error ?? "Could not load the ERP.");
      setError(null);
      const s = data as LiveState;
      // When a vendor record changes while the page is open, jump to it and highlight the fields.
      const newest = s.audit.find((a) => a.action === "applied" || a.action === "auto_applied");
      const id = newest?.id ?? 0;
      if (lastSeenUpdate.current !== null && id !== lastSeenUpdate.current && newest) {
        const fields = ((newest.detail.changes as FieldChange[] | undefined) ?? []).map((c) => c.field);
        setVendorId(newest.vendorId);
        setFlash({ vendorId: newest.vendorId, fields, until: Date.now() + FLASH_MS });
      }
      lastSeenUpdate.current = id;
      setState(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the ERP.");
    } finally {
      inFlight.current = false;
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

  const vendor = state?.vendors.find((v) => v.id === vendorId) ?? state?.vendors[0];
  const vendorAudit = state?.audit.filter((a) => a.vendorId === vendor?.id) ?? [];
  const updates = vendorAudit.filter((a) => a.action === "applied" || a.action === "auto_applied");
  const latest = updates[0];

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);

  if (denied)
    return <p className="mx-auto max-w-xl p-6 text-sm text-slate-700">Sign in with an AP admin account to open the ERP.</p>;
  if (!ready || !state) return <p className="p-6 text-sm text-slate-500">{error ?? "Loading…"}</p>;
  if (!vendor) return <p className="p-6 text-sm text-slate-500">No vendors on file. Run npm run db:intake.</p>;
  const pending = state.changes.filter((c) => c.vendorId === vendor.id && c.status === "pending_approval");
  const latestChanges = (latest?.detail.changes as FieldChange[] | undefined) ?? [];
  const flashing = flash?.vendorId === vendor.id ? flash : null;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="flex items-center gap-6 bg-[#1f3a5f] px-4 py-2 text-sm text-white">
        <span className="font-semibold tracking-wide">Meridian ERP</span>
        <nav className="hidden gap-4 text-slate-300 sm:flex">
          <span>General Ledger</span>
          <span>Purchasing</span>
          <span className="border-b-2 border-white pb-0.5 text-white">Payables</span>
          <span>Reports</span>
        </nav>
        <span className="ml-auto text-xs text-slate-300">Meridian Foods · AP</span>
      </header>

      <div className="flex">
        <aside className="hidden w-56 shrink-0 border-r border-slate-300 bg-white md:block">
          <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vendor info</p>
          <ul>
            {state.vendors.map((v) => (
              <li key={v.id}>
                <button
                  onClick={() => setVendorId(v.id)}
                  className={`w-full px-3 py-2 text-left text-sm ${v.id === vendor.id ? "bg-blue-50 font-semibold text-[#1f3a5f]" : "hover:bg-slate-50"}`}
                >
                  <span className="block truncate">{v.record.legalName}</span>
                  <span className="font-mono text-[11px] text-slate-500">{v.id}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <main className="flex-1 space-y-4 p-4">
          <div className="text-xs text-slate-500">Payables › Vendor info › {vendor.id}</div>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold">{vendor.record.legalName}</h1>
            <span className="font-mono text-sm text-slate-500">{vendor.id}</span>
            <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900">Active</span>
            {vendor.fraudWatch && <span className="rounded bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-900">Fraud watch</span>}
            <select
              value={vendor.id}
              onChange={(e) => setVendorId(e.target.value)}
              className="ml-auto rounded border border-slate-300 bg-white px-2 py-1 text-sm md:hidden"
            >
              {state.vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id} · {v.record.legalName}
                </option>
              ))}
            </select>
          </div>

          {flashing && latest && (
            <div className="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              <b>Vendor record updated</b> just now: {fieldList(latestChanges)}
              {latest.action === "applied" ? `, approved by ${String(latest.detail.approvedBy ?? "")}` : ", applied automatically"}.
            </div>
          )}
          {pending.map((c) => (
            <div key={c.id} className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <b>Change pending approval:</b> {fieldList(c.changes)}. Sent to {c.approverEmail || "the approver"}. The record
              below is unchanged until it is approved.
            </div>
          ))}

          <div className="grid gap-4 lg:grid-cols-2">
            {SECTIONS.map((sec) => (
              <section key={sec.title} className="rounded border border-slate-300 bg-white">
                <h2 className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {sec.title}
                </h2>
                <div className="space-y-2 p-3">
                  {sec.fields.map((f) => {
                    const hot = flashing?.fields.includes(f);
                    const was = latestChanges.find((c) => c.field === f);
                    return (
                      <label key={f} className="grid grid-cols-[9rem_1fr] items-center gap-2 text-sm">
                        <span className="text-slate-500">{FIELD_LABELS[f]}</span>
                        <span
                          className={`rounded border px-2 py-1 transition-colors duration-1000 ${hot ? "border-emerald-400 bg-emerald-100" : "border-slate-300 bg-slate-50"}`}
                        >
                          {vendor.record[f] ?? <span className="italic text-slate-400">not on file</span>}
                          {hot && was && <span className="block text-[11px] text-slate-500">was {was.from ?? "not on file"}</span>}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <section className="rounded border border-slate-300 bg-white">
            <h2 className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Change history
            </h2>
            {updates.length === 0 ? (
              <p className="p-3 text-sm text-slate-500">No changes since the record was created.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">When</th>
                    <th className="px-3 py-1.5 font-medium">Field</th>
                    <th className="px-3 py-1.5 font-medium">Old value</th>
                    <th className="px-3 py-1.5 font-medium">New value</th>
                    <th className="px-3 py-1.5 font-medium">Approved by</th>
                  </tr>
                </thead>
                <tbody>
                  {updates.flatMap((u) =>
                    ((u.detail.changes as FieldChange[] | undefined) ?? []).map((c, i) => (
                      <tr key={`${u.id}-${i}`} className="border-t border-slate-100">
                        <td className="whitespace-nowrap px-3 py-1.5 text-slate-500">{time(u.at)}</td>
                        <td className="px-3 py-1.5">{FIELD_LABELS[c.field]}</td>
                        <td className="px-3 py-1.5 text-slate-400 line-through">{c.from ?? "not on file"}</td>
                        <td className="px-3 py-1.5 font-medium">{c.to}</td>
                        <td className="px-3 py-1.5 text-slate-600">
                          {u.action === "applied" ? String(u.detail.approvedBy ?? "") : "Automatic (low-risk contact change)"}
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
