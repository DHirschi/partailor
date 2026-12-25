/**
 * Ref for the heading (tabIndex -1) of a view that replaced the one with the pressed button: the keyboard and
 * screen readers go on there. Does nothing while something else has the focus.
 */
export const focusHeading = (el: HTMLElement | null) => {
  // On loading the page nobody pressed anything yet.
  if (navigator.userActivation?.hasBeenActive === false) return;
  if (document.activeElement === document.body) el?.focus({ preventScroll: true });
};
