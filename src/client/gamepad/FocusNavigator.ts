import {
  activateRow,
  adjustRow,
  isInsideSettingRow,
  isKeybindCapture,
  isSettingRow,
  nudgeRange,
  numberRowInput,
} from "./SettingRows";
import {
  pickInitial,
  pickNext,
  type NavDir,
  type NavRect,
} from "./SpatialNavigation";

/** Attribute that draws the emerald focus ring (see styles.css). */
export const FOCUS_ATTR = "data-gamepad-focus";

const FOCUSABLE =
  'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="option"], [tabindex]:not([tabindex="-1"])';

/** Anything the navigator treats as the top modal layer. */
/** How long the last chosen menu page outranks the bar's "active" mark. */
const PAGE_MEMORY_MS = 1500;

const MODAL_SELECTOR =
  'o-modal, [aria-modal="true"], [data-gamepad-modal], build-menu';

const TEXT_INPUT_TYPES = new Set([
  "text",
  "search",
  "email",
  "password",
  "number",
  "tel",
  "url",
]);

export function isTextField(el: Element | null): boolean {
  if (el === null) return false;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName !== "INPUT") return false;
  const type = (el as HTMLInputElement).type?.toLowerCase() ?? "text";
  return TEXT_INPUT_TYPES.has(type);
}

/** Visits every element under `root`, entering open shadow roots. */
export function walkDeep(root: ParentNode, visit: (el: Element) => void): void {
  const all = root.querySelectorAll("*");
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    visit(el);
    const sr = el.shadowRoot;
    if (sr !== null) walkDeep(sr, visit);
  }
}

function walkFrom(el: Element, visit: (el: Element) => void): void {
  visit(el);
  if (el.shadowRoot !== null) walkDeep(el.shadowRoot, visit);
  walkDeep(el, visit);
}

function isRendered(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  if (r.bottom <= 0 || r.right <= 0) return false;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (r.top >= vh || r.left >= vw) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none";
}

function isUsable(el: Element): boolean {
  if ((el as HTMLButtonElement).disabled) return false;
  if (el.getAttribute("aria-disabled") === "true") return false;
  if (el.closest("[inert]") !== null) return false;
  if (el.tagName === "INPUT" && (el as HTMLInputElement).type === "hidden") {
    return false;
  }
  return isRendered(el);
}

/** The modal element that is open and drawn, or null. */
function isOpenModal(el: Element): boolean {
  const tag = el.tagName;
  if (tag === "O-MODAL") {
    const m = el as Element & { isModalOpen?: boolean; inline?: boolean };
    return m.isModalOpen === true && m.inline !== true;
  }
  if (tag === "BUILD-MENU") {
    return (
      (el.shadowRoot?.querySelector(".build-menu:not(.hidden)") ?? null) !==
      null
    );
  }
  if (el.closest("[inert]") !== null) return false;
  return isRendered(el);
}

/**
 * The top modal layer: the last open modal in document order, or null when
 * the page itself is the layer. Shared with the controller, which switches
 * between the cursor and the focus navigator on it.
 */
export function findTopModal(doc: Document = document): Element | null {
  let top: Element | null = null;
  walkDeep(doc.body, (el) => {
    if (el.matches(MODAL_SELECTOR) && isOpenModal(el)) top = el;
  });
  return top as Element | null;
}

/** Spatial focus navigation over light DOM and open shadow roots. */
export class FocusNavigator {
  private current: Element | null = null;
  private lastPage: { id: string; at: number } | null = null;

  /**
   * A text field was focused with A (element) or left (null): the controller
   * shows or hides Steam's on-screen keyboard from here.
   */
  onTextField: ((field: HTMLElement | null) => void) | null = null;
  /** A short message for the player: the translation key to show. */
  onNotice: ((key: string) => void) | null = null;

  constructor(private readonly doc: Document = document) {}

