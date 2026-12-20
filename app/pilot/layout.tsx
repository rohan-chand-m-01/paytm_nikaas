import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./pilot.css";

export const metadata: Metadata = { title: "Paytm Nikaas | Pilot", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function PilotLayout({ children }: { children: ReactNode }) {
  return <>
    <header className="topbar"><div className="bar-inner">
      <Link href="/pilot" className="brand">Paytm Nikaas</Link>
      <Link href="/" className="top-button">Open sandbox</Link>
    </div></header>
    <main className="page-shell pilot-shell">{children}</main>
  </>;
}
