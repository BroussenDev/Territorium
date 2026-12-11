import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/client/Utils", () => ({
  translateText: (key: string, params?: Record<string, string>) =>
    params?.key ? `${key}:${params.key}` : key,
  formatKeyForDisplay: (code: string) => code.replace(/^Key/, ""),
  KEYBOARD_LAYOUT_READY_EVENT: "keyboard-layout-ready",
}));

const platform = vi.hoisted(() => ({ isTouch: false, isMac: false }));
vi.mock("../../src/client/Platform", () => ({ Platform: platform }));
vi.mock("../../src/client/sound/CuePlayer", () => ({
  audioControls: () => null,
}));
vi.mock("../../src/client/render/gl/GraphicsBenchmark", () => ({
  chipName: (renderer: string) => renderer,
  runGraphicsBenchmark: vi.fn(async () => ({
    fps: { low: 150, normal: 90, high: 48, ultra: 48 },
    recommended: "normal",
    renderer: "Test GPU",
    software: false,
  })),
}));

import {
  FIRST_LAUNCH_DONE_EVENT,
  FirstLaunchLanguage,
  openControllerSetup,
} from "../../src/client/components/FirstLaunchLanguage";
import { firstLaunchSteps } from "../../src/client/components/FirstLaunchSteps";
import { GamepadController } from "../../src/client/gamepad/GamepadController";
import { GamepadManager } from "../../src/client/gamepad/GamepadManager";
import {
  PadButton,
  cleanPadName,
} from "../../src/client/gamepad/GamepadMapping";
import {
  litButtons,
  padTesterSvg,
  updatePadTester,
} from "../../src/client/gamepad/PadTester";
import { UserSettings } from "../../src/core/game/UserSettings";

if (!customElements.get("first-launch-language")) {
  customElements.define("first-launch-language", FirstLaunchLanguage);
}

const base = { touch: false, padUsed: false, lastDevice: null } as const;

describe("firstLaunchSteps", () => {
  it("is the classic list with no pad", () => {
    expect(firstLaunchSteps(base)).toEqual([
      "language",
      "audio",
      "graphics",
      "keys",
      "ready",
    ]);
    expect(firstLaunchSteps({ ...base, touch: true })).toEqual([
      "language",
      "audio",
      "graphics",
      "ready",
    ]);
  });

  it("adds the controller step after graphics once a pad was used", () => {
    expect(
      firstLaunchSteps({ ...base, padUsed: true, lastDevice: "keyboard" }),
    ).toEqual(["language", "audio", "graphics", "controller", "keys", "ready"]);
  });

  it("skips the keys when the pad was the last device", () => {
    expect(
      firstLaunchSteps({ ...base, padUsed: true, lastDevice: "pad" }),
    ).toEqual(["language", "audio", "graphics", "controller", "ready"]);
  });

  it("keeps the keys for a keyboard player with an unused pad", () => {
    expect(firstLaunchSteps({ ...base, lastDevice: "keyboard" })).toEqual([
      "language",
      "audio",
      "graphics",
      "keys",
      "ready",
    ]);
  });

  it("never drops the step on screen", () => {
    expect(
      firstLaunchSteps({
        ...base,
        padUsed: true,
        lastDevice: "pad",
        current: "keys",
      }),
    ).toContain("keys");
  });

  it("is the one step alone when reopened from Settings", () => {
    expect(firstLaunchSteps({ ...base, only: "controller" })).toEqual([
      "controller",
    ]);
  });
});

describe("cleanPadName", () => {
  it("drops the browser's ids and suffixes", () => {
    expect(cleanPadName("Xbox 360 Controller (XInput STANDARD GAMEPAD)")).toBe(
      "Xbox 360 Controller",
    );
    expect(
      cleanPadName(
        "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)",
      ),
    ).toBe("Wireless Controller");
    expect(cleanPadName("045e-0b13-Xbox Wireless Controller")).toBe(
      "Xbox Wireless Controller",
    );
    expect(cleanPadName("")).toBe("");
  });
});

interface FakePad {
  connected: boolean;
  mapping: string;
  id: string;
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
}

function makePad(
  id = "Xbox 360 Controller (XInput STANDARD GAMEPAD)",
): FakePad {
  return {
    connected: true,
    mapping: "standard",
    id,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0, 0, 0],
  };
}

function hold(pad: FakePad, button: number, down = true) {
  pad.buttons[button] = { pressed: down, value: down ? 1 : 0 };
}