  /** Moves focus in a direction. Returns true when focus changed or was set. */
  move(dir: NavDir): boolean {
    const focused = this.currentElement();
    // A focused setting row or slider takes left and right itself.
    if (focused !== null && (dir === "left" || dir === "right")) {
      const d = dir === "right" ? 1 : -1;
      if (
        isSettingRow(focused) ? adjustRow(focused, d) : nudgeRange(focused, d)
      ) {
        return true;
      }
    }
    const items = this.collect();
    if (items.length === 0) return false;
    if (focused === null || !items.includes(focused)) {
      const rects = items.map(rectOf);
      const i = pickInitial(rects);
      if (i < 0) return false;
      this.setFocus(items[i]);
      return true;
    }
    const rects = items.map(rectOf);
    const from = rects[items.indexOf(focused)];
    const idx = pickNext(from, rects, dir, items.indexOf(focused));
    if (idx < 0) {
      // Nothing further that way: let the page scroll to reveal more.
      this.scrollBy(dir === "down" ? 1 : dir === "up" ? -1 : 0, 0.4);
      return false;
    }
    this.setFocus(items[idx]);
    return true;
  }

  /** Puts the ring on the first element when nothing is focused yet. */
  focusInitial(): void {
    if (this.currentElement() !== null) return;
    const items = this.collect();
    if (items.length === 0) return;
    const i = pickInitial(items.map(rectOf));
    if (i >= 0) this.setFocus(items[i]);
  }

  /** Clicks (or focuses, for fields) the focused element. */
  activate(): void {
    let el = this.currentElement();
    if (el === null) {
      this.move("down");
      el = this.currentElement();
      if (el === null) return;
    }
    if (isSettingRow(el)) {
      if (activateRow(el) === "done") return;
      const input = numberRowInput(el);
      if (input === null) return;
      el = input;
    }
    if (isKeybindCapture(el)) {
      // Keys are rebound with the keyboard: the pad cannot press them.
      this.onNotice?.("gamepad.keybind_hint");
      return;
    }
    if (isTextField(el)) {
      (el as HTMLElement).focus();
      this.onTextField?.(el as HTMLElement);
      return;
    }
    if (el.tagName === "SELECT") {
      const sel = el as HTMLSelectElement & { showPicker?: () => void };
      try {
        sel.showPicker?.();
        return;
      } catch {
        // Fall through to a click.
      }
    }
    if (el instanceof HTMLInputElement && el.type === "range") return;
    (el as HTMLElement).click();
  }

  /**
   * B: leaves a text field first; otherwise sends Escape, which every modal
   * and the in-game menu already listen for.
   */
  back(): void {
    const active = this.doc.activeElement;
    if (isTextField(active) || isTextField(this.deepActive())) {
      ((this.deepActive() ?? active) as HTMLElement).blur();
      this.onTextField?.(null);
      return;
    }
    const init = {
      key: "Escape",
      code: "Escape",
      bubbles: true,
      cancelable: true,
      composed: true,
    };
    window.dispatchEvent(new KeyboardEvent("keydown", init));
    window.dispatchEvent(new KeyboardEvent("keyup", init));
  }

  /**
   * LB/RB on the home page: the previous or next page of the main menu bar
   * (Play, Modes, Store...). The utility icons and the account menu are not
   * pages of the bar.
   */
  private switchPage(delta: -1 | 1): boolean {
    const items: HTMLElement[] = [];
    walkDeep(this.doc.body, (el) => {
      if (
        el.matches(".nav-menu-item[data-page]") &&
        el.closest("nav-utility-icons, nav-account-menu") === null &&
        isUsable(el)
      ) {
        items.push(el as HTMLElement);
      }
    });
    if (items.length < 2) return false;
    // The bar marks the new page "active" only once the page change has run
    // (it can wait for a close confirmation), so presses in quick succession
    // step from the page this navigator chose last, not from the stale mark.
    const now = Date.now();
    let i = -1;
    if (this.lastPage !== null && now - this.lastPage.at < PAGE_MEMORY_MS) {
      const last = this.lastPage.id;
      i = items.findIndex((t) => t.dataset.page === last);
    }
    if (i < 0) i = items.findIndex((t) => t.classList.contains("active"));
    if (i < 0) i = 0;
    const next = items[(i + delta + items.length) % items.length];
    this.lastPage = { id: next.dataset.page ?? "", at: now };
    next.click();
    this.setFocus(next);
    return true;
  }

