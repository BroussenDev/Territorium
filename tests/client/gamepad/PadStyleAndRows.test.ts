import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FocusNavigator } from "../../../src/client/gamepad/FocusNavigator";
import { GamepadController } from "../../../src/client/gamepad/GamepadController";
import { GamepadHints } from "../../../src/client/gamepad/GamepadHints";
import { GamepadManager } from "../../../src/client/gamepad/GamepadManager";
import {
  PadButton,
  chooseGlyphStyle,
  padStyleFromBridge,
  padStyleFromId,
  parseBridgePadType,
} from "../../../src/client/gamepad/GamepadMapping";
import {
  hasKeyboardBridge,
  hideSteamKeyboard,
  keyboardKindFor,
  queryBridgePadType,
  showSteamKeyboard,
} from "../../../src/client/gamepad/PadBridge";
import { UserSettings } from "../../../src/core/game/UserSettings";

function rect(el: Element, left: number, top: number, w = 300, h = 40) {
  el.getBoundingClientRect = () =>
    ({
      left,
      top,
      right: left + w,
      bottom: top + h,
      width: w,
      height: h,
      x: left,
      y: top,
      toJSON() {},
    }) as DOMRect;
}

function setBridge(input: unknown) {
  (window as any).openfrontDesktop =
    input === undefined ? undefined : { input };
}

afterEach(() => {
  delete (window as any).openfrontDesktop;
});

describe("glyph style choice", () => {
  const SONY = "054c-0ce6-Wireless Controller (STANDARD GAMEPAD Vendor: 054c)";
  const XBOX =
    "Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)";

  it("detects PlayStation pads from the id", () => {
    expect(padStyleFromId(SONY)).toBe("playstation");
    expect(padStyleFromId("DualSense Wireless Controller")).toBe("playstation");
    expect(padStyleFromId("PS4 DualShock")).toBe("playstation");
    expect(padStyleFromId("PlayStation(R)3 Controller")).toBe("playstation");
    expect(padStyleFromId(XBOX)).toBe("xbox");
    expect(padStyleFromId("")).toBe("xbox");
  });

  it("the user's choice wins over everything", () => {
    expect(chooseGlyphStyle("xbox", "playstation", SONY)).toBe("xbox");
    expect(chooseGlyphStyle("playstation", "xbox", XBOX)).toBe("playstation");
  });

  it("Auto follows the desktop app when there is one", () => {
    expect(chooseGlyphStyle("auto", "playstation", XBOX)).toBe("playstation");
    for (const t of ["xbox", "switch", "deck"] as const) {
      expect(chooseGlyphStyle("auto", t, SONY)).toBe("xbox");
    }
  });

  it("Auto reads the pad id when the app cannot tell which pad it is", () => {
    expect(chooseGlyphStyle("auto", "unknown", SONY)).toBe("playstation");
    expect(chooseGlyphStyle("auto", "unknown", XBOX)).toBe("xbox");
  });

  it("Auto falls back to the pad id without a bridge", () => {
    expect(chooseGlyphStyle("auto", null, SONY)).toBe("playstation");
    expect(chooseGlyphStyle("auto", null, XBOX)).toBe("xbox");
  });

  it("maps and validates the bridge's pad type", () => {
    expect(padStyleFromBridge("playstation")).toBe("playstation");
    expect(padStyleFromBridge("deck")).toBe("xbox");
    expect(parseBridgePadType("playstation")).toBe("playstation");
    expect(parseBridgePadType("switch")).toBe("switch");
    expect(parseBridgePadType("toaster")).toBe("unknown");
    expect(parseBridgePadType(42)).toBe("unknown");
    expect(parseBridgePadType(undefined)).toBe("unknown");
  });
});

