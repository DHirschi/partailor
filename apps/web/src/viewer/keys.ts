/** Turning the 3D view with the keyboard: arrows turn, + and − zoom. The camera moves around the upright (z) axis. */
type Vec = [number, number, number];

const STEP = Math.PI / 12;
/** Just short of straight up or down, where left and right would lose their meaning. */
const TOP = (89 * Math.PI) / 180;
const ZOOM = 0.85;

/** Where the camera goes, from its place relative to what it looks at; undefined for keys without a meaning here. */
export function turnView(from: Vec, key: string): Vec | undefined {
  let [r, around, up] = [Math.hypot(...from), Math.atan2(from[1], from[0]), Math.atan2(from[2], Math.hypot(from[0], from[1]))];
  if (key === "ArrowLeft") around += STEP;
  else if (key === "ArrowRight") around -= STEP;
  else if (key === "ArrowUp") up = Math.min(TOP, up + STEP);
  else if (key === "ArrowDown") up = Math.max(-TOP, up - STEP);
  else if (key === "+" || key === "=") r *= ZOOM;
  else if (key === "-") r /= ZOOM;
  else return undefined;
  return [r * Math.cos(up) * Math.cos(around), r * Math.cos(up) * Math.sin(around), r * Math.sin(up)];
}
