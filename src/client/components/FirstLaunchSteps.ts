export type FirstLaunchStep =
  | "language"
  | "audio"
  | "graphics"
  | "controller"
  | "keys"
  | "ready";

/** The device the player touched last: a pad, or the keyboard and mouse. */
export type InputDevice = "pad" | "keyboard";

export interface FirstLaunchStepContext {
  /** A touch device has no keys to set. */
  touch: boolean;
  /** A pad was pressed or moved during the setup (not just plugged in). */
  padUsed: boolean;
  lastDevice: InputDevice | null;
  /** The step on screen: it never disappears from under the player. */
  current?: FirstLaunchStep;
  /** Reopened from Settings: that step alone. */
  only?: FirstLaunchStep | null;
}

/**
 * The steps of the first-launch setup, in order. The Controller step joins
 * once a pad has really been used; the Keys step is left out when the pad was
 * the last device (keyboard bindings are useless to that player, and stay in
 * Settings > Keybinds) and on a touch device.
 */
export function firstLaunchSteps(
  ctx: FirstLaunchStepContext,
): FirstLaunchStep[] {
  if (ctx.only) return [ctx.only];
  const steps: FirstLaunchStep[] = ["language", "audio", "graphics"];
  if (ctx.padUsed || ctx.current === "controller") steps.push("controller");
  if (ctx.current === "keys" || (!ctx.touch && ctx.lastDevice !== "pad")) {
    steps.push("keys");
  }
  steps.push("ready");
  return steps;
}