describe("pad tester", () => {
  function frameWith(down: number[], lt = 0) {
    const f = new GamepadManager({ getPads: () => null }).frame;
    for (const b of down) f.down[b] = 1;
    f.lt = lt;
    return f;
  }

  it("lights the pressed buttons and nothing else", () => {
    const root = document.createElement("div");
    root.innerHTML = padTesterSvg("xbox");
    updatePadTester(root, frameWith([PadButton.South, PadButton.Left]));
    expect(litButtons(root).sort()).toEqual([PadButton.South, PadButton.Left]);
    updatePadTester(root, frameWith([]));
    expect(litButtons(root)).toEqual([]);
  });

  it("lights a trigger from its analog value and moves the sticks", () => {
    const root = document.createElement("div");
    root.innerHTML = padTesterSvg("playstation", { smooth: true });
    const f = frameWith([], 0.4);
    f.leftX = 1;
    f.leftY = 0;
    updatePadTester(root, f);
    expect(litButtons(root)).toContain(PadButton.LT);
    // A pushed stick lights up too.
    expect(litButtons(root)).toContain(PadButton.L3);
    const knob = root.querySelector<SVGElement>('[data-pad-stick="left"]')!;
    expect(knob.style.transform).toContain("9.0px");
    expect(knob.getAttribute("style")).toContain("transition");
  });

  it("draws plain letters for Xbox and shapes for PlayStation", () => {
    expect(padTesterSvg("xbox")).toContain(">A</text>");
    expect(padTesterSvg("playstation")).not.toContain(">A</text>");
    expect(padTesterSvg("xbox", { smooth: false })).not.toContain("transition");
  });
});

// ---- the overlay, driven by a simulated pad ----

const LANGUAGES = [
  ["en", "English"],
  ["ar", "Arabic"],
  ["de", "German"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["it", "Italian"],
  ["ja", "Japanese"],
  ["nl", "Dutch"],
  ["pl", "Polish"],
].map(([code, en]) => ({ code, native: en, en, svg: code }));

let nowMs = 0;
let queued: ((t: number) => void) | null = null;
let pad: FakePad;
let controller: GamepadController;
let settings: UserSettings;

function frame(dt = 16) {
  nowMs += dt;
  const cb = queued;
  queued = null;
  cb?.(nowMs);
}

/** One press and release of a pad button, two frames. */
function tap(button: number) {
  hold(pad, button);
  frame();
  hold(pad, button, false);
  frame();
}

// Lays the dialog out so the navigator sees it: languages in a 3-column grid,
// Back and Continue along the bottom.
function layout() {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const el = this as HTMLElement;
    const rect = (l: number, t: number, w: number, h: number) =>
      ({
        left: l,
        top: t,
        right: l + w,
        bottom: t + h,
        width: w,
        height: h,
        x: l,
        y: t,
        toJSON() {},
      }) as DOMRect;
    if (el.dataset?.lang !== undefined) {
      const i = [...document.querySelectorAll("[data-lang]")].indexOf(el);
      return rect((i % 3) * 200, Math.floor(i / 3) * 60, 180, 50);
    }
    if (el.hasAttribute?.("data-first-launch-back")) {
      return rect(200, 600, 150, 40);
    }
    if (el.hasAttribute?.("data-first-launch-continue")) {
      return rect(400, 600, 200, 40);
    }
    if (el.matches?.("[data-gamepad-modal]")) return rect(0, 0, 1000, 700);
    if (el.matches?.("setting-slider, setting-select, setting-toggle")) {
      const i = [
        ...document.querySelectorAll(
          "setting-slider, setting-select, setting-toggle",
        ),
      ].indexOf(el);
      return rect(0, 100 + i * 90, 400, 80);
    }
    return rect(0, 0, 0, 0);
  };
}

async function open(
  opts: { suggested?: string | null; only?: "controller" } = {},
) {
  const picker = document.createElement(
    "first-launch-language",
  ) as FirstLaunchLanguage;
  picker.languages = LANGUAGES;
  picker.suggested = opts.suggested ?? null;
  picker.padController = controller;
  if (opts.only) picker.only = opts.only;
  document.body.appendChild(picker);
  await picker.updateComplete;
  return picker;
}

const focused = (picker: HTMLElement) =>
  picker.querySelector("[data-gamepad-focus]");
const focusedLang = (picker: HTMLElement) =>
  (focused(picker) as HTMLElement | null)?.dataset.lang;

async function settle(picker: FirstLaunchLanguage) {
  await picker.updateComplete;
  await new Promise((r) => setTimeout(r));
}

// Wakes the pad: the first press only activates it.
function wake() {
  tap(PadButton.Down);
}

beforeEach(() => {
  localStorage.clear();
  platform.isTouch = false;
  nowMs = 0;
  queued = null;
  pad = makePad();
  settings = new UserSettings();
  const manager = new GamepadManager({
    getPads: () => [pad as unknown as Gamepad],
    raf: (cb) => {
      queued = cb;
      return 1;
    },
    caf: () => {
      queued = null;
    },
    now: () => nowMs,
    isVisible: () => true,
  });
  controller = new GamepadController(settings, manager);
  controller.start();
  layout();
});

