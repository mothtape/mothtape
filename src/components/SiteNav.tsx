"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MothMark } from "./MothMark";
import { NAV_LINKS } from "./navLinks";

export function SiteNav() {
  const pathname = usePathname();
  return (
    <header className="nav">
      <div className="wrap">
        <Link className="brand" href="/" aria-label="Mothtape home">
          <MothMark />
          Mothtape
        </Link>
        <nav className="links" aria-label="Primary">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
