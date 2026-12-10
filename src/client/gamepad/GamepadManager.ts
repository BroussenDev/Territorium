import {
  PAD_BUTTON_COUNT,
  isButtonDown,
  padStyleFromId,
  type PadStyle,
} from "./GamepadMapping";

/**
 * One polled reading of the active pad. A single instance is reused every
 * frame (the polling loop allocates nothing of its own; only the browser's
 * own `getGamepads()` array is created per call).
 */
export interface PadFrame {
  id: string;
  style: PadStyle;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  /** Analog trigger values, 0 to 1. */
  lt: number;
  rt: number;
  /** 1 while the button is held. */
  down: Uint8Array;
  /** 1 on the frame the button went down. */
  pressed: Uint8Array;
  /** 1 on the frame the button went up. */
  released: Uint8Array;
  /** Any press, or a stick/trigger pushed clearly past its rest position. */
  activity: boolean;
}

export type FrameHandler = (
  frame: PadFrame,
  dtMs: number,
  nowMs: number,
) => void;

type PadList = ArrayLike<Gamepad | null> | null;

export interface GamepadManagerOptions {
  getPads?: () => PadList;
  raf?: (cb: (t: number) => void) => number;
  caf?: (id: number) => void;
  now?: () => number;
  isVisible?: () => boolean;
  target?: Pick<Window, "addEventListener" | "removeEventListener">;
}

const ACTIVITY_STICK = 0.4;
const ACTIVITY_TRIGGER = 0.3;
/** A frame longer than this (tab was throttled) is clamped. */
const MAX_DT_MS = 100;

/** A pad is usable when it reports the standard layout (or looks like it). */
export function isUsablePad(pad: Gamepad | null | undefined): pad is Gamepad {
  if (!pad || !pad.connected) return false;
  if (pad.mapping === "standard") return true;
  return pad.buttons.length >= PAD_BUTTON_COUNT && pad.axes.length >= 4;
}

/**
 * Polls the Gamepad API with requestAnimationFrame, only while a usable pad is
 * connected, the feature is enabled and the page is visible.
 */
export class GamepadManager {
  readonly frame: PadFrame = {
    id: "",
    style: "xbox",
    leftX: 0,
    leftY: 0,
    rightX: 0,
    rightY: 0,
    lt: 0,
    rt: 0,
    down: new Uint8Array(PAD_BUTTON_COUNT),
    pressed: new Uint8Array(PAD_BUTTON_COUNT),
    released: new Uint8Array(PAD_BUTTON_COUNT),
    activity: false,
  };

  onFrame: FrameHandler | null = null;
  onConnectionChange: ((connected: boolean) => void) | null = null;

  private enabled = false;
  private rafId: number | null = null;
  private lastTime = 0;
  private activeIndex = -1;
  private lastPad: Gamepad | null = null;
  private connected = false;
  private started = false;

  private readonly getPads: () => PadList;
  private readonly raf: (cb: (t: number) => void) => number;
  private readonly caf: (id: number) => void;
  private readonly now: () => number;
  private readonly isVisible: () => boolean;
  private readonly target: Pick<
    Window,
    "addEventListener" | "removeEventListener"
  >;

  constructor(opts: GamepadManagerOptions = {}) {
    this.getPads =
      opts.getPads ??
      (() =>
        typeof navigator !== "undefined" &&
        typeof navigator.getGamepads === "function"
          ? navigator.getGamepads()
          : null);
    this.raf = opts.raf ?? ((cb) => requestAnimationFrame(cb));
    this.caf = opts.caf ?? ((id) => cancelAnimationFrame(id));
    this.now = opts.now ?? (() => performance.now());
    this.isVisible =
      opts.isVisible ?? (() => document.visibilityState !== "hidden");
    this.target = opts.target ?? window;
  }

  /** Starts listening for pads. Safe to call again. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.target.addEventListener("gamepadconnected", this.onConnect);
    this.target.addEventListener("gamepaddisconnected", this.onConnect);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onVisibility);
    }
    this.refresh();
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.target.removeEventListener("gamepadconnected", this.onConnect);
    this.target.removeEventListener("gamepaddisconnected", this.onConnect);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibility);
    }
    this.cancelLoop();
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.refresh();
  }

  isConnected(): boolean {
    return this.connected;
  }

  /** Short rumble pulse on the active pad, when it supports one. */
  vibrate(durationMs: number, weak: number, strong: number): void {
    const actuator = (
      this.lastPad as
        | (Gamepad & {
            vibrationActuator?: {
              playEffect?: (type: string, params: object) => Promise<unknown>;
            };
          })
        | null
    )?.vibrationActuator;
    if (!actuator?.playEffect) return;
    try {
      void actuator
        .playEffect("dual-rumble", {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: weak,
          strongMagnitude: strong,
        })
        ?.catch(() => undefined);
    } catch {
      // Rumble is a nicety.
    }
  }

