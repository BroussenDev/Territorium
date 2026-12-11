import type { PadFrame } from "./GamepadManager";
import { PadButton, type PadStyle } from "./GamepadMapping";

/**
 * A generic pad drawn in SVG whose buttons and sticks light up as the player
 * presses them, so they can see the controller works. Pure markup plus one
 * DOM updater: no state of its own.
 */

const LIT_FILL = "#34d399";
const LIT_STROKE = "#ffffff";
const TRIGGER_LIT = 0.12;
const STICK_TRAVEL = 9;

const FACE_COLORS: Record<PadStyle, [string, string, string, string]> = {
  // south, east, west, north
  xbox: ["#4ade80", "#f87171", "#60a5fa", "#facc15"],
  playstation: ["#7aa2ff", "#ff7a8a", "#f0a0d8", "#5eead4"],
};

function part(button: number, shape: string): string {
  return `<g data-pad-button="${button}">${shape}</g>`;
}

function faceLabel(
  which: 0 | 1 | 2 | 3,
  style: PadStyle,
  cx: number,
  cy: number,
): string {
  const c = FACE_COLORS[style][which];
  if (style === "xbox") {
    const letter = ["A", "B", "X", "Y"][which];
    return `<text x="${cx}" y="${cy + 4.6}" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="13" fill="${c}" pointer-events="none">${letter}</text>`;
  }
  const s = `stroke="${c}" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"`;
  return [
    `<path d="M${cx - 4.5} ${cy - 4.5} L${cx + 4.5} ${cy + 4.5} M${cx + 4.5} ${cy - 4.5} L${cx - 4.5} ${cy + 4.5}" ${s}/>`,
    `<circle cx="${cx}" cy="${cy}" r="5" ${s}/>`,
    `<rect x="${cx - 4.5}" y="${cy - 4.5}" width="9" height="9" rx="0.8" ${s}/>`,
    `<path d="M${cx} ${cy - 5.4} L${cx + 5.2} ${cy + 4} L${cx - 5.2} ${cy + 4} Z" ${s}/>`,
  ][which];
}

/** The tester's markup. Static strings only, never user input. */
export function padTesterSvg(
  style: PadStyle,
  opts: { highContrast?: boolean; smooth?: boolean } = {},
): string {
  const highContrast = opts.highContrast === true;
  // The sticks glide unless motion is reduced.
  const glide = opts.smooth === true ? "transition:transform 60ms linear;" : "";
  const sw = highContrast ? 2.6 : 1.6;
  const so = highContrast ? 1 : 0.6;
  const line = `stroke="#ffffff" stroke-opacity="${so}" stroke-width="${sw}"`;
  const base = `fill="#0b1411" ${line}`;
  const label = (x: number, y: number, text: string) =>
    `<text x="${x}" y="${y}" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="9" fill="#ffffff" fill-opacity="0.8" pointer-events="none">${text}</text>`;
  const xbox = style === "xbox";

  const face = (b: number, which: 0 | 1 | 2 | 3, cx: number, cy: number) =>
    part(
      b,
      `<circle cx="${cx}" cy="${cy}" r="12" ${base}/>${faceLabel(which, style, cx, cy)}`,
    );

  const dpad = (b: number, x: number, y: number) =>
    part(b, `<rect x="${x}" y="${y}" width="14" height="14" rx="2" ${base}/>`);

  const stick = (side: "left" | "right", cx: number, cy: number, b: number) =>
    `<circle cx="${cx}" cy="${cy}" r="21" fill="#050b09" ${line}/>` +
    `<g data-pad-stick="${side}" style="${glide}"><g data-pad-button="${b}"><circle cx="${cx}" cy="${cy}" r="13" ${base}/></g></g>`;

  return (
    `<svg viewBox="0 0 320 190" class="w-full max-w-sm" role="img" aria-hidden="true" data-pad-tester-svg>` +
    // Body.
    `<path d="M70 40 C40 40 20 70 14 120 C10 150 20 172 42 172 C62 172 72 150 92 134 L228 134 C248 150 258 172 278 172 C300 172 310 150 306 120 C300 70 280 40 250 40 Z" fill="#101c17" ${line}/>` +
    // Triggers and bumpers.
    part(
      PadButton.LT,
      `<rect x="62" y="8" width="52" height="15" rx="6" ${base}/>`,
    ) +
    label(88, 19.5, xbox ? "LT" : "L2") +
    part(
      PadButton.RT,
      `<rect x="206" y="8" width="52" height="15" rx="6" ${base}/>`,
    ) +
    label(232, 19.5, xbox ? "RT" : "R2") +
    part(
      PadButton.LB,
      `<rect x="58" y="26" width="60" height="12" rx="5" ${base}/>`,
    ) +
    label(88, 35.2, xbox ? "LB" : "L1") +
    part(
      PadButton.RB,
      `<rect x="202" y="26" width="60" height="12" rx="5" ${base}/>`,
    ) +
    label(232, 35.2, xbox ? "RB" : "R1") +
    // Sticks.
    stick("left", 86, 78, PadButton.L3) +
    stick("right", 196, 120, PadButton.R3) +
    // D-pad.
    dpad(PadButton.Up, 113, 88) +
    dpad(PadButton.Down, 113, 116) +
    dpad(PadButton.Left, 99, 102) +
    dpad(PadButton.Right, 127, 102) +
    // Back and Start.
    part(PadButton.Back, `<circle cx="140" cy="70" r="6.5" ${base}/>`) +
    part(PadButton.Start, `<circle cx="180" cy="70" r="6.5" ${base}/>`) +
    // Face buttons.
    face(PadButton.North, 3, 234, 56) +
    face(PadButton.South, 0, 234, 100) +
    face(PadButton.West, 2, 212, 78) +
    face(PadButton.East, 1, 256, 78) +
    `</svg>`
  );
}

