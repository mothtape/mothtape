import type { Ticket } from "@/core/puzzle";
import { classNames } from "../cx";
import s from "./play.module.css";

const cx = classNames(s);

/** The ticket the pull request answers: what the change must do, criterion by criterion. */
export function TicketCard({ ticket }: { ticket: Ticket }) {
  return (
    <section className={cx("card")} aria-labelledby="ticket-heading">
      <h2 id="ticket-heading" className={cx("cardK")}>
        <span>Ticket</span>
        <span>#{ticket.number}</span>
      </h2>
      <p className={cx("body")}>{ticket.body}</p>
      <h3 className={cx("sublabel")}>Acceptance criteria</h3>
      <ol className={cx("criteria")}>
        {ticket.acceptance.map((a, i) => (
          <li key={a}>
            <span aria-hidden="true">{i + 1}</span>
            <span>{a}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
