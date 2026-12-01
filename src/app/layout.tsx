import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNav } from "@/components/SiteNav";
import { siteUrl } from "@/core/og";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  weight: ["400", "500"],
  subsets: ["latin"],
});

/** Zodiak (display) and Switzer (body) come from Fontshare, which next/font does not cover. */
const FONTSHARE_CSS = "https://api.fontshare.com/v2/css?f[]=zodiak@400&f[]=switzer@400,500,600&display=swap";

export const metadata: Metadata = {
  // Same origin at build time and per request, so the prerendered og:image tag is the only one.
  metadataBase: siteUrl(process.env),
  title: {
    default: "Mothtape · one PR, one problem, every day",
    template: "%s · Mothtape",
  },
  description:
    "Mothtape is a daily code-review game: one pull request a day hides exactly one problem. Find the line in three tries, then compare your reading path with Qodo's.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={geistMono.variable}>
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://cdn.fontshare.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={FONTSHARE_CSS} />
      </head>
      <body>
        <SiteNav />
        <div className="site-main">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
