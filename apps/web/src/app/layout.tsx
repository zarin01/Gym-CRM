import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Gym CRM", template: "%s · Gym CRM" },
  description: "Members, classes, billing and ranks for martial arts gyms.",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#b91c1c" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render per request, so every page gets a fresh CSP nonce (see proxy.ts).
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
