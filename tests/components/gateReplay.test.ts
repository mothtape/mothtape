import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GateReplay } from "@/components/factory/GateReplay";
import { ARTIFACTS, GATES, STEPS, gateCue } from "@/components/factory/replayScript";
import { watchPlayable, type VisibilityEnv } from "@/components/factory/visibility";

function fakeEnv() {
  const listeners = new Set<() => void>();
  let report: (onScreen: boolean) => void = () => {};
  let observing = false;
  const doc = {
    hidden: false,
    addEventListener: (_: "visibilitychange", fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: "visibilitychange", fn: () => void) => void listeners.delete(fn),
  };
  const env: VisibilityEnv = {
    doc,
    observe(_el, onChange) {
      report = onChange;
      observing = true;
      return () => {
        observing = false;
      };
    },
  };
  return {
    env,
    scroll: (onScreen: boolean) => report(onScreen),
    tab: (hidden: boolean) => {
      doc.hidden = hidden;
      for (const fn of listeners) fn();
    },
    live: () => ({ observing, listeners: listeners.size }),
  };
}

describe("watchPlayable", () => {
  const el = {} as Element;

  it("plays only while the replay is on screen and the tab is visible", () => {
    const f = fakeEnv();
    const seen: boolean[] = [];
    watchPlayable(el, (v) => seen.push(v), f.env);
    f.scroll(true);
    f.tab(true);
    f.tab(false);
    f.scroll(false);
    expect(seen).toEqual([true, false, true, false]);
  });

  it("a tab coming back does not restart a replay that is scrolled off screen", () => {
    const f = fakeEnv();
    const seen: boolean[] = [];
    watchPlayable(el, (v) => seen.push(v), f.env);
    f.scroll(true);
    f.scroll(false);
    f.tab(true);
    f.tab(false);
    expect(seen).toEqual([true, false, false, false]);
    f.scroll(true);
    expect(seen.at(-1)).toBe(true);
  });

  it("stops observing and listening when cleaned up", () => {
    const f = fakeEnv();
    const stop = watchPlayable(el, () => {}, f.env);
    expect(f.live()).toEqual({ observing: true, listeners: 1 });
    stop();
    expect(f.live()).toEqual({ observing: false, listeners: 0 });
  });
});

describe("gate replay", () => {
  it("every gate on the rail, the final one included, has an artifact to open", () => {
    expect(ARTIFACTS).toHaveLength(GATES.length);
    for (const a of ARTIFACTS) {
      expect(a.k).not.toBe("");
      expect(a.t).not.toBe("");
      expect(a.body).toBeTruthy();
    }
    expect(ARTIFACTS.at(-1)!.t).toBe("Sealed and published");
  });

  it("the status line is a live region, so screen readers hear the replay move", () => {
    const html = renderToStaticMarkup(createElement(GateReplay));
    const status = /<span class="[^"]*" role="status">(.*?)<\/span>/.exec(html);
    expect(status?.[1]).toContain("Nightly cron at 02:10 UTC");
    expect(html.match(/role="status"/g)).toHaveLength(1);
    // Before the replay reaches a gate, no gate is the current step.
    expect(html).not.toContain("aria-current");
    expect(STEPS[0]!.gate).toBe(-1);
  });

  it("every step on a gate has exactly one current gate, the final one included", () => {
    STEPS.forEach((st, step) => {
      const active = GATES.map((_, k) => gateCue(step, k).active);
      expect(active.filter(Boolean)).toHaveLength(st.gate < 0 ? 0 : 1);
      if (st.gate >= 0) expect(active.indexOf(true)).toBe(st.gate);
    });
  });

  it("once sealed, the final gate reads as done and as the current step; every earlier gate is done", () => {
    const last = STEPS.length - 1;
    const final = GATES.length - 1;
    expect(STEPS[last]!.id).toBe("seal");
    expect(gateCue(last, final)).toEqual({ past: true, active: true });
    for (let k = 0; k < final; k++) expect(gateCue(last, k)).toEqual({ past: true, active: false });
  });
});