describe("button icons setting", () => {
  beforeEach(() => {
    localStorage.clear();
    new UserSettings().setGamepadButtonIcons("auto");
  });

  it("defaults to auto, persists, and ignores junk", () => {
    const s = new UserSettings();
    expect(s.gamepadButtonIcons()).toBe("auto");
    s.setGamepadButtonIcons("playstation");
    expect(new UserSettings().gamepadButtonIcons()).toBe("playstation");
    s.setGamepadButtonIcons("xbox");
    expect(new UserSettings().gamepadButtonIcons()).toBe("xbox");
    s.setGamepadButtonIcons("auto");
    expect(new UserSettings().gamepadButtonIcons()).toBe("auto");
  });
});

describe("desktop bridge", () => {
  it("reads the pad type, tolerating a missing or broken bridge", async () => {
    expect(await queryBridgePadType()).toBeNull();
    setBridge({});
    expect(await queryBridgePadType()).toBeNull();
    setBridge({ padType: async () => "playstation" });
    expect(await queryBridgePadType()).toBe("playstation");
    setBridge({ padType: async () => "weird" });
    expect(await queryBridgePadType()).toBe("unknown");
    setBridge({
      padType: async () => {
        throw new Error("no");
      },
    });
    expect(await queryBridgePadType()).toBeNull();
  });

  it("shows and hides the keyboard through the bridge", () => {
    const showKeyboard = vi.fn(async () => true);
    const hideKeyboard = vi.fn(async () => true);
    setBridge({ showKeyboard, hideKeyboard });
    expect(hasKeyboardBridge()).toBe(true);
    const input = document.createElement("input");
    rect(input, 20, 30, 200, 40);
    expect(showSteamKeyboard(input)).toBe(true);
    expect(showKeyboard).toHaveBeenCalledWith({
      x: 20,
      y: 30,
      width: 200,
      height: 40,
      kind: "text",
    });
    hideSteamKeyboard();
    expect(hideKeyboard).toHaveBeenCalledTimes(1);
  });

  it("does nothing without the bridge", () => {
    const input = document.createElement("input");
    expect(hasKeyboardBridge()).toBe(false);
    expect(showSteamKeyboard(input)).toBe(false);
    expect(() => hideSteamKeyboard()).not.toThrow();
  });

  it("picks the keyboard layout from the field", () => {
    const f = (type: string) => {
      const i = document.createElement("input");
      i.type = type;
      return keyboardKindFor(i);
    };
    expect(f("text")).toBe("text");
    expect(f("password")).toBe("text");
    expect(f("email")).toBe("email");
    expect(f("number")).toBe("numeric");
    expect(keyboardKindFor(document.createElement("textarea"))).toBe(
      "multiline",
    );
  });
});

