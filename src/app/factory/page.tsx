import type { Metadata } from "next";
import Link from "next/link";
import { classNames } from "@/components/cx";
import s from "@/components/factory/factory.module.css";
import { GateList } from "@/components/factory/GateList";
import { GateReplay } from "@/components/factory/GateReplay";
import { RecentRuns } from "@/components/factory/RecentRuns";
import { RevealOnScroll } from "@/components/RevealOnScroll";

const cx = classNames(s);

export const metadata: Metadata = {
  title: "Factory",
  description:
    "How every Mothtape puzzle is made: a coding agent writes it, Qodo reviews it twice, CI proves the problem, and a person merges the answer key.",
};

export default function FactoryPage() {
  return (
    <main>
      <section className={cx("hero")} aria-labelledby="factory-hero-h">
        <div className={cx("wrap", "hc")}>
          <div>
            <h1 id="factory-hero-h" className="h1">
              Every puzzle passed Qodo first.
            </h1>
            <p className={cx("sub")}>
              A coding agent builds each day&apos;s pull request from a ticket and plants one problem. Qodo reviews it
              twice, CI proves the problem is real, and only a person can merge the answer key.
            </p>
            <div className={cx("ctas")}>
              <Link className="btn" href="/play">
                Review today&apos;s PR <span aria-hidden="true">&rarr;</span>
              </Link>
              <a className="link" href="#gates">
                Read the gate rules
              </a>
            </div>
            <p className={cx("proof")}>
              <span>High and Medium get fixed</span>
              <span>3 rounds at most</span>
              <span>answer keys need a person</span>
            </p>
          </div>
          <GateReplay />
        </div>
      </section>
      <GateList />
      <RecentRuns />
      <RevealOnScroll />
    </main>
  );
}
