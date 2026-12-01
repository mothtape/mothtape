import type { Metadata } from "next";
import Link from "next/link";
import { classNames } from "@/components/cx";
import s from "@/components/play/play.module.css";

const cx = classNames(s);

export const metadata: Metadata = {
  title: "Archive",
  description: "Past Mothtape pull requests, to replay. The archive is coming.",
};

export default function ArchivePage() {
  return (
    <main className={cx("wrap", "page")}>
      <p className={cx("kicker")}>Archive</p>
      <h1 className={cx("title")}>The archive is coming.</h1>
      <p className={cx("intro")}>
        Every past pull request will be here to replay, with its ticket, its house rules and the answer once you have
        played it. Until then, today&apos;s PR is open.
      </p>
      <p className={cx("status", "links")}>
        <Link className="btn" href="/play">
          Review today&apos;s PR <span aria-hidden="true">&rarr;</span>
        </Link>
        <Link className="link" href="/">
          Back to the start
        </Link>
      </p>
    </main>
  );
}