describe("settings rows with the pad", () => {
  let nav: FocusNavigator;

  function row(tag: string, inner: HTMLElement, top: number): HTMLElement {
    const host = document.createElement(tag);
    host.appendChild(inner);
    rect(host, 10, top, 400, 60);
    rect(inner, 20, top + 10, 40, 20);
    document.body.appendChild(host);
    return host;
  }

  beforeEach(() => {
    document.body.innerHTML = "";
    nav = new FocusNavigator();
  });

  it("every row is one focus stop, including a toggle's invisible checkbox", () => {
    const box = document.createElement("input");
    box.type = "checkbox";
    const toggle = row("setting-toggle", box, 10);
    rect(box, 0, 0, 0, 0); // opacity-0 w-0 h-0, like the real component
    const sel = document.createElement("select");
    sel.append(new Option("a", "a"), new Option("b", "b"));
    const select = row("setting-select", sel, 90);
    const range = document.createElement("input");
    range.type = "range";
    const slider = row("setting-slider", range, 170);
    nav.move("down");
    expect(toggle.hasAttribute("data-gamepad-focus")).toBe(true);
    nav.move("down");
    expect(select.hasAttribute("data-gamepad-focus")).toBe(true);
    expect(sel.hasAttribute("data-gamepad-focus")).toBe(false);
    nav.move("down");
    expect(slider.hasAttribute("data-gamepad-focus")).toBe(true);
    nav.move("up");
    expect(select.hasAttribute("data-gamepad-focus")).toBe(true);
  });

  it("A flips a toggle; left and right set it off and on", () => {
    const box = document.createElement("input");
    box.type = "checkbox";
    const onChange = vi.fn();
    box.addEventListener("change", onChange);
    row("setting-toggle", box, 10);
    nav.move("down");
    nav.activate();
    expect(box.checked).toBe(true);
    nav.move("right");
    expect(box.checked).toBe(true);
    nav.move("left");
    expect(box.checked).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("A and left/right cycle a select and report the change", () => {
    const sel = document.createElement("select");
    sel.append(
      new Option("a", "a"),
      new Option("b", "b"),
      new Option("c", "c"),
    );
    const values: string[] = [];
    sel.addEventListener("change", () => values.push(sel.value));
    row("setting-select", sel, 10);
    nav.move("down");
    nav.activate();
    nav.move("right");
    nav.move("right"); // wraps to a
    nav.move("left"); // back to c
    expect(values).toEqual(["b", "c", "a", "c"]);
  });

  it("left and right slide a slider and a number", () => {
    const range = document.createElement("input");
    range.type = "range";
    range.min = "0";
    range.max = "100";
    range.value = "50";
    range.step = "5";
    const onInput = vi.fn();
    range.addEventListener("input", onInput);
    row("setting-slider", range, 10);
    const num = document.createElement("input");
    num.type = "number";
    num.min = "0";
    num.max = "3";
    num.value = "3";
    const number = row("setting-number", num, 90);
    nav.move("down");
    nav.move("right");
    expect(Number(range.value)).toBeGreaterThan(50);
    expect(onInput).toHaveBeenCalled();
    nav.move("left");
    nav.move("left");
    expect(Number(range.value)).toBeLessThan(50);
    nav.move("down");
    expect(number.hasAttribute("data-gamepad-focus")).toBe(true);
    nav.move("right");
    expect(num.value).toBe("3"); // clamped
    nav.move("left");
    expect(num.value).toBe("2");
  });

  it("skips a disabled row", () => {
    const box = document.createElement("input");
    box.type = "checkbox";
    const off = row("setting-toggle", box, 10);
    off.setAttribute("disabled", "");
    (off as any).disabled = true;
    const b = document.createElement("button");
    rect(b, 10, 100);
    document.body.appendChild(b);
    nav.move("down");
    expect(b.hasAttribute("data-gamepad-focus")).toBe(true);
  });

  it("A on a keybind's key button shows a hint instead of waiting for a key", () => {
    const host = document.createElement("setting-keybind");
    const key = document.createElement("div");
    key.setAttribute("role", "button");
    key.tabIndex = 0;
    const click = vi.fn();
    key.addEventListener("click", click);
    host.appendChild(key);
    rect(key, 10, 10);
    document.body.appendChild(host);
    const notice = vi.fn();
    nav.onNotice = notice;
    nav.move("down");
    expect(key.hasAttribute("data-gamepad-focus")).toBe(true);
    nav.activate();
    expect(click).not.toHaveBeenCalled();
    expect(notice).toHaveBeenCalledWith("gamepad.keybind_hint");
  });
});

describe("hints notice", () => {
  it("shows a short message and clears it", () => {
    vi.useFakeTimers();
    document.body.innerHTML = "";
    const hints = new GamepadHints();
    hints.notice("hello");
    const el = document.querySelector("[data-gamepad-notice]") as HTMLElement;
    expect(el.textContent).toBe("hello");
    expect(el.style.display).toBe("block");
    vi.advanceTimersByTime(4000);
    expect(el.style.display).toBe("none");
    hints.destroy();
    vi.useRealTimers();
  });
});

interface FakePad {
  connected: boolean;
  mapping: string;
  id: string;
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
}

function harness(id: string) {
  const pad: FakePad = {
    connected: true,
    mapping: "standard",
    id,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0, 0, 0],
  };
  let queued: ((t: number) => void) | null = null;
  let now = 0;
  const manager = new GamepadManager({
    getPads: () => [pad] as unknown as Gamepad[],
    raf: (cb) => {
      queued = cb;
      return 1;
    },
    caf: () => {
      queued = null;
    },
    now: () => now,
    isVisible: () => true,
  });
  return {
    pad,
    manager,
    step(dt = 16) {
      now += dt;
      const cb = queued;
      queued = null;
      cb?.(now);
    },
    tap(button: number) {
      pad.buttons[button] = { pressed: true, value: 1 };
      this.step();
      pad.buttons[button] = { pressed: false, value: 0 };
      this.step();
    },
  };
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe("controller: glyphs and Steam keyboard", () => {
  let controller: GamepadController;

  beforeEach(() => {
    localStorage.clear();
    // UserSettings caches values across instances.
    new UserSettings().setGamepadButtonIcons("auto");
    document.body.innerHTML = "";
  });
  afterEach(() => controller?.stop());

  it("draws PlayStation glyphs when the app says the pad is a PlayStation one", async () => {
    setBridge({ padType: vi.fn(async () => "playstation") });
    const h = harness("Xbox 360 Controller (STANDARD GAMEPAD)");
    controller = new GamepadController(new UserSettings(), h.manager);
    controller.start();
    h.tap(PadButton.East);
    await flush();
    expect(controller.glyphStyle()).toBe("playstation");
    expect(
      (document.querySelector("[data-gamepad-hints]") as HTMLElement).innerHTML,
    ).toContain("M7.5 7.5 L16.5 16.5");
  });

  it("the setting overrides the app, and a missing bridge falls back to the id", async () => {
    const h = harness("054c-0ce6-Wireless Controller");
    controller = new GamepadController(new UserSettings(), h.manager);
    controller.start();
    h.tap(PadButton.East);
    await flush();
    expect(controller.glyphStyle()).toBe("playstation");
    new UserSettings().setGamepadButtonIcons("xbox");
    h.step(600);
    expect(controller.glyphStyle()).toBe("xbox");
  });

  it("A on a text field opens Steam's keyboard; B, Enter and leaving the pad close it", async () => {
    const showKeyboard = vi.fn(async (_rect: unknown) => true);
    const hideKeyboard = vi.fn(async () => true);
    setBridge({ showKeyboard, hideKeyboard });
    const input = document.createElement("input");
    input.type = "text";
    rect(input, 40, 50, 200, 30);
    document.body.appendChild(input);
    const h = harness("Xbox 360 Controller (STANDARD GAMEPAD)");
    controller = new GamepadController(new UserSettings(), h.manager);
    controller.start();
    h.tap(PadButton.East); // wakes the pad; focus lands on the field
    h.tap(PadButton.South);
    expect(document.activeElement).toBe(input);
    expect(showKeyboard).toHaveBeenCalledTimes(1);
    expect(showKeyboard.mock.calls[0][0]).toMatchObject({
      x: 40,
      y: 50,
      width: 200,
      height: 30,
    });

    // Typed characters (Steam sends real key events) keep the pad active.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(controller.isPadActive()).toBe(true);

    // B leaves the field and hides the keyboard.
    h.tap(PadButton.East);
    expect(hideKeyboard).toHaveBeenCalledTimes(1);

    // Open again, then Enter ("Done").
    h.tap(PadButton.South);
    expect(showKeyboard).toHaveBeenCalledTimes(2);
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    expect(hideKeyboard).toHaveBeenCalledTimes(2);

    // And when the pad stops being the active device.
    h.tap(PadButton.South);
    expect(showKeyboard).toHaveBeenCalledTimes(3);
    controller.noteOtherDeviceUsed();
    expect(hideKeyboard).toHaveBeenCalledTimes(3);
  });

  it("A on a text field just focuses it without the bridge", () => {
    const input = document.createElement("input");
    rect(input, 40, 50, 200, 30);
    document.body.appendChild(input);
    const h = harness("Xbox 360 Controller (STANDARD GAMEPAD)");
    controller = new GamepadController(new UserSettings(), h.manager);
    controller.start();
    h.tap(PadButton.East);
    h.tap(PadButton.South);
    expect(document.activeElement).toBe(input);
  });
});
