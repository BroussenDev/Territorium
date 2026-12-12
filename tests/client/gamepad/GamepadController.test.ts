import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FocusNavigator } from "../../../src/client/gamepad/FocusNavigator";
import {
  GamepadController,
  type GameBindings,
} from "../../../src/client/gamepad/GamepadController";
import {
  GAME_HINTS_MS,
  GamepadHints,
} from "../../../src/client/gamepad/GamepadHints";
import {
  GamepadManager,
  isUsablePad,
} from "../../../src/client/gamepad/GamepadManager";
import { PadButton } from "../../../src/client/gamepad/GamepadMapping";
import { UserSettings } from "../../../src/core/game/UserSettings";

interface FakePad {
  connected: boolean;
  mapping: string;
  id: string;
  buttons: { pressed: boolean; value: number }[];
  axes: number[];
}

function makePad(id = "Xbox 360 Controller (STANDARD GAMEPAD)"): FakePad {
  return {
    connected: true,
    mapping: "standard",
    id,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    axes: [0, 0, 0, 0],
  };
}

function press(pad: FakePad, button: number, down = true) {
  pad.buttons[button] = { pressed: down, value: down ? 1 : 0 };
}

/** A manager driven by hand: each step() is one animation frame. */
function harness(pad: FakePad | null) {
  const pads: (FakePad | null)[] = [pad];
  let queued: ((t: number) => void) | null = null;
  let now = 0;
  const manager = new GamepadManager({
    getPads: () => pads as unknown as Gamepad[],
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
    manager,
    pads,
    step(dt = 16) {
      now += dt;
      const cb = queued;
      queued = null;
      cb?.(now);
    },
    hasLoop: () => queued !== null,
  };
}

function bindings(canvas: HTMLElement): Record<string, any> {
  return {
    canvas,
    pan: vi.fn(),
    zoom: vi.fn(),
    changeAttackRatio: vi.fn(),
    attackRatioIncrement: () => 10,
    showBuildMenu: vi.fn(),
    showEmojiMenu: vi.fn(),
    centerCamera: vi.fn(),
    toggleGameMenu: vi.fn(),
    boatAttack: vi.fn(),
    setAlternateView: vi.fn(),
    padDisconnected: vi.fn(),
  } as any;
}

function rect(el: Element, left: number, top: number, w = 100, h = 40) {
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

describe("GamepadManager", () => {
  it("does not poll without a pad", () => {
    const h = harness(null);
    h.manager.setEnabled(true);
    h.manager.start();
    expect(h.hasLoop()).toBe(false);
    h.manager.stop();
  });

  it("polls while a pad is connected and stops when disabled", () => {
    const pad = makePad();
    const h = harness(pad);
    h.manager.setEnabled(true);
    h.manager.start();
    expect(h.hasLoop()).toBe(true);
    h.manager.setEnabled(false);
    expect(h.hasLoop()).toBe(false);
    h.manager.stop();
  });

  it("detects press and release edges and reuses one frame object", () => {
    const pad = makePad();
    const h = harness(pad);
    const frames: unknown[] = [];
    const edges: number[] = [];
    h.manager.onFrame = (f) => {
      frames.push(f);
      edges.push(f.pressed[PadButton.South] * 2 + f.released[PadButton.South]);
    };
    h.manager.setEnabled(true);
    h.manager.start();
    h.step();
    press(pad, PadButton.South);
    h.step();
    h.step();
    press(pad, PadButton.South, false);
    h.step();
    expect(edges).toEqual([0, 2, 0, 1]);
    expect(new Set(frames).size).toBe(1);
    h.manager.stop();
  });

  it("flags a stick push as activity and picks the glyph style", () => {
    const pad = makePad("Wireless Controller (STANDARD GAMEPAD Vendor: 054c)");
    const h = harness(pad);
    let activity = false;
    h.manager.onFrame = (f) => {
      activity = f.activity;
    };
    h.manager.setEnabled(true);
    h.manager.start();
    h.step();
    expect(activity).toBe(false);
    pad.axes = [0, 0, 0.8, 0];
    h.step();
    expect(activity).toBe(true);
    expect(h.manager.frame.style).toBe("playstation");
    h.manager.stop();
  });

  it("ignores pads without the standard layout", () => {
    const odd = { ...makePad(), mapping: "", buttons: [], axes: [] };
    expect(isUsablePad(odd as unknown as Gamepad)).toBe(false);
    expect(isUsablePad(makePad() as unknown as Gamepad)).toBe(true);
  });
});

describe("GamepadController in a match", () => {
  let canvas: HTMLElement;
  let game: ReturnType<typeof bindings>;
  let pad: FakePad;
  let h: ReturnType<typeof harness>;
  let controller: GamepadController;
  let detach: () => void;

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = "";
    canvas = document.createElement("div");
    document.body.appendChild(canvas);
    document.elementFromPoint = () => canvas;
    pad = makePad();
    h = harness(pad);
    controller = new GamepadController(new UserSettings(), h.manager);
    controller.start();
    game = bindings(canvas);
    detach = controller.attachGame(game as GameBindings);
  });

  afterEach(() => {
    controller.stop();
    delete (document as any).elementFromPoint;
  });

  function activate() {
    press(pad, PadButton.North);
    h.step();
    press(pad, PadButton.North, false);
    h.step();
  }

  it("the first pad input only switches to the pad", () => {
    const seen: string[] = [];
    window.addEventListener("keydown", (e) => seen.push(e.code));
    expect(controller.isPadActive()).toBe(false);
    press(pad, PadButton.East);
    h.step();
    expect(controller.isPadActive()).toBe(true);
    expect(seen).toEqual([]);
    expect(document.body.getAttribute("data-input-mode")).toBe("gamepad");
  });

  it("shows the cursor and the hint strip while the pad is active", () => {
    activate();
    expect(controller.cursor.isShown()).toBe(true);
    expect(document.querySelector("[data-gamepad-hints]")).not.toBeNull();
    expect(
      (document.querySelector("[data-gamepad-hints]") as HTMLElement).style
        .display,
    ).toBe("flex");
  });

  it("moves the cursor with the right stick and tells the page", () => {
    activate();
    const moves: string[] = [];
    window.addEventListener("mousemove", () => moves.push("m"));
    const before = { ...controller.cursor.pos };
    pad.axes = [0, 0, 1, 0];
    h.step(16);
    expect(controller.cursor.pos.x).toBeGreaterThan(before.x);
    expect(moves.length).toBeGreaterThan(0);
  });

  it("A clicks the map with pointer events on the canvas", () => {
    activate();
    const seen: string[] = [];
    canvas.addEventListener("pointerdown", () => seen.push("down"));
    window.addEventListener("pointerup", () => seen.push("up"));
    press(pad, PadButton.South);
    h.step();
    expect(seen).toEqual(["down", "up"]);
  });

  it("A over a HUD element clicks that element", () => {
    activate();
    const hud = document.createElement("button");
    document.body.appendChild(hud);
    document.elementFromPoint = () => hud;
    const click = vi.fn();
    hud.addEventListener("click", click);
    press(pad, PadButton.South);
    h.step();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("B sends Escape like the keyboard", () => {
    activate();
    const seen: string[] = [];
    window.addEventListener("keydown", (e) => seen.push(e.code));
    press(pad, PadButton.East);
    h.step();
    expect(seen).toContain("Escape");
  });

  it("X opens the build menu and the game menu key opens the menu", () => {
    activate();
    press(pad, PadButton.West);
    h.step();
    expect(game.showBuildMenu).toHaveBeenCalledTimes(1);
    press(pad, PadButton.Start);
    h.step();
    expect(game.toggleGameMenu).toHaveBeenCalledTimes(1);
  });

  it("Y raises a contextmenu event on the canvas", () => {
    activate();
    const menu = vi.fn();
    canvas.addEventListener("contextmenu", menu);
    press(pad, PadButton.North);
    h.step();
    expect(menu).toHaveBeenCalledTimes(1);
  });

  it("D-pad up/down change the attack ratio and repeat while held", () => {
    activate();
    press(pad, PadButton.Up);
    h.step();
    expect(game.changeAttackRatio).toHaveBeenLastCalledWith(10);
    for (let i = 0; i < 3; i++) h.step(100);
    expect(game.changeAttackRatio).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) h.step(100);
    expect(game.changeAttackRatio.mock.calls.length).toBeGreaterThan(2);
    press(pad, PadButton.Up, false);
    press(pad, PadButton.Down);
    h.step();
    expect(game.changeAttackRatio).toHaveBeenLastCalledWith(-10);
  });

  it("the left stick pans and triggers zoom around the cursor", () => {
    activate();
    pad.axes = [1, 0, 0, 0];
    h.step();
    expect(game.pan).toHaveBeenCalled();
    const [dx] = game.pan.mock.calls[0];
    expect(dx).toBeLessThan(0);
    pad.axes = [0, 0, 0, 0];
    pad.buttons[PadButton.RT] = { pressed: true, value: 1 };
    h.step();
    expect(game.zoom.mock.calls[0][2]).toBeLessThan(0);
    pad.buttons[PadButton.RT] = { pressed: false, value: 0 };
    pad.buttons[PadButton.LT] = { pressed: true, value: 1 };
    h.step();
    expect(game.zoom.mock.calls.at(-1)![2]).toBeGreaterThan(0);
  });

  it("holding RB holds the alternate view", () => {
    activate();
    press(pad, PadButton.RB);
    h.step();
    expect(game.setAlternateView).toHaveBeenLastCalledWith(true);
    press(pad, PadButton.RB, false);
    h.step();
    expect(game.setAlternateView).toHaveBeenLastCalledWith(false);
  });

  it("tells the match when the pad that was playing disconnects", () => {
    activate();
    expect(controller.isPadActive()).toBe(true);
    // The pad goes away: the harness reports it as gone on the next frame.
    h.pads[0] = null;
    h.step();
    expect(game.padDisconnected).toHaveBeenCalledTimes(1);
    expect(controller.isPadActive()).toBe(false);
  });

  it("stays quiet when a pad that nobody was using disconnects", () => {
    // Plugged in, never touched: the player is on the mouse.
    h.pads[0] = null;
    h.step();
    expect(game.padDisconnected).not.toHaveBeenCalled();
  });

  it("a trusted mouse move hands control back to the mouse", () => {
    activate();
    controller.noteMouseUsed(40, 50);
    expect(controller.isPadActive()).toBe(false);
    expect(document.body.hasAttribute("data-input-mode")).toBe(false);
    expect(controller.cursor.isShown()).toBe(false);
    expect(
      (document.querySelector("[data-gamepad-hints]") as HTMLElement).style
        .display,
    ).toBe("none");
  });

  it("our own synthetic events never count as the mouse", () => {
    activate();
    window.dispatchEvent(new MouseEvent("mousemove", { movementX: 3 }));
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Escape" }));
    expect(controller.isPadActive()).toBe(true);
  });

  it("a real pointer press right after the pad's own click is its echo, not the mouse", () => {
    activate();
    press(pad, PadButton.South);
    h.step();
    press(pad, PadButton.South, false);
    h.step();
    const at = { ...controller.cursor.pos };
    (controller as any).onOtherDevice({
      type: "pointerdown",
      isTrusted: true,
      clientX: 3,
      clientY: 0,
    });
    expect(controller.isPadActive()).toBe(true);
    expect(controller.cursor.pos).toEqual(at);
  });

  it("returns to the mouse position when the pad takes over again", () => {
    activate();
    controller.noteMouseUsed(321, 123);
    activate();
    expect(controller.cursor.pos).toEqual({ x: 321, y: 123 });
  });

  it("switches to menu navigation while a HUD modal is open", () => {
    activate();
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    rect(dialog, 100, 100, 300, 300);
    const ok = document.createElement("button");
    rect(ok, 120, 120);
    dialog.appendChild(ok);
    document.body.appendChild(dialog);
    h.step(200);
    expect(controller.isMenuMode()).toBe(true);
    expect(controller.cursor.isShown()).toBe(false);
    const click = vi.fn();
    ok.addEventListener("click", click);
    press(pad, PadButton.South);
    h.step();
    expect(click).toHaveBeenCalledTimes(1);
    dialog.remove();
    h.step(200);
    expect(controller.isMenuMode()).toBe(false);
    expect(controller.cursor.isShown()).toBe(true);
  });

  it("detaching the match returns to menu mode", () => {
    activate();
    detach();
    h.step();
    expect(controller.isMenuMode()).toBe(true);
  });

  it("does nothing at all when disabled in the settings", () => {
    new UserSettings().setGamepadEnabled(false);
    expect(h.hasLoop()).toBe(false);
    new UserSettings().setGamepadEnabled(true);
  });
});

describe("FocusNavigator", () => {
  let nav: FocusNavigator;
  let a: HTMLButtonElement;
  let b: HTMLButtonElement;
  let c: HTMLButtonElement;

  beforeEach(() => {
    document.body.innerHTML = "";
    nav = new FocusNavigator();
    a = document.createElement("button");
    b = document.createElement("button");
    c = document.createElement("button");
    rect(a, 10, 10);
    rect(b, 200, 10);
    rect(c, 10, 120);
    document.body.append(a, b, c);
  });

  it("starts at the first element, then follows the directions", () => {
    nav.move("down");
    expect(a.hasAttribute("data-gamepad-focus")).toBe(true);
    nav.move("right");
    expect(b.hasAttribute("data-gamepad-focus")).toBe(true);
    expect(a.hasAttribute("data-gamepad-focus")).toBe(false);
    nav.move("left");
    nav.move("down");
    expect(c.hasAttribute("data-gamepad-focus")).toBe(true);
    nav.move("up");
    expect(a.hasAttribute("data-gamepad-focus")).toBe(true);
  });

  it("skips disabled, inert and hidden controls", () => {
    b.disabled = true;
    const hidden = document.createElement("button");
    hidden.style.display = "none";
    rect(hidden, 200, 10);
    document.body.appendChild(hidden);
    nav.move("down");
    nav.move("right");
    expect(a.hasAttribute("data-gamepad-focus")).toBe(true);
  });

  it("pressing LB/RB several times in a row steps once each, even before the bar updates", () => {
    document.body.innerHTML = "";
    const bar = document.createElement("div");
    const pages = ["page-play", "page-modes", "page-store", "page-clans"].map(
      (id, k) => {
        const b = document.createElement("button");
        b.className = "nav-menu-item";
        b.dataset.page = id;
        rect(b, 10 + k * 120, 10);
        bar.appendChild(b);
        return b;
      },
    );
    pages[0].classList.add("active");
    document.body.appendChild(bar);
    const clicked: string[] = [];
    for (const b of pages) {
      // The page change is not applied: "active" stays on the first page.
      b.addEventListener("click", () => clicked.push(b.dataset.page!));
    }
    const n = new FocusNavigator();
    n.switchTab(1);
    n.switchTab(1);
    n.switchTab(1);
    n.switchTab(-1);
    expect(clicked).toEqual([
      "page-modes",
      "page-store",
      "page-clans",
      "page-store",
    ]);
  });

  it("LB/RB switch the pages of the main menu bar, not the utility icons", () => {
    document.body.innerHTML = "";
    const bar = document.createElement("div");
    const pages = ["page-play", "page-store", "page-leaderboard"].map((id) => {
      const b = document.createElement("button");
      b.className = "nav-menu-item";
      b.dataset.page = id;
      rect(b, 10 + bar.children.length * 120, 10);
      bar.appendChild(b);
      return b;
    });
    pages[0].classList.add("active");
    const utility = document.createElement("nav-utility-icons");
    const help = document.createElement("button");
    help.className = "nav-menu-item";
    help.dataset.page = "page-help";
    rect(help, 600, 10);
    utility.appendChild(help);
    document.body.append(bar, utility);
    const clicked: string[] = [];
    for (const b of [...pages, help]) {
      b.addEventListener("click", () => clicked.push(b.dataset.page!));
    }
    const n = new FocusNavigator();
    expect(n.switchTab(1)).toBe(true);
    pages[0].classList.remove("active");
    pages[1].classList.add("active");
    expect(n.switchTab(1)).toBe(true);
    pages[1].classList.remove("active");
    pages[2].classList.add("active");
    expect(n.switchTab(1)).toBe(true);
    expect(clicked).toEqual(["page-store", "page-leaderboard", "page-play"]);
  });

  it("activate clicks the focused control", () => {
    const click = vi.fn();
    a.addEventListener("click", click);
    nav.move("down");
    nav.activate();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("only the top modal is navigable", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    rect(dialog, 0, 300, 400, 200);
    const inside = document.createElement("button");
    rect(inside, 10, 310);
    dialog.appendChild(inside);
    document.body.appendChild(dialog);
    nav.move("down");
    expect(inside.hasAttribute("data-gamepad-focus")).toBe(true);
    nav.move("up");
    expect(a.hasAttribute("data-gamepad-focus")).toBe(false);
  });

  it("B leaves a text field first, then sends Escape", () => {
    const input = document.createElement("input");
    rect(input, 10, 200);
    document.body.appendChild(input);
    input.focus();
    const seen: string[] = [];
    window.addEventListener("keydown", (e) => seen.push(e.code));
    nav.back();
    expect(seen).toEqual([]);
    expect(document.activeElement).not.toBe(input);
    nav.back();
    expect(seen).toEqual(["Escape"]);
  });

  it("D-pad left/right adjust a focused slider instead of moving", () => {
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.value = "50";
    rect(slider, 10, 200);
    document.body.appendChild(slider);
    const changed = vi.fn();
    slider.addEventListener("input", changed);
    nav.move("down");
    nav.move("down");
    nav.move("down");
    expect(slider.hasAttribute("data-gamepad-focus")).toBe(true);
    nav.move("right");
    expect(Number(slider.value)).toBeGreaterThan(50);
    expect(changed).toHaveBeenCalled();
    nav.move("left");
    nav.move("left");
    expect(Number(slider.value)).toBeLessThan(55);
  });

  it("LB/RB switch tabs", () => {
    document.body.innerHTML = "";
    const tabs = ["one", "two", "three"].map((name, i) => {
      const t = document.createElement("button");
      t.setAttribute("role", "tab");
      t.setAttribute("aria-selected", i === 0 ? "true" : "false");
      rect(t, 10 + i * 110, 10);
      t.addEventListener("click", () => {
        tabs.forEach((x, j) =>
          x.setAttribute("aria-selected", j === i ? "true" : "false"),
        );
      });
      document.body.appendChild(t);
      return t;
    });
    nav.switchTab(1);
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    nav.switchTab(-1);
    nav.switchTab(-1);
    expect(tabs[2].getAttribute("aria-selected")).toBe("true");
  });
});

describe("controller settings", () => {
  beforeEach(() => localStorage.clear());

  it("have defaults and persist", () => {
    const s = new UserSettings();
    expect(s.gamepadEnabled()).toBe(true);
    expect(s.gamepadCursorSpeed()).toBe(1);
    expect(s.gamepadDeadZone()).toBeCloseTo(0.15, 6);
    expect(s.gamepadVibration()).toBe(true);
    s.setGamepadCursorSpeed(1.8);
    s.setGamepadDeadZone(0.25);
    s.setGamepadVibration(false);
    s.setGamepadEnabled(false);
    const again = new UserSettings();
    expect(again.gamepadCursorSpeed()).toBeCloseTo(1.8, 6);
    expect(again.gamepadDeadZone()).toBeCloseTo(0.25, 6);
    expect(again.gamepadVibration()).toBe(false);
    expect(again.gamepadEnabled()).toBe(false);
  });

  it("clamp out-of-range stored values", () => {
    const s = new UserSettings();
    s.setGamepadCursorSpeed(99);
    s.setGamepadDeadZone(0);
    expect(s.gamepadCursorSpeed()).toBe(2.5);
    expect(s.gamepadDeadZone()).toBe(0.05);
  });
});

describe("GamepadHints", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  const strip = () =>
    document.querySelector("[data-gamepad-hints]") as HTMLElement;

  it("steps out of the way after a few seconds in a match, but stays in menus", () => {
    const hints = new GamepadHints();
    hints.show("game", "xbox");
    expect(strip().style.display).toBe("flex");
    vi.advanceTimersByTime(GAME_HINTS_MS + 50);
    expect(hints.isVisible()).toBe(false);
    expect(strip().style.display).toBe("none");

    hints.show("menu", "xbox");
    vi.advanceTimersByTime(GAME_HINTS_MS * 3);
    expect(hints.isVisible()).toBe(true);
    hints.destroy();
  });
});
