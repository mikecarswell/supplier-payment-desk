import { authEnabled, getSession } from "@/lib/supabase/server";

// The intake desk is an internal AP view (fraud watch, vendor master data),
// so with sign-in on only admins may use it.
export async function isIntakeAdmin(): Promise<boolean> {
  if (!authEnabled()) return true;
  const session = await getSession();
  return Boolean(session?.isAdmin);
}
