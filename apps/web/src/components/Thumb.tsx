import { useEffect, useState } from "react";
import { library } from "../library/api";

/** The preview picture of a saved version. */
export function Thumb({ id, n, has, small }: { id: string; n: number; has: boolean; small?: boolean }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    if (!has) return;
    const s = library.thumbnailSrc(id, n);
    if (typeof s === "string") return setSrc(s);
    let live = true;
    s.then((url) => live && setSrc(url), () => {});
    return () => {
      live = false;
    };
  }, [id, n, has]);
  return has && src ? (
    <img className={small ? "thumb thumb-small" : "thumb"} src={src} alt="" loading="lazy" />
  ) : (
    <span className={small ? "thumb thumb-small thumb-none" : "thumb thumb-none"} />
  );
}
