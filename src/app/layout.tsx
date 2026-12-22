import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "EventsPro", template: "%s · EventsPro" },
  description: "Plan your function's guest list together.",
  applicationName: "EventsPro",
  appleWebApp: { capable: true, title: "EventsPro", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#065f46",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
