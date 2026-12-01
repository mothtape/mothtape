import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { siteUrl } from "@/core/og";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Same origin at build time and per request, so the prerendered og:image tag is the only one.
  metadataBase: siteUrl(process.env),
  title: "Mothtape · one PR, one problem, every day",
  description: "A daily code-review game. Every day one pull request hides one problem: a bug, a rule violation or a requirement gap. Find the line, then see what Qodo found on the same diff.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
