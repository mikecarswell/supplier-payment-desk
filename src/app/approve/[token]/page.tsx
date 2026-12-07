import { Suspense } from "react";
import ApproveClient from "./ApproveClient";

// The token is only known at request time, so it is read inside Suspense.
export default function ApprovePage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-slate-500">Loading…</p>}>
      <Token params={params} />
    </Suspense>
  );
}

async function Token({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ApproveClient token={token} />;
}
