import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Service usage | Northstar Operations",
  description: "A 30-day view of service traffic, reliability, and spend.",
  icons: { icon: "/northstar.svg" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
