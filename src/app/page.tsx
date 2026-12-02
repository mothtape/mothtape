import Link from "next/link";
import { Suspense } from "react";
import { classNames } from "@/components/cx";
import { FactoryFlow } from "@/components/landing/FactoryFlow";
import { HeroBoardFallback, HeroBoardLoader } from "@/components/landing/HeroBoardLoader";
import { HowADayWorks } from "@/components/landing/HowADayWorks";
import s from "@/components/landing/landing.module.css";
import { PuzzleProof } from "@/components/landing/PuzzleProof";
import { ThreeKinds } from "@/components/landing/ThreeKinds";
import { TrailShare } from "@/components/landing/TrailShare";
import { RevealOnScroll } from "@/components/RevealOnScroll";

const cx = classNames(s);

export default function Home() {
  return (
    <main>
      <section className={cx("hero")} aria-labelledby="hero-h">
        <div className={cx("wrap", "hc")}>
          <h1 id="hero-h" className="h1">
            <span>See how you</span> <span>read a diff.</span>
          </h1>
          <p className={cx("sub")}>
            One pull request a day hides exactly one bug, rule break or missed requirement. Find the line in three
            tries, then compare your reading path with Qodo&apos;s.
          </p>
          <div className={cx("ctas")}>
            <Link className="btn" href="/play">
              Review today&apos;s PR <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link className="link" href="/play">
              Replay a past PR
            </Link>
          </div>
          <p className={cx("proof")}>
            <span>A new PR every day</span>
            <span>proven by a failing test</span>
            <span>
              <i className={cx("qdash")} aria-hidden="true" />
              reviewed by Qodo
            </span>
          </p>
          <Suspense fallback={<HeroBoardFallback />}>
            <HeroBoardLoader />
          </Suspense>
        </div>
      </section>
      <HowADayWorks />
      <ThreeKinds />
      <PuzzleProof />
      <TrailShare />
      <FactoryFlow />
      <RevealOnScroll />
    </main>
  );
}
