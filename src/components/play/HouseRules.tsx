import type { Rule } from "@/core/puzzle";
import { classNames } from "../cx";
import s from "./play.module.css";

const cx = classNames(s);

/** The team's house rules; a rule violation breaks one of these. */
export function HouseRules({ rules }: { rules: Rule[] }) {
  return (
    <section className={cx("card")} aria-labelledby="rules-heading">
      <h2 id="rules-heading" className={cx("cardK")}>
        House rules
      </h2>
      <ul className={cx("rules")}>
        {rules.map((r) => (
          <li key={r.id}>
            <code>{r.id}</code>
            <span>{r.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
