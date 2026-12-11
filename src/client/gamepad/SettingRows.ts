/**
 * Pad actions on the settings rows (setting-toggle, -select, -slider,
 * -number, -color). Each row is one focus stop: the whole row gets the ring
 * and its inner control (often invisible, like the toggle's checkbox) is
 * driven from here. Keybind rows keep their own focusable parts.
 */

export const SETTING_ROW_SELECTOR =
  "setting-toggle, setting-select, setting-slider, setting-number, setting-color";

export function isSettingRow(el: Element): boolean {
  return el.matches(SETTING_ROW_SELECTOR);
}

/** True for an element inside a setting row (not the row itself). */
export function isInsideSettingRow(el: Element): boolean {
  return (el.parentElement?.closest(SETTING_ROW_SELECTOR) ?? null) !== null;
}

/** True for the key button of a keybind row: rebound with the keyboard. */
export function isKeybindCapture(el: Element): boolean {
  return (
    el.getAttribute("role") === "button" &&
    el.closest("setting-keybind") !== null
  );
}

function fire(el: HTMLElement, type: string): void {
  el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
}

/** Moves a range input by a step sized to its span. True when it is one. */
export function nudgeRange(el: Element, dir: 1 | -1): boolean {
  if (!(el instanceof HTMLInputElement) || el.type !== "range") return false;
  const step = Number(el.step) > 0 ? Number(el.step) : 1;
  const min = el.min === "" ? 0 : Number(el.min);
  const max = el.max === "" ? 100 : Number(el.max);
  const span = max - min;
  // Big sliders take bigger steps so a sweep does not need 100 presses.
  const inc = Math.max(step, Math.round(span / 20 / step) * step);
  const next = Math.min(max, Math.max(min, Number(el.value) + dir * inc));
  if (next === Number(el.value)) return true;
  el.value = String(next);
  fire(el, "input");
  fire(el, "change");
  return true;
}

/** Selects the next or previous option of a <select>, wrapping around. */
export function cycleSelect(sel: HTMLSelectElement, dir: 1 | -1): boolean {
  const n = sel.options.length;
  if (n === 0) return false;
  let i = sel.selectedIndex;
  if (i < 0) i = dir === 1 ? -1 : 0;
  sel.selectedIndex = (i + dir + n) % n;
  fire(sel, "change");
  return true;
}

function isDisabled(row: Element): boolean {
  return (
    (row as HTMLElement & { disabled?: boolean }).disabled === true ||
    row.hasAttribute("disabled")
  );
}

/** The control of a number row, for the navigator to focus as a text field. */
export function numberRowInput(row: Element): HTMLInputElement | null {
  if (row.tagName !== "SETTING-NUMBER") return null;
  return row.querySelector("input[type=number]");
}

/**
 * A pressed on a row. Returns what the navigator should do next: "done"
 * when the row handled it, "field" when the row is a text field to focus.
 */
export function activateRow(row: Element): "done" | "field" {
  if (isDisabled(row)) return "done";
  switch (row.tagName) {
    case "SETTING-TOGGLE":
      row.querySelector<HTMLInputElement>("input[type=checkbox]")?.click();
      return "done";
    case "SETTING-SELECT": {
      const sel = row.querySelector("select");
      if (sel !== null) cycleSelect(sel, 1);
      return "done";
    }
    case "SETTING-COLOR":
      row.querySelector<HTMLInputElement>("input[type=color]")?.click();
      return "done";
    case "SETTING-NUMBER":
      return "field";
    default:
      return "done";
  }
}

/**
 * Left or right on a focused row: a slider slides, a select cycles, a number
 * steps, a toggle goes off (left) or on (right). Returns true when handled.
 */
export function adjustRow(row: Element, dir: 1 | -1): boolean {
  if (isDisabled(row)) return row.tagName !== "SETTING-COLOR";
  switch (row.tagName) {
    case "SETTING-SLIDER": {
      const range = row.querySelector("input[type=range]");
      return range !== null && nudgeRange(range, dir);
    }
    case "SETTING-SELECT": {
      const sel = row.querySelector("select");
      return sel !== null && cycleSelect(sel, dir);
    }
    case "SETTING-NUMBER": {
      const input = row.querySelector<HTMLInputElement>("input[type=number]");
      if (input === null) return false;
      const step = Number(input.step) > 0 ? Number(input.step) : 1;
      const min = input.min === "" ? -Infinity : Number(input.min);
      const max = input.max === "" ? Infinity : Number(input.max);
      const next = Math.min(
        max,
        Math.max(min, (Number(input.value) || 0) + dir * step),
      );
      if (next !== Number(input.value)) {
        input.value = String(next);
        fire(input, "input");
        fire(input, "change");
      }
      return true;
    }
    case "SETTING-TOGGLE": {
      const box = row.querySelector<HTMLInputElement>("input[type=checkbox]");
      if (box === null) return false;
      if (box.checked !== (dir === 1)) box.click();
      return true;
    }
    default:
      return false;
  }
}