  /** LB/RB: selects the previous or next tab of the top layer. */
  switchTab(delta: -1 | 1): boolean {
    const tabs: HTMLElement[] = [];
    const top = findTopModal(this.doc);
    if (top === null && this.switchPage(delta)) return true;
    // A layer with steps of its own (the first-launch setup) takes LB/RB.
    if (
      top !== null &&
      !top.dispatchEvent(
        new CustomEvent("gamepad-tab", {
          detail: { delta },
          bubbles: true,
          cancelable: true,
        }),
      )
    ) {
      return true;
    }
    const visit = (el: Element) => {
      if (el.getAttribute("role") === "tab" && isUsable(el)) {
        tabs.push(el as HTMLElement);
      }
    };
    if (top !== null) walkFrom(top, visit);
    else walkDeep(this.doc.body, visit);
    if (tabs.length < 2) return false;
    let i = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
    if (i < 0) i = 0;
    const next = (i + delta + tabs.length) % tabs.length;
    tabs[next].click();
    this.setFocus(tabs[next]);
    return true;
  }

  /** LT/RT: scroll the scroller around the focus by most of a page. */
  scrollPage(delta: -1 | 1): void {
    this.scrollBy(delta, 0.8);
  }

  /** Removes the ring and forgets the focus. */
  clear(): void {
    if (this.current !== null) this.current.removeAttribute(FOCUS_ATTR);
    this.current = null;
  }

  /** The element the ring is on, when it is still on screen. */
  currentElement(): Element | null {
    const c = this.current;
    if (c === null) return null;
    if (!c.isConnected || !isRendered(c)) {
      this.clear();
      return null;
    }
    return c;
  }

  private collect(): Element[] {
    const out: Element[] = [];
    const visit = (el: Element) => {
      // A setting row is one stop; its inner controls are not.
      if (isSettingRow(el)) {
        if (isUsable(el)) out.push(el);
        return;
      }
      if (el.matches(FOCUSABLE) && !isInsideSettingRow(el) && isUsable(el)) {
        out.push(el);
      }
    };
    const top = findTopModal(this.doc);
    if (top !== null) walkFrom(top, visit);
    else walkDeep(this.doc.body, visit);
    return out;
  }

  private setFocus(el: Element): void {
    if (this.current !== null && this.current !== el) {
      this.current.removeAttribute(FOCUS_ATTR);
    }
    this.current = el;
    el.setAttribute(FOCUS_ATTR, "");
    const h = el as HTMLElement;
    try {
      h.focus({ preventScroll: true });
    } catch {
      // Not focusable natively: the attribute still draws the ring.
    }
    h.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  /** The focused element across shadow boundaries. */
  private deepActive(): Element | null {
    let a: Element | null = this.doc.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  private scrollBy(dir: number, fraction: number): void {
    if (dir === 0) return;
    const scroller = this.findScroller();
    if (scroller === null) return;
    const amount = dir * scroller.clientHeight * fraction;
    scroller.scrollBy?.({ top: amount });
  }

  private findScroller(): Element | null {
    let el: Element | null = this.currentElement();
    while (el !== null) {
      const cs = getComputedStyle(el);
      if (
        (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
        el.scrollHeight > el.clientHeight + 1
      ) {
        return el;
      }
      const parent: Element | null = el.parentElement;
      if (parent !== null) {
        el = parent;
      } else {
        const root = el.getRootNode();
        el = root instanceof ShadowRoot ? root.host : null;
      }
    }
    // No focus: the top modal's scroll area, else the page.
    const top = findTopModal(this.doc);
    if (top !== null) {
      let found: Element | null = null;
      walkFrom(top, (e) => {
        if (found === null && e.hasAttribute("data-modal-scroll")) found = e;
      });
      if (found !== null) return found;
    }
    return this.doc.scrollingElement ?? null;
  }
}

function rectOf(el: Element): NavRect {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}