  private onConnect = () => this.refresh();

  private onVisibility = () => this.refresh();

  /** Rescans for pads and starts or stops the loop accordingly. */
  private refresh(): void {
    const pads = this.getPads();
    let any = false;
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        if (isUsablePad(pads[i])) {
          any = true;
          break;
        }
      }
    }
    if (any !== this.connected) {
      this.connected = any;
      if (!any) this.resetFrame();
      this.onConnectionChange?.(any);
    }
    if (this.started && this.enabled && any && this.isVisible()) {
      if (this.rafId === null) {
        this.lastTime = this.now();
        this.rafId = this.raf(this.tick);
      }
    } else {
      this.cancelLoop();
    }
  }

  private cancelLoop(): void {
    if (this.rafId !== null) {
      this.caf(this.rafId);
      this.rafId = null;
    }
  }

  private resetFrame(): void {
    const f = this.frame;
    f.down.fill(0);
    f.pressed.fill(0);
    f.released.fill(0);
    f.leftX = f.leftY = f.rightX = f.rightY = f.lt = f.rt = 0;
    f.activity = false;
    this.activeIndex = -1;
    this.lastPad = null;
  }

  private tick = (): void => {
    this.rafId = null;
    if (!this.started || !this.enabled || !this.isVisible()) return;
    const pads = this.getPads();
    const pad = this.pickPad(pads);
    if (pad === null) {
      // The pad vanished without an event: rescan (stops the loop if none).
      this.refresh();
      return;
    }
    const t = this.now();
    const dt = Math.min(MAX_DT_MS, Math.max(0, t - this.lastTime));
    this.lastTime = t;
    this.read(pad);
    this.onFrame?.(this.frame, dt, t);
    this.rafId = this.raf(this.tick);
  };

  /** The pad that was last touched, else the first usable one. */
  private pickPad(pads: PadList): Gamepad | null {
    if (!pads) return null;
    let first: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!isUsablePad(p)) continue;
      first ??= p;
      if (padTouched(p)) this.activeIndex = i;
    }
    if (this.activeIndex >= 0 && this.activeIndex < pads.length) {
      const chosen = pads[this.activeIndex];
      if (isUsablePad(chosen)) return chosen;
    }
    return first;
  }

  private read(pad: Gamepad): void {
    const f = this.frame;
    if (pad !== this.lastPad) {
      this.lastPad = pad;
      f.id = pad.id;
      f.style = padStyleFromId(pad.id);
    }
    const buttons = pad.buttons;
    let activity = false;
    for (let i = 0; i < PAD_BUTTON_COUNT; i++) {
      const b = buttons[i];
      const now = b !== undefined && isButtonDown(b.pressed, b.value) ? 1 : 0;
      const was = f.down[i];
      f.pressed[i] = now === 1 && was === 0 ? 1 : 0;
      f.released[i] = now === 0 && was === 1 ? 1 : 0;
      f.down[i] = now;
      if (f.pressed[i] === 1) activity = true;
    }
    const axes = pad.axes;
    f.leftX = axes[0] ?? 0;
    f.leftY = axes[1] ?? 0;
    f.rightX = axes[2] ?? 0;
    f.rightY = axes[3] ?? 0;
    f.lt = buttons[6]?.value ?? 0;
    f.rt = buttons[7]?.value ?? 0;
    if (
      Math.abs(f.leftX) > ACTIVITY_STICK ||
      Math.abs(f.leftY) > ACTIVITY_STICK ||
      Math.abs(f.rightX) > ACTIVITY_STICK ||
      Math.abs(f.rightY) > ACTIVITY_STICK ||
      f.lt > ACTIVITY_TRIGGER ||
      f.rt > ACTIVITY_TRIGGER
    ) {
      activity = true;
    }
    f.activity = activity;
  }
}

function padTouched(p: Gamepad): boolean {
  for (let i = 0; i < PAD_BUTTON_COUNT; i++) {
    const b = p.buttons[i];
    if (b && b.pressed) return true;
  }
  return false;
}
