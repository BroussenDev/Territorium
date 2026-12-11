/**
 * Pure helpers for game controllers: stick shaping, the cursor acceleration
 * curve, the button map and the glyph style. Nothing here touches the DOM or
 * the Gamepad API, so it is all unit-tested directly.
 *
 * Buttons use the W3C "standard" mapping (what Steam Input, Xbox and
 * PlayStation pads present to the browser).
 */

export const PadButton = {
  South: 0, // A / cross
  East: 1, // B / circle
  West: 2, // X / square
  North: 3, // Y / triangle
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  Back: 8, // View / Create / Select
  Start: 9, // Menu / Options
  L3: 10,
  R3: 11,
  Up: 12,
  Down: 13,
  Left: 14,
  Right: 15,
} as const;

export const PAD_BUTTON_COUNT = 16;

export type PadButtonId = (typeof PadButton)[keyof typeof PadButton];

/** What a press does while a match is played with the virtual cursor. */
export type GameAction =
  | "click"
  | "cancel"
  | "buildMenu"
  | "radialMenu"
  | "centerCamera"
  | "alternateView"
  | "menu"
  | "leaderboard"
  | "ratioUp"
  | "ratioDown"
  | "cycleNext"
  | "cyclePrev"
  | "boatAttack"
  | "emojiMenu";

/** What a press does while the focus navigator drives a menu. */
export type MenuAction =
  | "activate"
  | "back"
  | "up"
  | "down"
  | "left"
  | "right"
  | "tabPrev"
  | "tabNext"
  | "scrollUp"
  | "scrollDown";

/** Fixed game mapping, indexed by button. Null entries do nothing. */
export const GAME_ACTIONS: readonly (GameAction | null)[] = [
  "click", // South
  "cancel", // East
  "buildMenu", // West
  "radialMenu", // North
  "centerCamera", // LB
  "alternateView", // RB
  null, // LT: zoom out (analog, handled apart)
  null, // RT: zoom in (analog, handled apart)
  "leaderboard", // Back
  "menu", // Start
  "boatAttack", // L3
  "emojiMenu", // R3
  "ratioUp", // Up
  "ratioDown", // Down
  "cyclePrev", // Left
  "cycleNext", // Right
];

/** Fixed menu mapping, indexed by button. */
export const MENU_ACTIONS: readonly (MenuAction | null)[] = [
  "activate", // South
  "back", // East
  null, // West
  null, // North
  "tabPrev", // LB
  "tabNext", // RB
  "scrollUp", // LT
  "scrollDown", // RT
  null, // Back
  "back", // Start
  null, // L3
  null, // R3
  "up",
  "down",
  "left",
  "right",
];

export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Radial dead zone: inside `deadZone` the stick reads 0, outside it the
 * magnitude is rescaled so the response starts at 0 right at the edge (no
 * jump). Writes into `out` (no allocation).
 */
export function applyRadialDeadZone(
  x: number,
  y: number,
  deadZone: number,
  out: Vec2,
): Vec2 {
  const mag = Math.sqrt(x * x + y * y);
  if (!(mag > deadZone) || !Number.isFinite(mag)) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const clamped = Math.min(mag, 1);
  const scaled = (clamped - deadZone) / (1 - deadZone);
  const k = scaled / mag;
  out.x = x * k;
  out.y = y * k;
  return out;
}

/**
 * Cursor acceleration curve over a rescaled magnitude in [0, 1]: gentle near
 * the center for precise aiming, full speed at the edge.
 */
export function accelerationCurve(magnitude: number): number {
  const m = Math.min(1, Math.max(0, magnitude));
  return 0.2 * m + 0.8 * m * m * m;
}

/** Cursor speed in pixels per second at full stick, before the setting. */
export const CURSOR_MAX_SPEED_PX_PER_S = 1100;
/** Camera pan speed in pixels per second at full stick. */
export const PAN_MAX_SPEED_PX_PER_S = 1100;

/**
 * Moves a cursor by a stick deflection (already dead-zoned, magnitude <= 1)
 * over `dtSec`, clamped to the viewport. Writes the new position into `pos`.
 */
