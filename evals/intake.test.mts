// No-API checks for the vendor-update routing rules and the approval email. Run: npm test
// The model only extracts fields; these rules decide what happens to the vendor record.
import assert from "node:assert/strict";
import { clean, vendorUpdate, type Extraction } from "../src/lib/intake/agent";
import { approvalEmailContent } from "../src/lib/intake/notify";
import { dmarcPassed } from "../src/lib/intake/gmail";
import type { InboundEmail, VendorFields } from "../src/lib/intake/types";

let n = 0;
const t = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok  ${name}`);
};

const email = (from: string): InboundEmail => ({
  id: "e1",
  from,
  fromName: "Test",
  subject: "Update",
  receivedAt: new Date().toISOString(),
  body: "",
});
const ext = (vendor_name: string, fields: VendorFields, concerns: string[] = []): Extraction => ({
  kind: "vendor_update",
  summary: "test",
  vendor_name,
  fields,
  concerns,
});
const route = (from: string, x: Extraction, registered = {}) => vendorUpdate(email(from), x, registered);
const NEW_CONTACT = { contactName: "Luis Ortega", contactEmail: "luis@northwindpkg.com", contactPhone: "(312) 555-0177" };
const NEW_BANK = { bankName: "Great Lakes Bank", routingNumber: "071000013", accountNumber: "55501234" };

t("contact-only change from a registered contact is applied automatically", () => {
  const r = route("j.chen@northwindpkg.com", ext("Northwind Packaging", NEW_CONTACT));
  assert.equal(r.draft?.status, "auto_applied");
  assert.equal(r.draft?.vendorId, "SUP-1001");
});

t("contact change with red flags in the wording waits for AP", () => {
  const r = route("j.chen@northwindpkg.com", ext("Northwind Packaging", NEW_CONTACT, ["urgent tone"]));
  assert.equal(r.draft?.status, "ready_for_review");
});

t("bank change from a registered contact needs approval and a callback", () => {
  const r = route("j.chen@northwindpkg.com", ext("Northwind Packaging", NEW_BANK));
  assert.equal(r.draft?.status, "awaiting_callback");
  assert.ok(r.checks.some((c) => c.text.includes("+1 (312) 555-0141") && c.text.includes("AP-06")));
});

t("bank change mixed with contact change is never auto-applied", () => {
  const r = route("j.chen@northwindpkg.com", ext("Northwind Packaging", { ...NEW_CONTACT, ...NEW_BANK }));
  assert.notEqual(r.draft?.status, "auto_applied");
});

t("bank change from an unregistered Gmail address is held", () => {
  const r = route("northwind.billing@gmail.com", ext("Northwind Packaging", NEW_BANK));
  assert.equal(r.draft?.status, "on_hold");
  assert.ok(r.checks.some((c) => c.level === "block"));
});

t("contact change from an unregistered sender is held, not applied", () => {
  const r = route("northwind.billing@gmail.com", ext("Northwind Packaging", NEW_CONTACT));
  assert.equal(r.draft?.status, "on_hold");
});

t("look-alike domain is called out as impersonation", () => {
  const r = route("accounts@cedarpine-co.com", ext("Cedar & Pine Office Supply", NEW_CONTACT));
  assert.equal(r.draft?.status, "on_hold");
  assert.ok(r.checks.some((c) => c.text.includes("imitates")));
});

t("bank change for a vendor on fraud watch is held even from its own contact", () => {
  const r = route("accounts@cedarpine.co", ext("Cedar & Pine Office Supply", NEW_BANK));
  assert.equal(r.draft?.status, "on_hold");
  assert.ok(r.checks.some((c) => c.text.includes("fraud watch")));
});

t("remit-to change needs a callback under AP-09", () => {
  const r = route("j.chen@northwindpkg.com", ext("Northwind Packaging", { remitAddress: "PO Box 7788, Chicago, IL 60690" }));
  assert.equal(r.draft?.status, "awaiting_callback");
  assert.ok(r.checks.some((c) => c.text.includes("AP-09")));
});

t("payment terms change goes to AP for approval", () => {
  const r = route("j.chen@northwindpkg.com", ext("Northwind Packaging", { paymentTerms: "Net 45" }));
  assert.equal(r.draft?.status, "ready_for_review");
});

t("demo sender registered in settings is matched to its vendor", () => {
  const r = route("demo.supplier@gmail.com", ext("Northwind", NEW_BANK), { "SUP-1001": ["demo.supplier@gmail.com"] });
  assert.equal(r.draft?.vendorId, "SUP-1001");
  assert.equal(r.draft?.status, "awaiting_callback");
});

t("registered demo sender cannot change a different vendor by naming it", () => {
  const r = route("demo.supplier@gmail.com", ext("Brightline Logistics", NEW_BANK), { "SUP-1001": ["demo.supplier@gmail.com"] });
  assert.equal(r.draft?.vendorId, "SUP-1001");
});

t("full account number never leaves the agent", () => {
  const r = route("j.chen@northwindpkg.com", ext("Northwind Packaging", NEW_BANK));
  const acct = r.draft?.changes.find((c) => c.field === "accountNumber");
  assert.equal(acct?.to, "••••1234");
  assert.ok(!JSON.stringify(r).includes("55501234"));
});

t("values already on file are not reported as changes", () => {
  const r = route("j.chen@northwindpkg.com", ext("Northwind Packaging", { paymentTerms: "Net 30" }));
  assert.equal(r.draft?.changes.length, 0);
  assert.notEqual(r.draft?.status, "auto_applied");
});

t("unknown vendor is held", () => {
  const r = route("someone@acme-widgets.com", ext("Acme Widgets", NEW_CONTACT));
  assert.equal(r.draft?.status, "on_hold");
});

t("clean drops blanks and unknown payment methods, normalizes known ones", () => {
  assert.deepEqual(clean({ bankName: "  ", paymentMethod: "ach" }), { paymentMethod: "ACH" });
  assert.deepEqual(clean({ paymentMethod: "Bitcoin", contactName: " Ana " }), { contactName: "Ana" });
});

t("approval email escapes HTML from the supplier's email", () => {
  const { html, subject } = approvalEmailContent({
    vendorName: "Northwind",
    vendorId: "SUP-1001",
    changes: [{ field: "bankName", from: "Old", to: '<img src=x onerror=alert(1)>"Bank' }],
    checks: [{ level: "warn", text: "<script>x</script>" }],
    needsCallback: true,
    callbackPhone: "+1 (312) 555-0141",
    sourceFrom: "a@b.com",
    sourceSubject: '"><a href="https://evil.example">click</a>',
    link: "https://app.example/approve/abc",
  });
  assert.ok(!html.includes("<img src=x"));
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes('href="https://evil.example"'));
  assert.ok(html.includes("https://app.example/approve/abc?d=approve"));
  assert.ok(subject.startsWith("Approval needed: Northwind"));
});

t("Gmail sender is trusted only when DMARC passes for the From domain", () => {
  const ok = "mx.google.com; dkim=pass header.i=@gmail.com; spf=pass smtp.mailfrom=x@gmail.com; dmarc=pass (p=NONE sp=QUARANTINE dis=NONE) header.from=gmail.com";
  assert.equal(dmarcPassed(ok, "someone@gmail.com"), true);
  assert.equal(dmarcPassed(ok.replace("dmarc=pass", "dmarc=fail"), "someone@gmail.com"), false);
  assert.equal(dmarcPassed(ok, "ap@northwindpkg.com"), false); // passed for a different domain
  assert.equal(dmarcPassed("", "someone@gmail.com"), false);
});

console.log(`\n${n} intake checks passed`);
