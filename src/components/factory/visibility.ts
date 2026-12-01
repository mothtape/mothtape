export type VisibilityEnv = {
  doc: {
    readonly hidden: boolean;
    addEventListener(type: "visibilitychange", listener: () => void): void;
    removeEventListener(type: "visibilitychange", listener: () => void): void;
  };
  /** Reports whether `el` is on screen, now and on every change; returns a stop function. */
  observe(el: Element, onChange: (onScreen: boolean) => void): () => void;
};

function browserEnv(): VisibilityEnv {
  return {
    doc: document,
    observe(el, onChange) {
      const io = new IntersectionObserver(([e]) => onChange(Boolean(e?.isIntersecting)), { threshold: 0.2 });
      io.observe(el);
      return () => io.disconnect();
    },
  };
}

/**
 * Calls `onChange(true)` only while `el` is on screen and the tab is visible. The two are tracked
 * separately, so a tab coming back into view does not count an off-screen element as visible.
 */
export function watchPlayable(el: Element, onChange: (playable: boolean) => void, env: VisibilityEnv = browserEnv()) {
  let onScreen = false;
  const emit = () => onChange(onScreen && !env.doc.hidden);
  const stop = env.observe(el, (v) => {
    onScreen = v;
    emit();
  });
  env.doc.addEventListener("visibilitychange", emit);
  return () => {
    stop();
    env.doc.removeEventListener("visibilitychange", emit);
  };
}