afterEach(() => {
  controller.stop();
  document.body.innerHTML = "";
  delete (window as { openfrontDesktop?: unknown }).openfrontDesktop;
  vi.restoreAllMocks();
});

describe("first launch with a pad alone", () => {
  it("is a top layer the navigator recognises", async () => {
    const picker = await open();
    expect(picker.querySelector("[data-gamepad-modal]")).not.toBeNull();
  });

  it("walks the language grid in two dimensions and picks with A", async () => {
    const picker = await open();
    frame();
    wake();
    // The ring starts on the first language (English).
    expect(focusedLang(picker)).toBe("en");
    tap(PadButton.Right);
    expect(focusedLang(picker)).toBe("ar");
    tap(PadButton.Down);
    expect(focusedLang(picker)).toBe("de");
    tap(PadButton.Left);
    expect(focusedLang(picker)).toBe("fr");
    tap(PadButton.Up);
    expect(focusedLang(picker)).toBe("en");
    tap(PadButton.Down);
    tap(PadButton.Down);
    tap(PadButton.Right);
    expect(focusedLang(picker)).toBe("pl");
    const chosen: string[] = [];
    const listen = (e: Event) =>
      chosen.push((e as CustomEvent).detail.lang as string);
    window.addEventListener("language-selected", listen);
    try {
      tap(PadButton.South);
      await picker.updateComplete;
      expect(chosen).toEqual(["pl"]);
    } finally {
      window.removeEventListener("language-selected", listen);
    }
  });

  it("reaches Continue and Back with the pad, A pressing them", async () => {
    const picker = await open();
    frame();
    wake();
    // Down the three rows, then onto the buttons.
    for (let i = 0; i < 3; i++) tap(PadButton.Down);
    if (
      !(focused(picker) as HTMLElement).hasAttribute(
        "data-first-launch-continue",
      )
    ) {
      tap(PadButton.Right);
    }
    expect(
      (focused(picker) as HTMLElement).hasAttribute(
        "data-first-launch-continue",
      ),
    ).toBe(true);
    tap(PadButton.South);
    await settle(picker);
    expect(picker.querySelector("[data-first-launch-audio]")).not.toBeNull();
    // The ring stays on Continue for the next step; Back is to its left.
    tap(PadButton.Left);
    expect(
      (focused(picker) as HTMLElement).hasAttribute("data-first-launch-back"),
    ).toBe(true);
    tap(PadButton.South);
    await settle(picker);
    expect(picker.querySelector("[data-lang]")).not.toBeNull();
  });

  it("B skips the first step, then goes back one step", async () => {
    const picker = await open();
    frame();
    wake();
    tap(PadButton.East);
    await settle(picker);
    expect(picker.querySelector("[data-first-launch-audio]")).not.toBeNull();
    tap(PadButton.East);
    await settle(picker);
    expect(picker.querySelector("[data-lang]")).not.toBeNull();
  });

  it("LB and RB move between the steps", async () => {
    const picker = await open();
    frame();
    wake();
    tap(PadButton.RB);
    await settle(picker);
    expect(picker.querySelector("[data-first-launch-audio]")).not.toBeNull();
    tap(PadButton.RB);
    await settle(picker);
    expect(picker.querySelector("[data-graphics-check]")).not.toBeNull();
    tap(PadButton.LB);
    await settle(picker);
    expect(picker.querySelector("[data-first-launch-audio]")).not.toBeNull();
  });
});

