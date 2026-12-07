// Shared between the intake API and the /intake page. No server-only data here.

export interface InboundEmail {
  id: string;
  from: string;
  fromName: string;
  subject: string;
  receivedAt: string;
  body: string;
}

export type IntakeKind = "new_vendor" | "vendor_update" | "not_vendor_request";

export interface VendorFields {
  legalName?: string;
  taxId?: string;
  remitAddress?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  paymentTerms?: string;
  paymentMethod?: string;
  bankName?: string;
  routingNumber?: string;
  accountNumber?: string; // masked to the last 4 digits before it leaves the server
}

export const FIELD_LABELS: Record<keyof VendorFields, string> = {
  legalName: "Legal name",
  taxId: "Tax ID (EIN)",
  remitAddress: "Remit-to address",
  contactName: "AR contact",
  contactEmail: "AR email",
  contactPhone: "AR phone",
  paymentTerms: "Payment terms",
  paymentMethod: "Payment method",
  bankName: "Bank name",
  routingNumber: "Routing number",
  accountNumber: "Account number",
};

export const BANK_FIELDS: (keyof VendorFields)[] = ["bankName", "routingNumber", "accountNumber"];
// Changes the agent may apply on its own when the sender is registered and nothing looks off.
export const LOW_RISK_FIELDS: (keyof VendorFields)[] = ["contactName", "contactEmail", "contactPhone"];

export interface FieldChange {
  field: keyof VendorFields;
  from?: string;
  to: string;
}

export type CheckLevel = "ok" | "warn" | "block";
export interface Check {
  level: CheckLevel;
  text: string;
}

// One vendor master record as the mock ERP shows it. Sensitive values arrive masked.
export interface VendorView {
  id: string;
  fraudWatch: boolean;
  record: VendorFields;
  callbackPhone: string; // verified phone AP calls to confirm changes: never changed from an email
}

export type DraftStatus = "auto_applied" | "ready_for_review" | "awaiting_callback" | "on_hold";

export interface DraftRecord {
  draftId: string;
  kind: "new_vendor" | "vendor_update";
  status: DraftStatus;
  vendorId?: string; // existing vendor for updates
  vendorName: string;
  fields: VendorFields; // proposed record (new) or proposed values (update)
  changes: FieldChange[]; // updates only
  missing: string[];
  sourceEmailId: string;
  createdAt: string;
}

export interface IntakeResult {
  kind: IntakeKind;
  summary: string;
  checks: Check[];
  draft?: DraftRecord;
  routedTo?: string; // where a non-vendor email goes instead
  usage: { input: number; output: number };
}
