let fading: ReturnType<typeof setTimeout> | undefined;

/**
 * Scrolls to a place in the app, opens it when it is folded, focuses it and outlines it for a moment. Waits briefly
 * for views that are still opening; `onMissing` runs when the place never shows up.
 */
export function pointAt(selectors: readonly string[], onMissing?: () => void) {
  const until = Date.now() + 1500;
  const find = () => {
    for (const s of selectors) {
      const el = [...document.querySelectorAll<HTMLElement>(s)].find((e) => e.getClientRects().length > 0);
      if (el) return el;
    }
    return undefined;
  };
  const look = () => {
    const el = find();
    if (!el) return void (Date.now() < until ? setTimeout(look, 60) : onMissing?.());
    if (el instanceof HTMLDetailsElement) el.open = true;
    const control = el.matches("button, summary") ? el : el.querySelector<HTMLElement>("summary, button:not(:disabled), input, select, textarea, [tabindex]");
    control?.focus({ preventScroll: true });
    clearTimeout(fading);
    for (const e of document.querySelectorAll<HTMLElement>("[data-pointed]")) delete e.dataset.pointed;
    el.dataset.pointed = "";
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: el.offsetHeight > innerHeight / 2 ? "start" : "center", behavior: calm ? "auto" : "smooth" });
    fading = setTimeout(() => delete el.dataset.pointed, 2500);
  };
  requestAnimationFrame(look);
}
