import { reduceMotionEnabled } from "../Accessibility";
import type { Vec2 } from "./GamepadMapping";

/** Custom cursor art: a pointer with an emerald ring around its hot spot. */
const CURSOR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="8" cy="8" r="7" fill="none" stroke="#34d399" stroke-width="2" opacity="0.9"/>
  <path d="M8 8 L8 32 L14.5 26 L19 36 L24 34 L19.5 24.5 L28.5 24 Z" fill="#ffffff" stroke="#052e22" stroke-width="2.2" stroke-linejoin="round"/>
  <circle cx="8" cy="8" r="2" fill="#34d399"/>
</svg>`;

/** The pixel of the artwork that sits exactly on the cursor position. */
const HOT_SPOT = 8;

/**
 * The on-screen cursor driven by the right stick. It draws itself and holds
 * the position; the owner decides when to move it. `pointer-events: none`, so
 * `elementFromPoint` sees what is under it.
 */
export class VirtualCursor {
  readonly pos: Vec2 = { x: 0, y: 0 };
  private el: HTMLElement | null = null;
  private shown = false;

  constructor(private readonly doc: Document = document) {}

  setPosition(x: number, y: number): void {
    this.pos.x = x;
    this.pos.y = y;
    this.paint();
  }

  /** Call after mutating `pos` in place. */
  paint(): void {
    if (this.el === null) return;
    this.el.style.transform = `translate(${Math.round(this.pos.x - HOT_SPOT)}px, ${Math.round(this.pos.y - HOT_SPOT)}px)`;
  }

  isShown(): boolean {
    return this.shown;
  }

  show(): void {
    if (this.shown) return;
    this.shown = true;
    this.ensureElement();
    this.el!.style.display = "block";
    this.paint();
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    if (this.el !== null) this.el.style.display = "none";
  }

  /** A short press animation on the cursor, for feedback on A. */
  pulse(): void {
    const el = this.el;
    if (el === null || typeof el.animate !== "function") return;
    if (reduceMotionEnabled()) return;
    el.animate(
      [{ scale: "1" }, { scale: "0.78" }, { scale: "1" }] as Keyframe[],
      { duration: 140, easing: "ease-out" },
    );
  }

  destroy(): void {
    this.el?.remove();
    this.el = null;
    this.shown = false;
  }

  private ensureElement(): void {
    if (this.el !== null && this.el.isConnected) return;
    const el = this.doc.createElement("div");
    el.setAttribute("data-gamepad-cursor", "");
    el.setAttribute("aria-hidden", "true");
    el.style.cssText =
      "position:fixed;left:0;top:0;width:40px;height:40px;z-index:2147483000;" +
      "pointer-events:none;display:none;will-change:transform;" +
      // The press animation scales around the tip, not the middle of the
      // box, or the tip would slide away and back on every click.
      `transform-origin:${HOT_SPOT}px ${HOT_SPOT}px;` +
      "filter:drop-shadow(0 2px 3px rgba(0,0,0,0.6));";
    el.innerHTML = CURSOR_SVG;
    this.doc.body.appendChild(el);
    this.el = el;
  }
}

/**
 * `elementFromPoint` that also looks inside open shadow roots, so the hit is
 * the real leaf (a menu button, a radial slice) and not its custom element.
 */
export function deepElementFromPoint(
  x: number,
  y: number,
  doc: Document = document,
): Element | null {
  let el: Element | null = doc.elementFromPoint?.(x, y) ?? null;
  for (let depth = 0; depth < 8 && el !== null; depth++) {
    const root: ShadowRoot | null = el.shadowRoot;
    if (root === null) break;
    const inner: Element | null = root.elementFromPoint?.(x, y) ?? null;
    if (inner === null || inner === el) break;
    el = inner;
  }
  return el;
}