export function stepCursor(
  pos: Vec2,
  stick: Vec2,
  dtSec: number,
  speedSetting: number,
  width: number,
  height: number,
): void {
  const mag = Math.sqrt(stick.x * stick.x + stick.y * stick.y);
  if (mag <= 0) return;
  const gain =
    (accelerationCurve(mag) / mag) *
    CURSOR_MAX_SPEED_PX_PER_S *
    speedSetting *
    dtSec;
  pos.x = clamp(pos.x + stick.x * gain, 0, Math.max(0, width - 1));
  pos.y = clamp(pos.y + stick.y * gain, 0, Math.max(0, height - 1));
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export type PadStyle = "xbox" | "playstation";

/** Picks the glyph set from `Gamepad.id`. Unknown pads get Xbox glyphs. */
export function padStyleFromId(id: string): PadStyle {
  const s = id.toLowerCase();
  if (
    s.includes("054c") || // Sony vendor id (Chrome format)
    s.includes("playstation") ||
    s.includes("dualshock") ||
    s.includes("dualsense") ||
    s.includes("wireless controller") // Chrome's label for DS4/DualSense
  ) {
    return "playstation";
  }
  return "xbox";
}

/**
 * A readable pad name from `Gamepad.id`: drops Chrome's "054c-09cc-" id
 * prefix and the "(STANDARD GAMEPAD Vendor: 054c Product: 09cc)" suffix.
 * Empty when nothing readable is left.
 */
export function cleanPadName(id: string): string {
  return id
    .replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, "")
    .replace(
      /\([^)]*\b(?:standard gamepad|xinput|vendor|product)\b[^)]*\)/gi,
      "",
    )
    .replace(/\b(?:vendor|product):\s*[0-9a-f]+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** The "Button icons" setting: follow the pad, or force a glyph set. */
export type PadStyleSetting = "auto" | "xbox" | "playstation";

export const PAD_STYLE_SETTINGS: readonly PadStyleSetting[] = [
  "auto",
  "xbox",
  "playstation",
];

/** What the desktop app (Steam Input) reports about the connected pad. */
export type BridgePadType =
  | "xbox"
  | "playstation"
  | "switch"
  | "deck"
  | "unknown";

const BRIDGE_PAD_TYPES: readonly BridgePadType[] = [
  "xbox",
  "playstation",
  "switch",
  "deck",
  "unknown",
];

/** Validates what the bridge returned; anything odd reads as "unknown". */
export function parseBridgePadType(raw: unknown): BridgePadType {
  return typeof raw === "string" &&
    (BRIDGE_PAD_TYPES as readonly string[]).includes(raw)
    ? (raw as BridgePadType)
    : "unknown";
}

/** Only PlayStation pads get PlayStation glyphs; the rest read as Xbox. */
export function padStyleFromBridge(type: BridgePadType): PadStyle {
  return type === "playstation" ? "playstation" : "xbox";
}

/**
 * The glyph set to draw: the player's choice when it is not Auto, else what
 * the desktop app reports (Steam Input hides the real pad from the page),
 * else the pad id the browser gives. `bridgeType` is null without a bridge.
 */
export function chooseGlyphStyle(
  setting: PadStyleSetting,
  bridgeType: BridgePadType | null,
  padId: string,
): PadStyle {
  if (setting === "xbox" || setting === "playstation") return setting;
  if (bridgeType !== null && bridgeType !== "unknown") {
    return padStyleFromBridge(bridgeType);
  }
  return padStyleFromId(padId);
}

/**
 * Whether a held button should fire again: first after `delayMs`, then every
 * `intervalMs`. `heldMs` is how long it has been held, `sinceLastMs` the time
 * since the last fire.
 */
export function repeatFires(
  heldMs: number,
  sinceLastMs: number,
  delayMs: number,
  intervalMs: number,
): boolean {
  return heldMs >= delayMs && sinceLastMs >= intervalMs;
}

/** Digital reading of a button: pressed flag, or an analog value past half. */
export function isButtonDown(pressed: boolean, value: number): boolean {
  return pressed || value > 0.5;
}

/** Analog trigger value with a small dead zone, rescaled to [0, 1]. */
export function triggerAmount(value: number): number {
  const dz = 0.1;
  if (!(value > dz)) return 0;
  return Math.min(1, (value - dz) / (1 - dz));
}
