import type { ReactNode } from "react";

type Tone = "add" | "del" | "dim" | "hit";

/** One numbered diff line in prose: number, +/- marker, code. `hit` tapes it. */
export function CodeLine({ n, mark, tone, children }: { n: number; mark: "+" | "-"; tone: Tone; children: ReactNode }) {
  return (
    <div className={`cl ${tone}`}>
      <span className="n">{n}</span>
      <span className="m">{mark}</span>
      <code>{children}</code>
    </div>
  );
}
