import Link from "next/link";
import { classNames } from "../cx";
import s from "./landing.module.css";

const cx = classNames(s);

const STAGES = [
  { name: "Ticket", text: "A real-shaped ticket with acceptance criteria and house rules." },
  { name: "Coding agent", text: "Writes the change and plants exactly one problem." },
  { name: "Qodo local review", text: "A gate: rounds of review until only the planted finding is left.", tone: "qo" },
  { name: "CI", text: "The check runs: defect on after/, fix on fixed/." },
  {
    name: "Qodo PR review",
    text: "Qodo reviews the pull request itself. That's the call you're compared with.",
    tone: "qo",
  },
  { name: "A person merges", text: "Nothing publishes without a human approval.", tone: "hm" },
] as const;

export function FactoryFlow() {
  return (
    <section className="s" id="factory" aria-labelledby="factory-h">
      <div className="wrap">
        <div className="sh">
          <h2 id="factory-h" className="h2 rv">
            Built by a software factory
          </h2>
          <p className="lede rv d1">
            A coding agent writes each day&apos;s pull request from a ticket and plants one problem. Qodo checks it
            twice, CI proves it, and a person has the last word.
          </p>
        </div>
        <ol className={cx("flow", "rv")}>
          {STAGES.map((st, i) => (
            <li key={st.name} className={cx("tone" in st && st.tone)}>
              <span className={cx("k")}>{i + 1}</span>
              <b>{st.name}</b>
              <p>{st.text}</p>
            </li>
          ))}
        </ol>
        <div className={cx("fend", "rv")}>
          <p>
            Answer keys always need a person. <span>No key is merged by an agent.</span>
          </p>
          <Link className="btn" href="/factory">
            Watch the factory <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
