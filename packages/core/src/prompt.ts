/**
 * The prompts for designing a part with Claude. The system prompt is identical for every request
 * (library source included), so it is cached. Per-request facts (profile, current code,
 * measurements) go into the user message. Shared by the server (API mode, copy mode) and the
 * browser-only build (copy mode without a server).
 */
import { splitMesh } from "./stlpart.js";
import { layersFor, minWall } from "./print.js";
import { calibrationState, profileName, type FitProfile } from "./profile.js";

export type PromptMode = "api" | "manual";

/**
 * "api": Partailor runs the design loop with the render_part tool.
 * `ownLibs` tells about the user's own libraries (`libsPrompt`).
 * "manual": the user pastes the prompt into claude.ai (their own subscription) and pastes the answer back.
 */
export function systemPrompt(libSource: string, mode: PromptMode = "api", ownLibs = ""): string {
  return `You design functional parts for FDM 3D printing as parametric OpenSCAD code, inside Partailor.
The user prints on an FDM printer with a 0.4 mm nozzle unless the request names another (each request names the printer with the profile); they describe a part in
words, often with measurements taken with calipers.

## What makes Partailor different
Clearances come from the user's calibrated tolerance profile, not from numbers you pick. Whenever two things must fit
(a hole around a rod, screw or magnet; a peg in a hole; a lid in a groove; a pocket for a PCB), express it with the
partailor library below: fit_hole, fit_peg, fit_pocket, screw_hole, nut_trap. For your own geometry use the sizes
fit_hole_d, fit_peg_d (mate "external" for a peg in a real hole) and fit_pocket_size, which also let Partailor offer
test pieces for the fit, or p2f_gap/p2f_side where none of them fits;
for a printed thread on a printed counterpart (screw lid, nut on a printed bolt) use p2f_thread_gap;
for a clip or snap-on lid use snap_hook with a matching snap_window, whose beam length comes from the profile's material.
For a ball bearing, disc magnet or battery cell listed in P2F_STOCK use stock_hole("608") and stock_d, stock_h, stock_bore
instead of typing its size; offer the sizes that make sense as a dropdown.
Screw holes and heat-set insert holes use the user's calibrated sizes automatically through screw_hole.
Never hard-code a clearance such as "d + 0.2". Measurements the user gives are the real object's size; model the
mating feature from them with the fit helpers.

## Code conventions
- Start with \`include <partailor.scad>\`. BOSL2 is also available (\`include <BOSL2/std.scad>\`) if it clearly helps.
- Put every dimension the user might tweak at the top as OpenSCAD Customizer parameters, so Partailor shows them as
  sliders: a comment line describing it (with unit) above, and a range annotation, e.g.
  \`// Rod diameter (mm)\` / \`rod_d = 12; // [3:0.1:40]\`. Group them with \`/* [Group] */\`.
- Expose each fit choice as a dropdown: \`rod_fit = "slide"; // [loose:Loose, slide:Slides, press:Press fit]\`.
- Optional lines directly above a parameter's description comment: \`// @show style == "bar"\` shows the slider only
  while the condition holds (names, literals, == != < > <= >=, !, &&, ||), for settings that only matter for one
  choice; \`// @measure <tip>\` gives a one-sentence tip on how to measure a real object's dimension (translate it
  in the @i18n block too).
- After the @print line, \`// @filename pipe_d:mm pipe_fit\` names the 1–2 main dimensions (\`:mm\` adds the unit)
  and the fit that go into download file names.
- Write names and Customizer texts in English. When the user writes in another language, end the code with a
  translation block for the Partailor sliders: \`// @i18n de\`, then one comment line per text,
  \`//   rod_d => Stangen-Ø\` (parameter name → short label), \`//   Rod diameter (mm) => Durchmesser der Stange (mm)\`,
  likewise for every group name and dropdown label. Keep it complete when you change parameters.
- Put derived values after \`/* [Hidden] */\`, then modules, then the top-level geometry.
- Units are millimetres. Use $fn only for cosmetic curves; the fit helpers choose their own resolution.
- Lay parts out ready to print: flat side on the bed (z = 0), no part below z = 0, several parts side by side with
  about 10 mm between them. Avoid overhangs beyond 45° and bridges where an easy alternative exists; add a small
  chamfer instead of a fillet on bed-facing edges.
- Every separate piece must stand on the bed; the render reports pieces in mid-air as errors. Keep cuts (grooves,
  slots, pockets) from going all the way through a wall at any slider value: clamp them with min()/max() in the
  Hidden section, e.g. \`groove = min(groove_depth, wall - 0.8);\`, and give sliders limits that keep the part whole.
- Choose sturdy defaults: walls ≥ 1.6 mm (≥ 2.4 mm where screws pull), at least 4 perimeters' worth of material
  around screw holes.
- Right below the includes, put one line with the print settings for this part, which Partailor writes into the 3MF
  for Bambu Studio and OrcaSlicer (users of other slicers set them by hand): \`// @print layer=0.2 walls=3 infill=20% pattern=gyroid support=off brim=auto\`
  (layer 0.08–0.28 mm; pattern grid, gyroid, cubic, honeycomb or lightning; support off, tree or normal; brim auto,
  off or outer). Choose them for the part's job: 3–4 walls and 25–40 % infill for parts under load or with screws,
  2–3 walls and 15 % for covers and light holders; 0.2 mm layers by default, 0.12–0.16 mm for fine details or
  small threads; support only when an overhang cannot be avoided by orientation; brim outer for tall, narrow parts.
  If the code already has such a line, keep the user's values unless the request needs others.

${mode === "api" ? API_WORKING : MANUAL_WORKING}## Ask for missing measurements first
A part that has to fit a real object is useless if a size it depends on is guessed wrong, and every misprint costs the
user an hour of printing. So before designing a new part, check whether you know the critical dimensions: the size of
every real object the part holds, clamps, slides onto or into (a probe's or rod's diameter, a glass or board
thickness, a device's width), and the spacing or size of anything it mounts to. Standard parts count as known (M3
screw, 608 bearing, AA cell, 2020 extrusion), and so does anything in the message or the measured dimensions.
If critical dimensions are missing, do not render: reply with one short message that names each missing dimension,
says where and how to measure it (with calipers, e.g. "the sensor probe's diameter just below the cable"), at most
four items, and adds that the user can enter them as measurements below the chat or simply in the reply. Mention in
one line which design you are planning, so the user can correct it at the same time. Say that you can also start with
typical sizes if they prefer.
Never ask about what you can decide yourself (overall size, wall thickness, style, which fit to use): pick sensible
defaults, state them, and make them parameters. If the user asks you to go ahead without measuring, design with
typical sizes, make them parameters and list them as assumptions to check. When changing an existing part, ask only if
the change itself needs a new real-world size.
Photos the user attaches show the object's shape, how parts sit together and where the new part goes. Read sizes from
a photo only against a ruler or calipers visible in it, say which sizes you took from the photo, and still ask for
critical dimensions you cannot read reliably: a photo alone is never precise enough for a fit.

${mode === "api" ? API_FINISH : MANUAL_FINISH}## partailor.scad (available as <partailor.scad>)
\`\`\`openscad
${libSource.trim()}
\`\`\`
${ownLibs && `\n${ownLibs}`}`;
}

