// Settings for the live intake desk. Real addresses live in environment variables, never in code.

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export const intakeConfig = () => ({
  // Password Postmark sends (basic auth) when it posts an inbound email to the webhook.
  webhookSecret: process.env.INTAKE_WEBHOOK_SECRET ?? "",
  // Only emails from these senders are processed. Everything else is dropped unread.
  allowedSenders: list(process.env.INTAKE_ALLOWED_SENDERS),
  // Demo senders registered as vendor contacts: "email=SUP-1001,email2=SUP-1002".
  registeredSenders: Object.fromEntries(
    list(process.env.INTAKE_REGISTERED_SENDERS)
      .map((pair) => pair.split("="))
      .filter(([e, id]) => e && id)
      .map(([e, id]) => [e, id.toUpperCase()]),
  ) as Record<string, string>,
  approverEmail: process.env.INTAKE_APPROVER_EMAIL ?? "",
  approverName: process.env.INTAKE_APPROVER_NAME || "AP Manager",
  postmarkToken: process.env.POSTMARK_SERVER_TOKEN ?? "",
  // Google app password for INTAKE_FROM_EMAIL: read supplier mail and send approvals via Gmail.
  gmailAppPassword: (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, ""),
  fromEmail: process.env.INTAKE_FROM_EMAIL ?? "",
  publicBaseUrl: process.env.INTAKE_PUBLIC_BASE_URL ?? "",
});
