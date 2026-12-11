import { translateText } from "../Utils";
import type { PadStyle } from "./GamepadMapping";

/** Glyph tokens the hint strip can draw. */
export type GlyphToken =
  | "south"
  | "east"
  | "west"
  | "north"
  | "lb"
  | "rb"
  | "lt"
  | "rt"
  | "dpad"
  | "dpadV"
  | "dpadH"
  | "stickL"
  | "stickR"
  | "start"
  | "back";

export interface Hint {
  glyphs: GlyphToken[];
  /** Translation key. */
  key: string;
}

export type HintContext = "game" | "menu";

/** How long the in-match hint strip stays on screen. */
export const GAME_HINTS_MS = 7000;

/** How long a notice stays on screen. */
export const NOTICE_MS = 3500;

/** The hints shown for each mode, in reading order. */
export const HINTS: Record<HintContext, readonly Hint[]> = {
  game: [
    { glyphs: ["south"], key: "gamepad.hint_click" },
    { glyphs: ["east"], key: "gamepad.hint_cancel" },
    { glyphs: ["west"], key: "gamepad.hint_build" },
    { glyphs: ["north"], key: "gamepad.hint_radial" },
    { glyphs: ["dpadV"], key: "gamepad.hint_troops" },
    { glyphs: ["lt", "rt"], key: "gamepad.hint_zoom" },
    { glyphs: ["start"], key: "gamepad.hint_menu" },
  ],
  menu: [
    { glyphs: ["dpad"], key: "gamepad.hint_navigate" },
    { glyphs: ["south"], key: "gamepad.hint_confirm" },
    { glyphs: ["east"], key: "gamepad.hint_back" },
    { glyphs: ["lb", "rb"], key: "gamepad.hint_tabs" },
    { glyphs: ["lt", "rt"], key: "gamepad.hint_scroll" },
  ],
};

const XBOX_COLORS = {
  south: "#4ade80",
  east: "#f87171",
  west: "#60a5fa",
  north: "#facc15",
} as const;

const PS_COLORS = {
  south: "#7aa2ff",
  east: "#ff7a8a",
  west: "#f0a0d8",
  north: "#5eead4",
} as const;

const RING =
  'fill="#0b1411" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1.5"';

function face(token: "south" | "east" | "west" | "north", style: PadStyle) {
  if (style === "xbox") {
    const letter = { south: "A", east: "B", west: "X", north: "Y" }[token];
    return `<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10.5" ${RING}/><text x="12" y="16.6" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="13" fill="${XBOX_COLORS[token]}">${letter}</text></svg>`;
  }
  const c = PS_COLORS[token];
  const shape = {
    south: `<path d="M7.5 7.5 L16.5 16.5 M16.5 7.5 L7.5 16.5" stroke="${c}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`,
    east: `<circle cx="12" cy="12" r="5" stroke="${c}" stroke-width="2.4" fill="none"/>`,
    west: `<rect x="7.5" y="7.5" width="9" height="9" rx="0.8" stroke="${c}" stroke-width="2.4" fill="none"/>`,
    north: `<path d="M12 6.8 L17.4 16.2 L6.6 16.2 Z" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" fill="none"/>`,
  }[token];
  return `<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10.5" ${RING}/>${shape}</svg>`;
}

function pill(label: string): string {
  const w = Math.max(30, 12 + label.length * 9);
  return `<svg viewBox="0 0 ${w} 22" width="${w}" height="22"><rect x="1" y="1" width="${w - 2}" height="20" rx="8" ${RING}/><text x="${w / 2}" y="15.4" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="11" fill="#ffffff">${label}</text></svg>`;
}

function dpad(highlight: "all" | "v" | "h"): string {
  const on = "#34d399";
  const off = "#ffffff";
  const arm = (d: string, active: boolean) =>
    `<path d="${d}" fill="${active ? on : off}" fill-opacity="${active ? 1 : 0.55}"/>`;
  const v = highlight !== "h";
  const h = highlight !== "v";
  return `<svg viewBox="0 0 24 24" width="26" height="26">${arm("M9 2 H15 V8 L12 11 L9 8 Z", v)}${arm("M9 22 H15 V16 L12 13 L9 16 Z", v)}${arm("M2 9 V15 H8 L11 12 L8 9 Z", h)}${arm("M22 9 V15 H16 L13 12 L16 9 Z", h)}</svg>`;
}

function stick(label: string): string {
  return `<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10.5" ${RING}/><circle cx="12" cy="12" r="5" fill="#34d399" fill-opacity="0.85"/><text x="12" y="15.6" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="8" fill="#052e22">${label}</text></svg>`;
}

function small(kind: "start" | "back"): string {
  const lines =
    kind === "start"
      ? '<path d="M7 8 H17 M7 12 H17 M7 16 H17" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'
      : '<rect x="6" y="7" width="12" height="10" rx="1.5" stroke="#fff" stroke-width="2" fill="none"/>';
  return `<svg viewBox="0 0 24 24" width="26" height="26"><circle cx="12" cy="12" r="10.5" ${RING}/>${lines}</svg>`;
}

