import type { Metadata } from "next";

export const metadata: Metadata = { title: "Vendor Info · Meridian ERP" };

export default function ErpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
