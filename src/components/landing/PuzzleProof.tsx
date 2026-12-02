import { CodeLine } from "../CodeLine";
import { classNames } from "../cx";
import s from "./landing.module.css";

const cx = classNames(s);

export function PuzzleProof() {
  return (
    <section className="s" id="proof" aria-labelledby="proof-h">
      <div className={cx("wrap", "proofs")}>
        <div>
          <h2 id="proof-h" className="h2 rv">
            Every puzzle proves its problem
          </h2>
          <p className="lede rv d1">
            Each puzzle ships a check that runs the same scenario twice: on the pull request, where the defect has to
            reproduce, and on the one-line fix, where it has to go away.
          </p>
          <p className="lede rv d1">No opinion calls. If the test can&apos;t show it, it isn&apos;t the answer.</p>
          <p className={cx("qline", "rv", "d2")}>
            <i aria-hidden="true" />
            And Qodo reviewed it before you did.
          </p>
        </div>
        <div className={cx("run", "rv", "d1")}>
          <div className={cx("rh")}>
            <code>check.test.ts</code>
            <span>in every puzzle</span>
          </div>
          <div className={cx("tests")}>
            <div className={cx("test")}>
              <span aria-hidden="true">&#10003;</span>
              <span>defect reproduces on after/</span>
              <em>the pull request</em>
            </div>
            <div className={cx("test")}>
              <span aria-hidden="true">&#10003;</span>
              <span>fix resolves it on fixed/</span>
              <em>the one-line fix</em>
            </div>
          </div>
          <div className={cx("fx")}>
            <p className={cx("lbl")}>The fix, practice PR #436</p>
            <CodeLine n={57} mark="-" tone="del">
              {"  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;"}
            </CodeLine>
            <CodeLine n={57} mark="+" tone="add">
              {"  return Number.isFinite(seconds) && seconds > 0 ? seconds"}
              <mark> * 1000</mark>
              {" : 0;"}
            </CodeLine>
          </div>
        </div>
      </div>
    </section>
  );
}
