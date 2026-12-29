/** Ready-made parametric parts: sliders only, no AI needed. */
import box from "@partailor/scad-lib/templates/sliding-lid-box.scad?raw";
import cableClip from "@partailor/scad-lib/templates/cable-clip.scad?raw";
import deviceHolder from "@partailor/scad-lib/templates/device-holder.scad?raw";
import pipeClamp from "@partailor/scad-lib/templates/pipe-clamp.scad?raw";
import rodHolder from "@partailor/scad-lib/templates/rod-holder.scad?raw";
import legCap from "@partailor/scad-lib/templates/leg-cap.scad?raw";
import shelfBracket from "@partailor/scad-lib/templates/shelf-bracket.scad?raw";
import spacer from "@partailor/scad-lib/templates/spacer.scad?raw";
import toolHolder from "@partailor/scad-lib/templates/tool-holder.scad?raw";
import wallHook from "@partailor/scad-lib/templates/wall-hook.scad?raw";
import cableGrommet from "@partailor/scad-lib/templates/cable-grommet.scad?raw";
import hinge from "@partailor/scad-lib/templates/hinge.scad?raw";
import drawerDivider from "@partailor/scad-lib/templates/drawer-divider.scad?raw";
import pipeConnector from "@partailor/scad-lib/templates/pipe-connector.scad?raw";
import screwJar from "@partailor/scad-lib/templates/screw-jar.scad?raw";
import pressLidBox from "@partailor/scad-lib/templates/press-lid-box.scad?raw";
import snapLidBox from "@partailor/scad-lib/templates/snap-lid-box.scad?raw";
import cableChannel from "@partailor/scad-lib/templates/cable-channel.scad?raw";
import batteryHolder from "@partailor/scad-lib/templates/battery-holder.scad?raw";
import hoseAdapter from "@partailor/scad-lib/templates/hose-adapter.scad?raw";
import handle from "@partailor/scad-lib/templates/handle.scad?raw";
import bearingMount from "@partailor/scad-lib/templates/bearing-mount.scad?raw";
import magnetHolder from "@partailor/scad-lib/templates/magnet-holder.scad?raw";
import rotaryKnob from "@partailor/scad-lib/templates/rotary-knob.scad?raw";
import shelfPin from "@partailor/scad-lib/templates/shelf-pin.scad?raw";
import keyTag from "@partailor/scad-lib/templates/key-tag.scad?raw";

export interface Template {
  id: string;
  icon: string;
  code: string;
  /** Preview image (rendered by scripts/template-thumbs.cjs), if there is one. */
  thumb?: string;
  /** Preview image for the dark theme. */
  thumbDark?: string;
}

const THUMBS = import.meta.glob<string>("./assets/templates/*.jpg", { eager: true, query: "?url", import: "default" });
const thumb = (id: string) => THUMBS[`./assets/templates/${id}.jpg`];
const thumbDark = (id: string) => THUMBS[`./assets/templates/${id}.dark.jpg`];

const LIST: Omit<Template, "thumb" | "thumbDark">[] = [
  { id: "pipeClamp", icon: "◠", code: pipeClamp },
  { id: "rodHolder", icon: "⊂", code: rodHolder },
  { id: "cableClip", icon: "∪∪", code: cableClip },
  { id: "deviceHolder", icon: "▭", code: deviceHolder },
  { id: "wallHook", icon: "ʖ", code: wallHook },
  { id: "shelfBracket", icon: "◺", code: shelfBracket },
  { id: "toolHolder", icon: "⋯", code: toolHolder },
  { id: "legCap", icon: "⊔", code: legCap },
  { id: "spacer", icon: "◎", code: spacer },
  { id: "pipeConnector", icon: "┳", code: pipeConnector },
  { id: "hinge", icon: "⊟", code: hinge },
  { id: "cableGrommet", icon: "◉", code: cableGrommet },
  { id: "drawerDivider", icon: "╪", code: drawerDivider },
  { id: "box", icon: "▣", code: box },
  { id: "pressLidBox", icon: "▢", code: pressLidBox },
  { id: "snapLidBox", icon: "⊡", code: snapLidBox },
  { id: "screwJar", icon: "◍", code: screwJar },
  { id: "batteryHolder", icon: "▯▯", code: batteryHolder },
  { id: "cableChannel", icon: "⊓", code: cableChannel },
  { id: "hoseAdapter", icon: "⧗", code: hoseAdapter },
  { id: "handle", icon: "╤", code: handle },
  { id: "bearingMount", icon: "◎", code: bearingMount },
  { id: "magnetHolder", icon: "⊙", code: magnetHolder },
  { id: "rotaryKnob", icon: "◉", code: rotaryKnob },
  { id: "shelfPin", icon: "⌐", code: shelfPin },
  { id: "keyTag", icon: "⚷", code: keyTag },
];

export const TEMPLATES: Template[] = LIST.map((t) => {
  const url = thumb(t.id);
  const dark = thumbDark(t.id);
  return { ...t, ...(url ? { thumb: url } : {}), ...(dark ? { thumbDark: dark } : {}) };
});