/** SVG markup for a glyph. Static strings only, never user input. */
export function glyphSvg(token: GlyphToken, style: PadStyle): string {
  switch (token) {
    case "south":
    case "east":
    case "west":
    case "north":
      return face(token, style);
    case "lb":
      return pill(style === "xbox" ? "LB" : "L1");
    case "rb":
      return pill(style === "xbox" ? "RB" : "R1");
    case "lt":
      return pill(style === "xbox" ? "LT" : "L2");
    case "rt":
      return pill(style === "xbox" ? "RT" : "R2");
    case "dpad":
      return dpad("all");
    case "dpadV":
      return dpad("v");
    case "dpadH":
      return dpad("h");
    case "stickL":
      return stick("L");
    case "stickR":
      return stick("R");
    case "start":
      return small("start");
    case "back":
      return small("back");
  }
}

/**
 * The strip of button hints along the bottom of the screen. Shown while a pad
 * is the active device, rebuilt only when the mode or glyph style changes.
 */
export class GamepadHints {
  private el: HTMLElement | null = null;
  private context: HintContext | null = null;
  private style: PadStyle | null = null;
  private visible = false;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  private noticeEl: HTMLElement | null = null;
  private noticeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly doc: Document = document) {}

  show(context: HintContext, style: PadStyle): void {
    if (this.fadeTimer !== null) clearTimeout(this.fadeTimer);
    this.fadeTimer = null;
    if (this.el === null || !this.el.isConnected) {
      const el = this.doc.createElement("div");
      el.setAttribute("data-gamepad-hints", "");
      el.setAttribute("aria-hidden", "true");
      this.doc.body.appendChild(el);
      this.el = el;
      this.context = null;
    }
    if (this.context !== context || this.style !== style) {
      this.context = context;
      this.style = style;
      this.build(context, style);
    }
    if (!this.visible) {
      this.visible = true;
      this.el.style.display = "flex";
    }
    // In a match the strip would sit on the troops and gold panel: it shows
    // for a few seconds, then gets out of the way. Menus keep it.
    if (context === "game") {
      this.fadeTimer = setTimeout(() => this.hide(), GAME_HINTS_MS);
    }
  }

  /** A short message above the strip (for example "rebind with the keyboard"). */
  notice(text: string): void {
    if (this.noticeEl === null || !this.noticeEl.isConnected) {
      const el = this.doc.createElement("div");
      el.setAttribute("data-gamepad-notice", "");
      el.setAttribute("role", "status");
      el.style.cssText =
        "position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:2147482000;" +
        "max-width:90vw;padding:8px 16px;border-radius:12px;background:rgba(6,16,12,0.92);" +
        "border:1px solid rgba(52,211,153,0.5);pointer-events:none;text-align:center;" +
        "font:600 14px system-ui,sans-serif;color:#e7fff5;";
      this.doc.body.appendChild(el);
      this.noticeEl = el;
    }
    this.noticeEl.textContent = text;
    this.noticeEl.style.display = "block";
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => this.clearNotice(), NOTICE_MS);
  }

  private clearNotice(): void {
    if (this.noticeTimer !== null) clearTimeout(this.noticeTimer);
    this.noticeTimer = null;
    if (this.noticeEl !== null) this.noticeEl.style.display = "none";
  }

  hide(): void {
    this.clearNotice();
    if (this.fadeTimer !== null) clearTimeout(this.fadeTimer);
    this.fadeTimer = null;
    if (!this.visible) return;
    this.visible = false;
    if (this.el !== null) this.el.style.display = "none";
  }

  isVisible(): boolean {
    return this.visible;
  }

  destroy(): void {
    this.clearNotice();
    this.noticeEl?.remove();
    this.noticeEl = null;
    this.el?.remove();
    this.el = null;
    this.visible = false;
  }

  private build(context: HintContext, style: PadStyle): void {
    const el = this.el!;
    el.textContent = "";
    el.style.cssText =
      "position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:2147482000;" +
      "display:none;flex-wrap:wrap;justify-content:center;gap:6px 14px;max-width:96vw;" +
      "padding:6px 14px;border-radius:12px;background:rgba(6,16,12,0.82);" +
      "border:1px solid rgba(52,211,153,0.35);pointer-events:none;" +
      "font:600 13px system-ui,sans-serif;color:#e7fff5;";
    for (const hint of HINTS[context]) {
      const item = this.doc.createElement("span");
      item.style.cssText = "display:inline-flex;align-items:center;gap:5px;";
      const icons = this.doc.createElement("span");
      icons.style.cssText = "display:inline-flex;align-items:center;gap:2px;";
      icons.innerHTML = hint.glyphs.map((g) => glyphSvg(g, style)).join("");
      const label = this.doc.createElement("span");
      label.textContent = translateText(hint.key);
      item.append(icons, label);
      el.appendChild(item);
    }
  }
}
