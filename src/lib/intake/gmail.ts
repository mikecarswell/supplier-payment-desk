// Reads supplier emails from a Google Workspace / Gmail inbox over IMAP, and sends approval
// emails from it over SMTP. Uses a Google app password (GMAIL_APP_PASSWORD) for the
// INTAKE_FROM_EMAIL account. This is the no-Postmark route: the live desk triggers a check
// while it is open.
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import { intakeConfig } from "./config";
import { handleEmail } from "./pipeline";
import { insertEmail } from "./store";

// Gmail label added to every email the desk has taken in, so it is never read twice (even after
// a demo reset clears the stored emails). Visible in the inbox, which also helps on camera.
const DONE_LABEL = "Supplier Intake";
const MAX_BODY_CHARS = 6000;
const MIN_CHECK_MS = 8000;

let lastCheck = 0;
let running: Promise<number> | null = null;

export const gmailEnabled = () => {
  const cfg = intakeConfig();
  return Boolean(cfg.gmailAppPassword && cfg.fromEmail);
};

// Checks the inbox at most every few seconds per server instance. Returns how many new
// supplier emails were taken in. Duplicates across instances are dropped by the Message-ID check.
export function checkInbox(base: string): Promise<number> {
  if (!gmailEnabled()) return Promise.resolve(0);
  if (running) return running;
  if (Date.now() - lastCheck < MIN_CHECK_MS) return Promise.resolve(0);
  lastCheck = Date.now();
  running = readNew(base)
    .catch((e) => {
      console.error("Inbox check failed", e instanceof Error ? e.message : e);
      return 0;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

async function readNew(base: string): Promise<number> {
  const cfg = intakeConfig();
  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: { user: cfg.fromEmail, pass: cfg.gmailAppPassword },
    logger: false,
  });
  await client.connect();
  let taken = 0;
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = await client.search({ gmraw: `newer_than:2d -label:"${DONE_LABEL}"` }, { uid: true });
      if (!uids || uids.length === 0) return 0;

      // Envelopes first: only the demo's allowed senders are downloaded, labeled and processed.
      // Everyone else's mail is left exactly as it was.
      const wanted: number[] = [];
      for await (const m of client.fetch(uids, { envelope: true }, { uid: true })) {
        const from = m.envelope?.from?.[0]?.address?.toLowerCase() ?? "";
        if (cfg.allowedSenders.includes(from)) wanted.push(m.uid);
      }
      if (wanted.length === 0) return 0;

      const ids: string[] = [];
      for await (const m of client.fetch(wanted, { source: true }, { uid: true })) {
        if (!m.source) continue;
        const mail = await simpleParser(m.source);
        const sender = mail.from?.value?.[0];
        const from = (sender?.address ?? "").toLowerCase();
        if (!cfg.allowedSenders.includes(from)) continue;
        const body = (mail.text?.trim() || stripHtml(typeof mail.html === "string" ? mail.html : "")).slice(0, MAX_BODY_CHARS);
        const id = await insertEmail(
          { from, fromName: (sender?.name || from).slice(0, 200), subject: (mail.subject ?? "(no subject)").slice(0, 300), body },
          mail.messageId ?? `gmail-uid-${m.uid}`,
        );
        if (id) ids.push(id);
      }
      await client.messageFlagsAdd(wanted, [DONE_LABEL], { uid: true, useLabels: true });

      // Run the agent on each new email. The desk keeps polling, so results show as they finish.
      await Promise.all(ids.map((id) => handleEmail(id, base)));
      taken = ids.length;
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  return taken;
}

// Sends one email from the Gmail account. Returns true if Gmail accepted it.
export async function sendViaGmail(msg: { to: string; subject: string; html: string; text: string }): Promise<boolean> {
  const cfg = intakeConfig();
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: cfg.fromEmail, pass: cfg.gmailAppPassword },
  });
  try {
    await transport.sendMail({ from: `Supplier Help Portal <${cfg.fromEmail}>`, ...msg });
    return true;
  } catch (e) {
    console.error("Gmail send failed", e instanceof Error ? e.message : e);
    return false;
  }
}

const stripHtml = (h: string) =>
  h
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