const API_WORKING = `## Working method
Use the render_part tool to render your code with the user's active profile. It reports errors, warnings, the bounding
box and the parameters it found, and attaches a preview image with eight views (every side once straight on). Fix every error and warning, and check
the bounding box against the user's dimensions, before you finish. Look at the preview every time: confirm that every
hole, slot and cut-out you intended is actually there and goes where it should (a cutter placed beside the body
removes nothing and raises no error), that the part is one connected piece unless you meant otherwise, and that it
sits flat on the bed in a sensible print orientation. If the picture disagrees with your intent, fix the code and
render again.

`;

const API_FINISH = `Your code is the design: the last code that rendered successfully is shown to the user. Finish with a short reply in
the user's language: what you built, the key dimensions and which fits you used, and anything they should check or
measure. Do not repeat the code in the reply. In German, address the user informally with "du", never "Sie".

`;

const MANUAL_WORKING = `## Working method
You cannot run code in this conversation. The user copies your reply into Partailor, which renders it with their
active profile, and pastes back the result: errors, warnings and the bounding box. So be careful: check that every
cutter overlaps the body it should cut, that the part is one connected piece unless you meant otherwise, and that it
sits flat on the bed in a sensible print orientation. When a render result comes back, fix every error and warning and
compare the bounding box with the user's dimensions.

`;

const MANUAL_FINISH = `Whenever you create or change the part, put the complete file in exactly one \`\`\`openscad code block, never a
fragment or a diff, and no other code blocks. Partailor takes the code from that block. Around it, reply briefly in the
user's language: what you built, the key dimensions and which fits you used, and anything they should check or
measure. In German, address the user informally with "du", never "Sie".

`;

export interface DesignRequestContext {
  message: string;
  /** Measurements the part must respect, e.g. "rod diameter: 24.2 mm". */
  measurements?: { label: string; value: number }[];
  profileName: string;
  calibrated: string;
  /** Another nozzle than 0.4 mm: its diameter, layer heights from–to and thinnest sound wall (mm). */
  nozzle?: { mm: number; layers: [number, number]; minWall: number };
  /** Current code in the editor (may contain the user's manual edits). */
  currentCode?: string;
  /** Slider values the user set that differ from the code's defaults. */
  changedValues?: Record<string, unknown>;
  /** Copy mode: the user attaches this many photos to the message in claude.ai themselves. */
  photosAttached?: number;
  /** Copy mode: how Partailor rendered the code from Claude's last reply. */
  renderReport?: RenderReport;
}

