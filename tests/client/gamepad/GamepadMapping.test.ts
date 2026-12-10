import { describe, expect, it } from "vitest";
import {
  GAME_ACTIONS,
  MENU_ACTIONS,
  PAD_BUTTON_COUNT,
  PadButton,
  accelerationCurve,
  applyRadialDeadZone,
  isButtonDown,
  padStyleFromId,
  repeatFires,
  stepCursor,
  triggerAmount,
} from "../../../src/client/gamepad/GamepadMapping";
import {
  pickInitial,
  pickNext,
  scoreCandidate,
} from "../../../src/client/gamepad/SpatialNavigation";

describe("applyRadialDeadZone", () => {
  it("reads zero inside the dead zone", () => {
    const out = { x: 9, y: 9 };
    applyRadialDeadZone(0.1, 0.05, 0.15, out);
    expect(out).toEqual({ x: 0, y: 0 });
  });

  it("rescales so the response starts at zero at the edge", () => {
    const out = { x: 0, y: 0 };
    applyRadialDeadZone(0.151, 0, 0.15, out);
    expect(out.x).toBeGreaterThan(0);
    expect(out.x).toBeLessThan(0.01);
    applyRadialDeadZone(1, 0, 0.15, out);
    expect(out.x).toBeCloseTo(1, 6);
  });

  it("clamps the diagonal corner of a square gate to a unit circle", () => {
    const out = { x: 0, y: 0 };
    applyRadialDeadZone(1, 1, 0.15, out);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1, 6);
  });

  it("keeps the direction", () => {
    const out = { x: 0, y: 0 };
    applyRadialDeadZone(-0.6, 0.3, 0.1, out);
    expect(out.x).toBeLessThan(0);
    expect(out.y).toBeGreaterThan(0);
    expect(out.x / out.y).toBeCloseTo(-2, 6);
  });

  it("treats NaN as rest", () => {
    const out = { x: 1, y: 1 };
    applyRadialDeadZone(NaN, 0, 0.1, out);
    expect(out).toEqual({ x: 0, y: 0 });
  });
});

