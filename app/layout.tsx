import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "runrobot",
  description: "Launch shared simulator sessions and compare php-parkour against SONIC on the same course.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