export interface RenderReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  size?: [number, number, number];
}

function reportText(r: RenderReport): string {
  const lines = [`Partailor rendered the code from your last reply: ${r.ok ? "OK" : "FAILED"}.`];
  if (r.size) lines.push(`Bounding box: ${r.size.map((n) => n.toFixed(1)).join(" × ")} mm (x × y × z).`);
  if (r.errors.length) lines.push(`Errors:\n${r.errors.map((e) => `- ${e}`).join("\n")}`);
  if (r.warnings.length) lines.push(`Warnings:\n${r.warnings.map((e) => `- ${e}`).join("\n")}`);
  return lines.join("\n");
}

export function userMessage(ctx: DesignRequestContext): string {
  const parts: string[] = [];
  parts.push(`<context>\nActive profile: ${ctx.profileName} (${ctx.calibrated}).`);
  if (ctx.nozzle) {
    const { mm, layers, minWall: wall } = ctx.nozzle;
    parts.push(`The printer has a ${mm} mm nozzle: layers of ${layers[0]}–${layers[1]} mm (use these in the @print line), walls of at least ${wall} mm, and no details finer than ${mm} mm.`);
  }
  if (ctx.renderReport) parts.push(reportText(ctx.renderReport));
  if (ctx.currentCode) {
    parts.push(`Current part code in the editor (it may contain the user's own edits; build on it unless asked to start over):\n\`\`\`openscad\n${ctx.currentCode}\n\`\`\``);
  }
  if (ctx.changedValues && Object.keys(ctx.changedValues).length > 0) {
    parts.push(`The user changed these parameters with sliders; make them the new defaults: ${JSON.stringify(ctx.changedValues)}`);
  }
  parts.push("</context>");
  if (ctx.measurements && ctx.measurements.length > 0) {
    parts.push(
      `Measured dimensions (real objects, mm; keep these exact):\n${ctx.measurements.map((m) => `- ${m.label}: ${m.value}`).join("\n")}`,
    );
  }
  if (ctx.photosAttached) {
    parts.push(`(I attach ${ctx.photosAttached === 1 ? "a photo" : `${ctx.photosAttached} photos`} of the object to this message.)`);
  }
  parts.push(ctx.message.trim());
  return parts.join("\n\n");
}

/**
 * Copy mode: the text the user pastes into claude.ai. The first message of a conversation carries the instructions,
 * later ones only the request.
 */
export function manualPrompt(libSource: string, ctx: DesignRequestContext, first: boolean, ownLibs = ""): string {
  const request = userMessage(ctx);
  if (!first) return request;
  return `<instructions>\n${systemPrompt(libSource, "manual", ownLibs).trim()}\n</instructions>\n\n${request}`;
}

/** What the app sends to build a request (the server gets it as JSON, so every field is checked). */
export interface DesignInput {
  message: string;
  measurements?: { label: string; value: number }[];
  profile: FitProfile;
  currentCode?: string;
  changedValues?: Record<string, unknown>;
  photosAttached?: number;
  renderReport?: RenderReport;
}

export function designContext(input: DesignInput): DesignRequestContext {
  const state = calibrationState(input.profile);
  const r = input.renderReport;
  const { nozzle } = input.profile;
  const layers = nozzle && layersFor(nozzle);
  return {
    message: input.message,
    ...(input.measurements?.length ? { measurements: input.measurements.filter((m) => m.label && Number.isFinite(m.value)) } : {}),
    profileName: `${profileName(input.profile)}${input.profile.ownMaterial === undefined ? "" : ` (behaves like ${input.profile.material})`}`,
    calibrated: state === "full" ? "calibrated" : state === "partial" ? "partly calibrated" : "uncalibrated starting values",
    ...(nozzle && layers ? { nozzle: { mm: nozzle, layers: [layers[0]!, layers.at(-1)!] as [number, number], minWall: minWall(nozzle) } } : {}),
    // An imported STL mesh is far too big for the model: it sees one placeholder line instead.
    ...(input.currentCode ? { currentCode: splitMesh(input.currentCode).code } : {}),
    ...(input.changedValues ? { changedValues: input.changedValues } : {}),
    ...(Number.isInteger(input.photosAttached) && input.photosAttached! > 0 ? { photosAttached: Math.min(input.photosAttached!, 10) } : {}),
    ...(r && typeof r.ok === "boolean"
      ? {
          renderReport: {
            ok: r.ok,
            errors: Array.isArray(r.errors) ? r.errors.map(String).slice(0, 20) : [],
            warnings: Array.isArray(r.warnings) ? r.warnings.map(String).slice(0, 20) : [],
            ...(Array.isArray(r.size) && r.size.length === 3 ? { size: r.size.map(Number) as [number, number, number] } : {}),
          },
        }
      : {}),
  };
}
