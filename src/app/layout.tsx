import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Finora — Pengelola Keuangan Pribadi",
  description: "Kelola keuangan pribadi dengan lebih tenang.",
  applicationName: "Finora",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Finora",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#090d12",
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
