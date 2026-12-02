import type { ReactNode } from "react";
import { classNames } from "../cx";
import s from "./factory.module.css";

const cx = classNames(s);

type Run = { ticket: number; title: string; sha: string; review: ReactNode; route: ReactNode };

/** ILLUSTRATIVE rows: they show the ledger's shape, not real runs, and the table says so. */
const RUNS: Run[] = [
  {
    ticket: 442,
    title: "Audit-log API token changes",
    sha: "9c41e2a",
    review: "2 rounds · 1 Medium fixed",
    route: <>human <span className={cx("ar")}>· protected path</span></>,
  },
  {
    ticket: 436,
    title: "Retry flaky FX rate lookups",
    sha: "5b0e7d4",
    review: "1 round · clean",
    route: (
      <>
        fix <span className={cx("ar")}>→</span> human <span className={cx("ar")}>· CI failed once</span>
      </>
    ),
  },
  {
    ticket: 431,
    title: "Expire team invitations after 7 days",
    sha: "e21c9a8",
    review: (
      <>
        2 rounds · stalled <span className={cx("ar")}>→ a person</span>
      </>
    ),
    route: <>human <span className={cx("ar")}>· protected path</span></>,
  },
];

export function RecentRuns() {
  return (
    <section className="s" id="runs" aria-labelledby="runs-h">
      <div className="wrap">
        <div className="sh">
          <h2 id="runs-h" className="h2 rv">
            Recent runs
          </h2>
          <p className="lede rv d1">
            Every run writes a ledger entry: the ticket, the pull request, how many review rounds it took, where
            readiness sent it and who merged it.
          </p>
        </div>
        <div className={cx("runs", "rv")}>
          <div className={cx("runs-h")}>
            <b>Illustrative until the live ledger is wired</b>
            <span>These three rows show the shape, not real runs.</span>
          </div>
          <div className={cx("rr", "hd")} aria-hidden="true">
            <span>Ticket</span>
            <span>Pull request</span>
            <span>Local review</span>
            <span>Route</span>
            <span>Merged by</span>
            <span />
          </div>
          {RUNS.map((r) => (
            <div key={r.ticket} className={cx("rr")}>
              <span>
                <b>#{r.ticket}</b> {r.title}
              </span>
              <span>
                <span className={cx("rr-lbl")}>Pull request</span>
                <code>@ {r.sha}</code>
              </span>
              <span>
                <span className={cx("rr-lbl")}>Local review</span>
                {r.review}
              </span>
              <span>
                <span className={cx("rr-lbl")}>Route</span>
                {r.route}
              </span>
              <span>
                <span className={cx("rr-lbl")}>Merged by</span>a maintainer
              </span>
              <span className={cx("il")}>illustrative</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
