import { CodeLine } from "../CodeLine";
import { classNames } from "../cx";
import { EXAMPLE_STAT } from "./exampleTrail";
import s from "./landing.module.css";

const cx = classNames(s);

export function HowADayWorks() {
  return (
    <section className="s" id="how" aria-labelledby="how-h">
      <div className="wrap">
        <div className="sh">
          <h2 id="how-h" className="h2 rv">
            How a day works
          </h2>
          <p className="lede rv d1">
            Every pull request comes with a ticket and the team&apos;s house rules. The problem breaks one of them, or
            it&apos;s a plain bug.
          </p>
        </div>
        <div className={cx("steps")}>
          <div className={cx("step", "rv")}>
            <span className={cx("k")}>1</span>
            <h3>Read the ticket</h3>
            <p>The ticket says what the change must do. Most problems hide in the gap between that and the code.</p>
            <div className={cx("frag", "tk")}>
              <div>
                <b>#431</b> Expire team invitations after 7 days
              </div>
              <div className={cx("ac")}>
                <span>1</span>
                <span>A new invitation expires 7 days after it is sent, and the invite email says when.</span>
              </div>
              <div className={cx("ac", "on")}>
                <span>3</span>
                <span>
                  Accepting an expired invitation fails with 410 invite_expired, including invitations sent before this
                  release.
                </span>
              </div>
            </div>
          </div>
          <div className={cx("step", "rv", "d1")}>
            <span className={cx("k")}>2</span>
            <h3>Find the line</h3>
            <p>Pick the line and name the kind of problem. You get three tries.</p>
            <div className={cx("frag")}>
              <CodeLine n={56} mark="+" tone="add">
                {"  const now = deps.clock.now();"}
              </CodeLine>
              <CodeLine n={57} mark="+" tone="hit">
                {"  if (invite.expiresAt !== undefined && now >= invite.expiresAt) {"}
              </CodeLine>
              <CodeLine n={58} mark="+" tone="add">
                {'    return httpError(410, "invite_expired");'}
              </CodeLine>
              <div className={cx("pills")}>
                <span className={cx("pill")}>Bug</span>
                <span className={cx("pill")}>Rule</span>
                <span className={cx("pill", "on")}>Requirement</span>
                <span className={cx("rings")} role="img" aria-label="solved on the second try">
                  <i className={cx("x")} />
                  <i className={cx("f")} />
                  <i />
                </span>
              </div>
            </div>
          </div>
          <div className={cx("step", "rv", "d2")}>
            <span className={cx("k")}>3</span>
            <h3>See Qodo&apos;s call</h3>
            <p>Qodo&apos;s AI reviewer read the same diff. Its finding sits next to yours.</p>
            <div className={cx("frag")}>
              <div className={cx("vs")}>
                <div>
                  <h4>
                    <i />
                    You
                  </h4>
                  <p>line 57, requirement gap</p>
                  <p>
                    {EXAMPLE_STAT.tries} tries, {EXAMPLE_STAT.seconds}s
                  </p>
                </div>
                <div className={cx("qq")}>
                  <h4>
                    <i />
                    Qodo
                  </h4>
                  <p>line 57, requirement gap</p>
                  <p>1 pass</p>
                </div>
              </div>
              <div className={cx("verdict")}>
                <b>Both found it</b>
                <span className={cx("ex")}>example</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