function setLit(el: SVGElement, lit: boolean): void {
  const shape = el.firstElementChild as SVGElement | null;
  if (el.getAttribute("data-lit") === String(lit)) return;
  el.setAttribute("data-lit", String(lit));
  if (shape === null) return;
  if (lit) {
    shape.style.fill = LIT_FILL;
    shape.style.stroke = LIT_STROKE;
    shape.style.strokeOpacity = "1";
  } else {
    shape.style.fill = "";
    shape.style.stroke = "";
    shape.style.strokeOpacity = "";
  }
}

/** Lights the parts the frame says are held; moves the sticks' knobs. */
export function updatePadTester(root: ParentNode, frame: PadFrame): void {
  const parts = root.querySelectorAll<SVGElement>("[data-pad-button]");
  for (const el of parts) {
    const b = Number(el.getAttribute("data-pad-button"));
    // The sticks are lit by move(), which also reads their position.
    if (b === PadButton.L3 || b === PadButton.R3) continue;
    let lit = frame.down[b] === 1;
    if (b === PadButton.LT) lit = lit || frame.lt > TRIGGER_LIT;
    if (b === PadButton.RT) lit = lit || frame.rt > TRIGGER_LIT;
    setLit(el, lit);
  }
  const move = (
    side: "left" | "right",
    x: number,
    y: number,
    click: number,
  ) => {
    const knob = root.querySelector<SVGElement>(`[data-pad-stick="${side}"]`);
    if (knob === null) return;
    const mag = Math.hypot(x, y);
    const k = mag > 1 ? 1 / mag : 1;
    const tx = (x * k * STICK_TRAVEL).toFixed(1);
    const ty = (y * k * STICK_TRAVEL).toFixed(1);
    knob.style.transform = `translate(${tx}px, ${ty}px)`;
    // A pushed stick lights up too, not only a click on it.
    const inner = knob.firstElementChild as SVGElement | null;
    if (inner !== null) setLit(inner, frame.down[click] === 1 || mag > 0.4);
  };
  move("left", frame.leftX, frame.leftY, PadButton.L3);
  move("right", frame.rightX, frame.rightY, PadButton.R3);
}

/** Which tester parts are lit right now, as button indices (for tests). */
export function litButtons(root: ParentNode): number[] {
  return [...root.querySelectorAll<SVGElement>('[data-lit="true"]')].map((e) =>
    Number(e.getAttribute("data-pad-button")),
  );
}
