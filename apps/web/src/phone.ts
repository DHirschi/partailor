/** Phones, also in landscape: there the panes cover the model. As in styles.css. */
const QUERY = "(max-width: 800px), (max-width: 1000px) and (max-height: 500px) and (orientation: landscape)";

export const isPhone = () => window.matchMedia(QUERY).matches;

/** Calls back with the current answer now and whenever it changes, such as after turning the phone. */
export function onPhoneChange(tell: (phone: boolean) => void): () => void {
  const media = window.matchMedia(QUERY);
  const changed = () => tell(media.matches);
  changed();
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
}
