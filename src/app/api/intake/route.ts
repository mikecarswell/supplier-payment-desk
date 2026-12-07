import Anthropic from "@anthropic-ai/sdk";
import { processEmail, vendorMaster } from "@/lib/intake/agent";
import type { InboundEmail } from "@/lib/intake/types";
import { authEnabled, getSession } from "@/lib/supabase/server";

export const maxDuration = 60;

const MAX_BODY_CHARS = 6000;

// The intake desk is an internal AP view (it shows fraud watch and vendor master data),
// so with sign-in on only admins may use it.
async function allowed(): Promise<boolean> {
  if (!authEnabled()) return true;
  const session = await getSession();
  return Boolean(session?.isAdmin);
}

export async function GET() {
  if (!(await allowed())) return Response.json({ error: "AP admins only." }, { status: 403 });
  return Response.json({ vendors: vendorMaster() });
}

export async function POST(request: Request) {
  if (!(await allowed())) return Response.json({ error: "AP admins only." }, { status: 403 });
  let email: InboundEmail;
  try {
    email = (await request.json()).email;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const str = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
  if (
    !email ||
    !str(email.id, 50) ||
    !str(email.from, 200) ||
    !email.from.includes("@") ||
    !str(email.fromName, 200) ||
    !str(email.subject, 300) ||
    !str(email.body, MAX_BODY_CHARS) ||
    !email.body.trim()
  )
    return Response.json({ error: `Email needs a sender address, subject and a body under ${MAX_BODY_CHARS} characters.` }, { status: 400 });

  try {
    return Response.json(await processEmail(email));
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError)
      return Response.json({ error: "The demo is busy. Try again in a minute." }, { status: 429 });
    if (err instanceof Anthropic.APIError) {
      console.error("Anthropic API error", err.status, err.message);
      return Response.json({ error: "The agent is unavailable right now." }, { status: 502 });
    }
    console.error(err);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
