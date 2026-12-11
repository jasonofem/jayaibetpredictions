import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JAYA AI — Matchday intelligence & slip compiler",
  description:
    "Model-driven football predictions across 10 leagues, with a SportyBet market scanner and an accumulator compiler that builds 30x–200x slips.",
};

export const viewport: Viewport = {
  themeColor: "#050806",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
