import { parseBridgePadType, type BridgePadType } from "./GamepadMapping";

/** The field rectangle (CSS pixels, window coordinates) Steam keeps clear. */
export interface KeyboardRect {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Which on-screen keyboard layout Steam shows. */
  kind?: "text" | "email" | "numeric" | "multiline";
}

interface InputBridge {
  padType?: () => Promise<unknown>;
  showKeyboard?: (rect: KeyboardRect) => Promise<unknown> | unknown;
  hideKeyboard?: () => Promise<unknown> | unknown;
}

// window.openfrontDesktop is declared `unknown` by DesktopShell.ts; narrow it
// here. Every member may be missing (browser, or an older desktop app).
function inputBridge(): InputBridge | undefined {
  if (typeof window === "undefined") return undefined;
  const desktop = (window as { openfrontDesktop?: unknown })
    .openfrontDesktop as { input?: InputBridge } | undefined;
  return desktop?.input;
}

/** True when the app can say which kind of pad is connected. */
export function hasPadTypeBridge(): boolean {
  return typeof inputBridge()?.padType === "function";
}

/** The pad kind Steam Input reports, or null without the bridge. */
export async function queryBridgePadType(): Promise<BridgePadType | null> {
  const fn = inputBridge()?.padType;
  if (typeof fn !== "function") return null;
  try {
    return parseBridgePadType(await fn());
  } catch {
    return null;
  }
}

/** True when the app can show Steam's on-screen keyboard. */
export function hasKeyboardBridge(): boolean {
  return typeof inputBridge()?.showKeyboard === "function";
}

/** The layout Steam should offer for a field. */
export function keyboardKindFor(
  el: Element,
): NonNullable<KeyboardRect["kind"]> {
  if (el.tagName === "TEXTAREA") return "multiline";
  const type = (el as HTMLInputElement).type?.toLowerCase();
  if (type === "email") return "email";
  if (type === "number" || type === "tel") return "numeric";
  return "text";
}

/** Asks the app to show Steam's keyboard over a field. False without it. */
export function showSteamKeyboard(el: Element): boolean {
  const fn = inputBridge()?.showKeyboard;
  if (typeof fn !== "function") return false;
  const r = el.getBoundingClientRect();
  try {
    const out = fn({
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
      kind: keyboardKindFor(el),
    });
    if (out instanceof Promise) out.catch(() => undefined);
  } catch {
    return false;
  }
  return true;
}

/** Hides Steam's keyboard. A no-op without the bridge. */
export function hideSteamKeyboard(): void {
  const fn = inputBridge()?.hideKeyboard;
  if (typeof fn !== "function") return;
  try {
    const out = fn();
    if (out instanceof Promise) out.catch(() => undefined);
  } catch {
    // The keyboard is a nicety.
  }
}