describe("accelerationCurve", () => {
  it("is 0 at rest and 1 at full tilt, and increases", () => {
    expect(accelerationCurve(0)).toBe(0);
    expect(accelerationCurve(1)).toBeCloseTo(1, 6);
    let prev = -1;
    for (let m = 0; m <= 1.0001; m += 0.1) {
      const v = accelerationCurve(m);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
  });

  it("is gentle near the center (precision) compared to linear", () => {
    expect(accelerationCurve(0.3)).toBeLessThan(0.3);
  });
});

describe("stepCursor", () => {
  it("moves with the stick, scaled by the speed setting", () => {
    const a = { x: 100, y: 100 };
    const b = { x: 100, y: 100 };
    stepCursor(a, { x: 1, y: 0 }, 0.1, 1, 1000, 1000);
    stepCursor(b, { x: 1, y: 0 }, 0.1, 2, 1000, 1000);
    expect(a.x).toBeGreaterThan(100);
    expect(b.x - 100).toBeCloseTo((a.x - 100) * 2, 6);
    expect(a.y).toBe(100);
  });

  it("stays inside the viewport", () => {
    const p = { x: 5, y: 5 };
    stepCursor(p, { x: -1, y: -1 }, 5, 2.5, 800, 600);
    expect(p).toEqual({ x: 0, y: 0 });
    stepCursor(p, { x: 1, y: 1 }, 50, 2.5, 800, 600);
    expect(p).toEqual({ x: 799, y: 599 });
  });

  it("does nothing for a centered stick", () => {
    const p = { x: 10, y: 20 };
    stepCursor(p, { x: 0, y: 0 }, 1, 1, 100, 100);
    expect(p).toEqual({ x: 10, y: 20 });
  });
});

describe("padStyleFromId", () => {
  it("recognizes PlayStation pads in Chrome and Firefox id formats", () => {
    expect(
      padStyleFromId(
        "Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)",
      ),
    ).toBe("playstation");
    expect(padStyleFromId("054c-09cc-Sony Interactive DualSense")).toBe(
      "playstation",
    );
    expect(padStyleFromId("PS4 DualShock")).toBe("playstation");
  });

  it("defaults to Xbox, Steam Deck included", () => {
    expect(
      padStyleFromId("Xbox 360 Controller (XInput STANDARD GAMEPAD)"),
    ).toBe("xbox");
    expect(padStyleFromId("Steam Deck Controller")).toBe("xbox");
    expect(padStyleFromId("")).toBe("xbox");
  });
});

describe("button maps", () => {
  it("cover every standard button", () => {
    expect(GAME_ACTIONS).toHaveLength(PAD_BUTTON_COUNT);
    expect(MENU_ACTIONS).toHaveLength(PAD_BUTTON_COUNT);
  });

  it("game map", () => {
    expect(GAME_ACTIONS[PadButton.South]).toBe("click");
    expect(GAME_ACTIONS[PadButton.East]).toBe("cancel");
    expect(GAME_ACTIONS[PadButton.West]).toBe("buildMenu");
    expect(GAME_ACTIONS[PadButton.North]).toBe("radialMenu");
    expect(GAME_ACTIONS[PadButton.Up]).toBe("ratioUp");
    expect(GAME_ACTIONS[PadButton.Down]).toBe("ratioDown");
    expect(GAME_ACTIONS[PadButton.Start]).toBe("menu");
    expect(GAME_ACTIONS[PadButton.Back]).toBe("leaderboard");
  });

  it("menu map", () => {
    expect(MENU_ACTIONS[PadButton.South]).toBe("activate");
    expect(MENU_ACTIONS[PadButton.East]).toBe("back");
    expect(MENU_ACTIONS[PadButton.LB]).toBe("tabPrev");
    expect(MENU_ACTIONS[PadButton.RB]).toBe("tabNext");
    expect(MENU_ACTIONS[PadButton.Up]).toBe("up");
  });
});

describe("helpers", () => {
  it("repeatFires waits for the delay, then the interval", () => {
    expect(repeatFires(100, 100, 400, 100)).toBe(false);
    expect(repeatFires(400, 400, 400, 100)).toBe(true);
    expect(repeatFires(500, 50, 400, 100)).toBe(false);
    expect(repeatFires(500, 100, 400, 100)).toBe(true);
  });

  it("isButtonDown accepts a flag or a half-pressed analog value", () => {
    expect(isButtonDown(true, 0)).toBe(true);
    expect(isButtonDown(false, 0.6)).toBe(true);
    expect(isButtonDown(false, 0.4)).toBe(false);
  });

  it("triggerAmount has a small dead zone", () => {
    expect(triggerAmount(0.05)).toBe(0);
    expect(triggerAmount(1)).toBe(1);
    expect(triggerAmount(0.55)).toBeCloseTo(0.5, 6);
  });
});

describe("spatial navigation", () => {
  const r = (left: number, top: number, w = 100, h = 40) => ({
    left,
    top,
    right: left + w,
    bottom: top + h,
  });

  // 2 columns x 3 rows
  const grid = [
    r(0, 0),
    r(200, 0),
    r(0, 100),
    r(200, 100),
    r(0, 200),
    r(200, 200),
  ];

  it("moves along rows and columns", () => {
    expect(pickNext(grid[0], grid, "right", 0)).toBe(1);
    expect(pickNext(grid[0], grid, "down", 0)).toBe(2);
    expect(pickNext(grid[3], grid, "left", 3)).toBe(2);
    expect(pickNext(grid[3], grid, "up", 3)).toBe(1);
  });

  it("returns -1 at the edge of the layout", () => {
    expect(pickNext(grid[0], grid, "left", 0)).toBe(-1);
    expect(pickNext(grid[0], grid, "up", 0)).toBe(-1);
    expect(pickNext(grid[5], grid, "down", 5)).toBe(-1);
  });

  it("prefers the aligned element over a nearer offset one", () => {
    const from = r(0, 0);
    const aligned = r(0, 300);
    const offset = r(400, 60);
    expect(pickNext(from, [aligned, offset], "down")).toBe(0);
  });

  it("never picks something behind the direction", () => {
    expect(scoreCandidate(r(200, 0), r(0, 0), "right")).toBe(Infinity);
    expect(scoreCandidate(r(0, 0), r(0, 0), "down")).toBe(Infinity);
  });

  it("starts at the top-left in reading order", () => {
    expect(pickInitial([r(300, 100), r(10, 100), r(500, 0)])).toBe(2);
    expect(pickInitial([r(300, 10), r(10, 12)])).toBe(1);
    expect(pickInitial([])).toBe(-1);
  });
});
