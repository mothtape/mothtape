import Link from "next/link";
import { MothMark } from "./MothMark";
import { NAV_LINKS, REPO_URL } from "./navLinks";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <Link className="brand" href="/" aria-label="Mothtape home">
          <MothMark />
          Mothtape
        </Link>
        <nav aria-label="Footer">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ))}
          <a href={REPO_URL}>GitHub</a>
        </nav>
        <small>Made for the Qodo hackathon, December 2026</small>
      </div>
    </footer>
  );
}
