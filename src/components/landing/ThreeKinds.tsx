import { CodeLine } from "../CodeLine";
import { classNames } from "../cx";
import s from "./landing.module.css";

const cx = classNames(s);

/** One of each kind, from the practice puzzles 005, 006 and 004. */
export function ThreeKinds() {
  return (
    <section className="s" id="kinds" aria-labelledby="kinds-h">
      <div className="wrap">
        <div className="sh">
          <h2 id="kinds-h" className="h2 rv">
            Three kinds of problem
          </h2>
          <p className="lede rv d1">
            They are the three finding types Qodo&apos;s reviewer reports, so your answer and Qodo&apos;s compare one to
            one. One of each from the practice puzzles:
          </p>
        </div>
        <div className={cx("kinds")}>
          <div className={cx("kind", "rv")}>
            <div>
              <h3>Bug</h3>
              <p className={cx("pr")}>
                Practice PR #436
                <br />
                Retry flaky FX rate lookups
              </p>
            </div>
            <div className={cx("code")}>
              <CodeLine n={56} mark="+" tone="dim">
                {"  const seconds = Number(header);"}
              </CodeLine>
              <CodeLine n={57} mark="+" tone="hit">
                {"  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;"}
              </CodeLine>
              <CodeLine n={58} mark="+" tone="dim">
                {"}"}
              </CodeLine>
            </div>
            <div className={cx("whyc")}>
              <p className={cx("why")}>
                Retry-After comes in seconds and goes back unconverted, so &quot;Retry-After: 2&quot; becomes a
                2&nbsp;ms wait and the client hammers a provider that asked it to back off.
              </p>
              <p className={cx("rule")}>Tests that only check a retry happened still pass.</p>
            </div>
          </div>
          <div className={cx("kind", "rv")}>
            <div>
              <h3>Rule violation</h3>
              <p className={cx("pr")}>
                Practice PR #442
                <br />
                Audit-log API token changes
              </p>
            </div>
            <div className={cx("code")}>
              <CodeLine n={26} mark="+" tone="dim">
                {'    action: "token.rotated",'}
              </CodeLine>
              <CodeLine n={27} mark="+" tone="hit">
                {"    token,"}
              </CodeLine>
              <CodeLine n={28} mark="+" tone="dim">
                {"    replaces: redact(oldToken),"}
              </CodeLine>
            </div>
            <div className={cx("whyc")}>
              <p className={cx("why")}>
                The rotation entry writes the brand-new, live token into the audit log in full. Only{" "}
                <span className="mono">replaces</span> went through redact().
              </p>
              <p className={cx("rule")}>
                <b>Breaks R1:</b> Never put a secret or token in a log line or audit entry.
              </p>
            </div>
          </div>
          <div className={cx("kind", "rv")}>
            <div>
              <h3>Requirement gap</h3>
              <p className={cx("pr")}>
                Practice PR #431
                <br />
                Expire team invitations after 7 days
              </p>
            </div>
            <div className={cx("code")}>
              <CodeLine n={56} mark="+" tone="dim">
                {"  const now = deps.clock.now();"}
              </CodeLine>
              <CodeLine n={57} mark="+" tone="hit">
                {"  if (invite.expiresAt !== undefined && now >= invite.expiresAt) {"}
              </CodeLine>
              <CodeLine n={58} mark="+" tone="dim">
                {'    return httpError(410, "invite_expired");'}
              </CodeLine>
            </div>
            <div className={cx("whyc")}>
              <p className={cx("why")}>
                The check skips invitations with no expiresAt, and those are exactly the old links the ticket is about:
                they never expire.
              </p>
              <p className={cx("rule")}>
                <b>Misses AC 3:</b> &ldquo;…including invitations sent before this release.&rdquo;
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
