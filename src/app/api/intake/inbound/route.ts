import crypto from "node:crypto";
import { after } from "next/server";
import { intakeConfig } from "@/lib/intake/config";
import { handleEmail } from "@/lib/intake/pipeline";
import { insertEmail } from "@/lib/intake/store";

export const maxDuration = 60;

const MAX_BODY_CHARS = 6000;

// Postmark inbound webhook. Postmark posts each email received at the inbound address here,
// with the shared password as basic auth. The email is stored, then read by the agent after
// the response so Postmark gets a quick 200.
export async function POST(request: Request) {
  const cfg = intakeConfig();
  if (!cfg.webhookSecret || !validAuth(request.headers.get("authorization"), cfg.webhookSecret))
    return new Response("Unauthorized", { status: 401 });

  let m: PostmarkInbound;
  try {
    m = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const from = (m.FromFull?.Email ?? m.From ?? "").trim().toLowerCase();
  if (!from.includes("@")) return Response.json({ error: "No sender" }, { status: 400 });

  // Only the demo's own addresses are processed: no Claude cost or screen time for anyone else.
  if (!cfg.allowedSenders.includes(from)) return Response.json({ ignored: true });

  const body = (m.TextBody?.trim() || stripHtml(m.HtmlBody ?? "")).slice(0, MAX_BODY_CHARS);
  const id = await insertEmail(
    { from, fromName: (m.FromFull?.Name || m.FromName || from).slice(0, 200), subject: (m.Subject ?? "(no subject)").slice(0, 300), body },
    m.MessageID,
  );
  if (id) {
    const base = new URL(request.url).origin;
    after(() => handleEmail(id, base));
  }
  return Response.json({ ok: true });
}

interface PostmarkInbound {
  From?: string;
  FromName?: string;
  FromFull?: { Email?: string; Name?: string };
  Subject?: string;
  TextBody?: string;
  HtmlBody?: string;
  MessageID?: string;
}

function validAuth(header: string | null, secret: string): boolean {
  if (!header?.startsWith("Basic ")) return false;
  const decoded = Buffer.from(header.slice(6), "base64").toString();
  const password = decoded.slice(decoded.indexOf(":") + 1); // "user:password"
  const a = Buffer.from(password);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const stripHtml = (h: string) =>
  h
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
