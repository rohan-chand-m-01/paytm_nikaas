import type { Metadata } from "next";
import { MotionConfig } from "framer-motion";
import "@fontsource-variable/manrope";
import "./globals.css";

export const metadata: Metadata = {
  title: "Paytm Nikaas | Export collections",
  description: "A sandbox for export collections, reconciliation and AD bank closure.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><MotionConfig reducedMotion="user">{children}</MotionConfig></body></html>;
}