describe("the controller step", () => {
  async function toController(picker: FirstLaunchLanguage) {
    for (let i = 0; i < 3; i++) {
      tap(PadButton.RB);
      await settle(picker);
    }
  }

  it("appears after graphics once the pad is used, and skips the keys", async () => {
    const picker = await open();
    frame();
    wake();
    await toController(picker);
    expect(
      picker.querySelector("[data-first-launch-controller]"),
    ).not.toBeNull();
    expect(picker.querySelector("[data-pad-name]")!.textContent).toContain(
      "first_launch.controller_detected",
    );
    tap(PadButton.RB);
    await settle(picker);
    // The pad was the last device: no keys step.
    expect(picker.querySelector("[data-first-launch-keys]")).toBeNull();
    expect(picker.querySelector("[data-first-launch-ready]")).not.toBeNull();
  });

  it("is absent, and the keys stay, when the pad was only plugged in", async () => {
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () => [pad],
    });
    try {
      const picker = await open();
      // Never pressed: no frame ran.
      for (let i = 0; i < 3; i++) {
        picker
          .querySelector<HTMLElement>("[data-first-launch-continue]")!
          .click();
        await settle(picker);
      }
      expect(picker.querySelector("[data-first-launch-keys]")).not.toBeNull();
      expect(picker.querySelector("[data-first-launch-controller]")).toBeNull();
    } finally {
      delete (navigator as { getGamepads?: unknown }).getGamepads;
    }
  });

  it("keeps the keys for a keyboard player who tried the pad", async () => {
    const picker = await open();
    frame();
    wake();
    await toController(picker);
    (picker as unknown as { onKeyboardUsed(e: object): void }).onKeyboardUsed({
      isTrusted: true,
    });
    picker.querySelector<HTMLElement>("[data-first-launch-continue]")!.click();
    await settle(picker);
    expect(picker.querySelector("[data-first-launch-keys]")).not.toBeNull();
  });

  it("lights the tester as the pad is pressed", async () => {
    const picker = await open();
    frame();
    wake();
    await toController(picker);
    hold(pad, PadButton.North);
    pad.axes = [0, 0, 0.9, 0];
    frame();
    const lit = litButtons(picker);
    expect(lit).toContain(PadButton.North);
    expect(lit).toContain(PadButton.R3);
    expect(lit).not.toContain(PadButton.South);
  });

  it("previews the glyph kind: the pad, the setting, then the app", async () => {
    pad = makePad("054c-09cc-Wireless Controller");
    const picker = await open();
    frame();
    wake();
    await toController(picker);
    const preview = () =>
      picker.querySelector("[data-pad-preview]")!.textContent;
    expect(preview()).toContain("user_setting.controller_icons_playstation");
    settings.setGamepadButtonIcons("xbox");
    picker.requestUpdate();
    await settle(picker);
    expect(preview()).toContain("user_setting.controller_icons_xbox");
    // Steam reports an Xbox pad while Auto is on.
    settings.setGamepadButtonIcons("auto");
    (window as { openfrontDesktop?: unknown }).openfrontDesktop = {
      input: { padType: async () => "xbox" },
    };
    (picker as unknown as { pollBridge(): Promise<void> }).pollBridge();
    await vi.waitFor(() =>
      expect(preview()).toContain("user_setting.controller_icons_xbox"),
    );
  });

  it("writes the same settings the Settings screen edits", async () => {
    const picker = await open();
    frame();
    wake();
    await toController(picker);
    const send = (id: string, detail: unknown) =>
      picker
        .querySelector(`#${id}`)!
        .dispatchEvent(new CustomEvent("change", { detail }));
    send("first-launch-cursor-speed", { value: 150 });
    send("first-launch-dead-zone", { value: 30 });
    send("first-launch-button-icons", { value: "playstation" });
    expect(settings.gamepadCursorSpeed()).toBeCloseTo(1.5);
    expect(settings.gamepadDeadZone()).toBeCloseTo(0.3);
    expect(settings.gamepadButtonIcons()).toBe("playstation");
    expect(settings.gamepadVibration()).toBe(true);
    picker
      .querySelector("#first-launch-vibration")!
      .dispatchEvent(new Event("change", { bubbles: true }));
    expect(settings.gamepadVibration()).toBe(false);
  });

  it("lists the main bindings", async () => {
    const picker = await open();
    frame();
    wake();
    await toController(picker);
    expect(
      picker.querySelectorAll("[data-pad-controls] li").length,
    ).toBeGreaterThanOrEqual(7);
  });
});

describe("controller setup reopened from Settings", () => {
  it("shows that step alone and closes on Done, touching nothing else", async () => {
    settings.setAudioVolume("master", 1);
    const done = vi.fn();
    window.addEventListener(FIRST_LAUNCH_DONE_EVENT, done);
    try {
      const overlay = openControllerSetup();
      await overlay.updateComplete;
      expect(
        overlay.querySelector("[data-first-launch-controller]"),
      ).not.toBeNull();
      expect(overlay.querySelector("[data-first-launch-back]")).toBeNull();
      expect(settings.audioVolume("master")).toBe(1);
      overlay
        .querySelector<HTMLElement>("[data-first-launch-continue]")!
        .click();
      expect(document.querySelector("first-launch-language")).toBeNull();
      expect(done).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(FIRST_LAUNCH_DONE_EVENT, done);
    }
  });

  it("closes on B without closing the page below", async () => {
    const overlay = openControllerSetup();
    await overlay.updateComplete;
    const below = vi.fn();
    window.addEventListener("keydown", below);
    try {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", cancelable: true }),
      );
      expect(document.querySelector("first-launch-language")).toBeNull();
      expect(below).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", below);
    }
  });
});
