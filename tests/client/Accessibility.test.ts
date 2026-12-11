import {
  applyAccessibilityAttributes,
  highContrastEnabled,
  reduceMotionEnabled,
} from "../../src/client/Accessibility";
import { applyAccessibilityOverrides } from "../../src/client/render/gl/AccessibilityOverrides";
import { createRenderSettings } from "../../src/client/render/gl/RenderSettings";
import {
  HIGH_CONTRAST_KEY,
  REDUCE_MOTION_KEY,
  USER_SETTINGS_CHANGED_EVENT,
  UserSettings,
} from "../../src/core/game/UserSettings";

function reset() {
  localStorage.clear();
  (UserSettings as unknown as { cache: Map<string, unknown> }).cache.clear();
}

function mockOsReducedMotion(on: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (q: string) =>
      ({
        matches: on && q.includes("prefers-reduced-motion"),
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}

describe("reduce motion and high contrast settings", () => {
  beforeEach(() => {
    reset();
    mockOsReducedMotion(false);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("high contrast is off by default and persists", () => {
    expect(new UserSettings().highContrast()).toBe(false);
    new UserSettings().setHighContrast(true);

    expect(localStorage.getItem(HIGH_CONTRAST_KEY)).toBe("true");
    expect(new UserSettings().highContrast()).toBe(true);
  });

  it("reduce motion is off when the OS does not ask for it", () => {
    expect(new UserSettings().reduceMotion()).toBe(false);
    expect(reduceMotionEnabled()).toBe(false);
  });

  it("reduce motion follows the OS until the player chooses", () => {
    mockOsReducedMotion(true);
    expect(new UserSettings().reduceMotion()).toBe(true);
    new UserSettings().setReduceMotion(false);
    expect(new UserSettings().reduceMotion()).toBe(false);
    new UserSettings().setReduceMotion(true);
    mockOsReducedMotion(false);
    expect(new UserSettings().reduceMotion()).toBe(true);
    expect(localStorage.getItem(REDUCE_MOTION_KEY)).toBe("true");
  });

  it("emits a change event for each setting", () => {
    const seen: string[] = [];
    const on = (k: string) => () => seen.push(k);
    const a = on("rm");
    const b = on("hc");
    globalThis.addEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${REDUCE_MOTION_KEY}`,
      a,
    );
    globalThis.addEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${HIGH_CONTRAST_KEY}`,
      b,
    );
    new UserSettings().setReduceMotion(true);
    new UserSettings().setHighContrast(true);
    globalThis.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${REDUCE_MOTION_KEY}`,
      a,
    );
    globalThis.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${HIGH_CONTRAST_KEY}`,
      b,
    );
    expect(seen).toEqual(["rm", "hc"]);
  });

  it("mirrors both settings on the body", () => {
    applyAccessibilityAttributes();
    expect(document.body.hasAttribute("data-reduce-motion")).toBe(false);
    expect(document.body.hasAttribute("data-high-contrast")).toBe(false);
    new UserSettings().setReduceMotion(true);
    new UserSettings().setHighContrast(true);
    expect(highContrastEnabled()).toBe(true);
    applyAccessibilityAttributes();
    expect(document.body.hasAttribute("data-reduce-motion")).toBe(true);
    expect(document.body.hasAttribute("data-high-contrast")).toBe(true);
    new UserSettings().setReduceMotion(false);
    new UserSettings().setHighContrast(false);
    applyAccessibilityAttributes();
    expect(document.body.hasAttribute("data-reduce-motion")).toBe(false);
    expect(document.body.hasAttribute("data-high-contrast")).toBe(false);
  });
});

describe("applyAccessibilityOverrides", () => {
  it("changes nothing when both options are off", () => {
    const base = createRenderSettings();
    const s = createRenderSettings();
    applyAccessibilityOverrides(s, {
      reduceMotion: false,
      highContrast: false,
    });
    expect(s).toEqual(base);
  });

  it("reduce motion stops the flash and the pulsing", () => {
    const s = createRenderSettings();
    s.passEnabled.conquestFlash = true;
    applyAccessibilityOverrides(s, { reduceMotion: true, highContrast: false });
    expect(s.accessibility.reducedMotion).toBe(true);
    expect(s.passEnabled.conquestFlash).toBe(false);
    expect(s.nukeTelegraph.pulseAmplitude).toBe(0);
    expect(s.spawnOverlay.animSpeed).toBe(0);
    expect(s.smallPlayerGlow.pulseSpeed).toBe(0);
  });

  it("high contrast darkens borders and leaves the fill colors alone", () => {
    const base = createRenderSettings();
    const s = createRenderSettings();
    applyAccessibilityOverrides(s, { reduceMotion: false, highContrast: true });
    expect(s.theme.borderDarken).toBeGreaterThan(base.theme.borderDarken);
    expect(s.theme.borderLightnessScale).toBeLessThan(
      base.theme.borderLightnessScale,
    );
    expect(s.theme.humanColors).toEqual(base.theme.humanColors);
    expect(s.theme.nationColors).toEqual(base.theme.nationColors);
  });
});
