import {
  USER_SETTINGS_CHANGED_EVENT,
  UserSettings,
} from "../../core/game/UserSettings";
import { translateText } from "../Utils";
import {
  FocusNavigator,
  findTopModal,
  isTextField,
  walkDeep,
} from "./FocusNavigator";
import { GamepadHints, type HintContext } from "./GamepadHints";
import { GamepadManager, type PadFrame } from "./GamepadManager";
import {
  GAME_ACTIONS,
  MENU_ACTIONS,
  PAD_BUTTON_COUNT,
  PAN_MAX_SPEED_PX_PER_S,
  PadButton,
  accelerationCurve,
  applyRadialDeadZone,
  chooseGlyphStyle,
  repeatFires,
  stepCursor,
  triggerAmount,
  type BridgePadType,
  type PadStyle,
  type PadStyleSetting,
  type Vec2,
} from "./GamepadMapping";
import {
  hideSteamKeyboard,
  queryBridgePadType,
  showSteamKeyboard,
} from "./PadBridge";
import { VirtualCursor, deepElementFromPoint } from "./VirtualCursor";

/**
 * What the controller needs from a running match. The input handler builds it
 * from the same event bus the mouse and keyboard use, so a pad action ends up
 * in exactly the same place as the equivalent mouse or key action.
 */
export interface GameBindings {
  /** The element that receives the map's pointer events. */
  canvas: HTMLElement;
  pan(dx: number, dy: number): void;
  zoom(x: number, y: number, delta: number): void;
  /** Adds `percent` points to the attack ratio. */
  changeAttackRatio(percent: number): void;
  attackRatioIncrement(): number;
  showBuildMenu(x: number, y: number): void;
  showEmojiMenu(x: number, y: number): void;
  centerCamera(): void;
  toggleGameMenu(): void;
  boatAttack(): void;
  setAlternateView(on: boolean): void;
  /** The pad that was driving the match was unplugged or went to sleep. */
  padDisconnected?(): void;
}

/** A pointer id that no real device uses. */
const PAD_POINTER_ID = 4242;
/** A real pointer press this soon after the pad's click is its echo. */
const PAD_CLICK_ECHO_MS = 600;
const REPEAT_DELAY_MS = 380;
const REPEAT_INTERVAL_MS = 110;
const STICK_NAV_THRESHOLD = 0.6;
const SETTINGS_REFRESH_MS = 500;
/** How often the desktop app is asked which kind of pad is connected. */
const PAD_TYPE_POLL_MS = 4000;
const MODAL_CHECK_MS = 150;
/** Zoom delta per millisecond at full trigger. */
const ZOOM_PER_MS = 1;

const SETTING_KEYS = [
  "settings.gamepad.enabled",
  "settings.gamepad.cursorSpeed",
  "settings.gamepad.deadZone",
  "settings.gamepad.vibration",
  "settings.gamepad.buttonIcons",
] as const;

/**
 * Glue between the polled pad and the game: it owns the input mode (pad or
 * mouse/keyboard, last used wins), the virtual cursor, the hint strip and the
 * menu focus navigator.
 */
export class GamepadController {
  readonly manager: GamepadManager;
  readonly cursor: VirtualCursor;
  readonly hints: GamepadHints;
  readonly navigator: FocusNavigator;

  private game: GameBindings | null = null;
  private padActive = false;
  private menuMode = true;
  private modalOpen = false;
  private lastPadClickAt = -Infinity;
  private lastModalCheck = -1e9;
  private lastSettingsRead = -1e9;
  private hovered: Element | null = null;
  private alternateHeld = false;
  private lastMouseX = -1;
  private lastMouseY = -1;
  private started = false;
  private readonly frameListeners = new Set<
    (frame: PadFrame, nowMs: number) => void
  >();

  // Settings, refreshed a few times a second (never parsed per frame).
  private enabled = true;
  private cursorSpeed = 1;
  private deadZone = 0.15;
  private vibration = true;
  private buttonIcons: PadStyleSetting = "auto";

  // The pad kind the desktop app reports (null: no app, or not asked yet).
  private bridgePadType: BridgePadType | null = null;
  private lastPadTypePoll = -1e9;
  private padTypeQuery = false;
  // Steam's on-screen keyboard is up for a text field.
  private keyboardOpen = false;

  // Scratch values reused every frame.
  private readonly stick: Vec2 = { x: 0, y: 0 };
  private readonly heldMs = new Float32Array(PAD_BUTTON_COUNT);
  private readonly sinceFireMs = new Float32Array(PAD_BUTTON_COUNT);
  private stickDir = 0;
  private stickHeldMs = 0;
  private stickSinceMs = 0;

  constructor(
    private readonly settings: UserSettings = new UserSettings(),
    manager?: GamepadManager,
  ) {
    this.manager = manager ?? new GamepadManager();
    this.cursor = new VirtualCursor();
    this.hints = new GamepadHints();
    this.navigator = new FocusNavigator();
    this.navigator.onTextField = (field) => {
      if (field !== null) this.openKeyboard(field);
      else this.closeKeyboard();
    };
    this.navigator.onNotice = (key) => this.hints.notice(translateText(key));
  }

  /**
   * Listens to every polled frame, whether or not the pad is the active
   * device (the first-launch setup reads the pad here). Returns the remover.
   */
  addFrameListener(fn: (frame: PadFrame, nowMs: number) => void): () => void {
    this.frameListeners.add(fn);
    return () => {
      this.frameListeners.delete(fn);
    };
  }

  // ---- glyph style and keyboard ----

  /** The glyph set to draw right now (setting, then app, then pad id). */
  glyphStyle(): PadStyle {
    return chooseGlyphStyle(
      this.buttonIcons,
      this.bridgePadType,
      this.manager.frame.id,
    );
  }

  /** Asks the desktop app for the pad kind; redraws the hints on a change. */
  private pollPadType(nowMs: number): void {
    if (this.padTypeQuery || nowMs - this.lastPadTypePoll < PAD_TYPE_POLL_MS) {
      return;
    }
    this.lastPadTypePoll = nowMs;
    this.padTypeQuery = true;
    void queryBridgePadType().then((type) => {
      this.padTypeQuery = false;
      if (type === this.bridgePadType) return;
      // A momentary "unknown" (Steam between two frames) must not flip the
      // icons back once the app has named the pad.
      if (
        type === "unknown" &&
        this.bridgePadType !== null &&
        this.bridgePadType !== "unknown"
      ) {
        return;
      }
      const before = this.glyphStyle();
      this.bridgePadType = type;
      if (this.padActive && this.glyphStyle() !== before) {
        this.hints.show(this.hintContext(), this.glyphStyle());
      }
    });
  }

  /** Steam's keyboard for a text field the pad just focused. */
  private openKeyboard(field: HTMLElement): void {
    if (showSteamKeyboard(field)) this.keyboardOpen = true;
  }

  private closeKeyboard(): void {
    if (!this.keyboardOpen) return;
    this.keyboardOpen = false;
    hideSteamKeyboard();
  }

  /** The field lost focus, or Enter/Done was typed: the keyboard goes away. */
  private onFocusOut = (e: FocusEvent) => {
    if (this.keyboardOpen && isTextField(e.target as Element | null)) {
      this.closeKeyboard();
    }
  };

  private onKeyboardDone = (e: KeyboardEvent) => {
    if (this.keyboardOpen && e.key === "Enter") this.closeKeyboard();
  };

  /** Starts listening. Safe to call more than once. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.readSettings();
    this.manager.onFrame = this.onFrame;
    this.manager.onConnectionChange = (connected) => {
      if (!connected) {
        // Only a pad that was playing the match matters: one that was merely
        // plugged in while the player used the mouse is not worth a pause.
        const wasPlaying = this.padActive && this.game !== null;
        const game = this.game;
        this.deactivate();
        if (wasPlaying) game?.padDisconnected?.();
      }
    };
    this.manager.setEnabled(this.enabled);
    this.manager.start();
    for (const key of SETTING_KEYS) {
      globalThis.addEventListener(
        `${USER_SETTINGS_CHANGED_EVENT}:${key}`,
        this.onSettingChanged,
      );
    }
    // Last used device wins: any real (trusted) mouse, key or touch input
    // hands control back to the keyboard and mouse.
    const opts = { capture: true, passive: true } as const;
    window.addEventListener("mousemove", this.onMouseMove, opts);
    window.addEventListener("pointerdown", this.onOtherDevice, opts);
    window.addEventListener("keydown", this.onOtherDevice, opts);
    window.addEventListener("wheel", this.onOtherDevice, opts);
    window.addEventListener("touchstart", this.onOtherDevice, opts);
    window.addEventListener("focusout", this.onFocusOut, true);
    window.addEventListener("keydown", this.onKeyboardDone, true);
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.manager.stop();
    this.manager.onFrame = null;
    for (const key of SETTING_KEYS) {
      globalThis.removeEventListener(
        `${USER_SETTINGS_CHANGED_EVENT}:${key}`,
        this.onSettingChanged,
      );
    }
    window.removeEventListener("mousemove", this.onMouseMove, true);
    window.removeEventListener("pointerdown", this.onOtherDevice, true);
    window.removeEventListener("keydown", this.onOtherDevice, true);
    window.removeEventListener("wheel", this.onOtherDevice, true);
    window.removeEventListener("touchstart", this.onOtherDevice, true);
    window.removeEventListener("focusout", this.onFocusOut, true);
    window.removeEventListener("keydown", this.onKeyboardDone, true);
    this.deactivate();
  }

  /** A match started: the pad now drives the cursor. Returns the detacher. */
  attachGame(bindings: GameBindings): () => void {
    this.game = bindings;
    this.modalOpen = false;
    this.lastModalCheck = -1e9;
    if (this.padActive) this.applyMode(this.computeMenuMode(), true);
    return () => {
      if (this.game !== bindings) return;
      this.endAlternateView();
      this.game = null;
      this.clearHover();
      if (this.padActive) this.applyMode(true, true);
    };
  }

  isPadActive(): boolean {
    return this.padActive;
  }

  isMenuMode(): boolean {
    return this.menuMode;
  }

  // ---- input mode ----

  private onMouseMove = (e: MouseEvent) => {
    if (!e.isTrusted) return;
    if (e.movementX === 0 && e.movementY === 0) return;
    this.noteMouseUsed(e.clientX, e.clientY);
  };

  private onOtherDevice = (e: Event) => {
    if (!e.isTrusted) return;
    if (e.type === "pointerdown") {
      // Steam Input can send a real mouse click of its own along with A, at
      // the OS pointer (often parked at the top of the screen): that is the
      // pad's click, not the mouse taking over, and it must not move the cursor.
      if (performance.now() - this.lastPadClickAt < PAD_CLICK_ECHO_MS) return;
      const p = e as PointerEvent;
      this.noteMouseUsed(p.clientX, p.clientY);
      return;
    }
    // Steam's keyboard types as real key events: they are not the keyboard
    // taking over from the pad.
    if (this.keyboardOpen && e.type === "keydown") return;
    this.noteOtherDeviceUsed();
  };

  /** The real mouse moved or clicked: it wins, at that position. */
  noteMouseUsed(x: number, y: number): void {
    this.lastMouseX = x;
    this.lastMouseY = y;
    this.deactivate();
  }

  /** A real key, wheel or touch input: the keyboard and mouse win. */
  noteOtherDeviceUsed(): void {
    this.deactivate();
  }

  private activate(nowMs: number): void {
    this.padActive = true;
    document.body.setAttribute("data-input-mode", "gamepad");
    const x = this.lastMouseX >= 0 ? this.lastMouseX : window.innerWidth / 2;
    const y = this.lastMouseY >= 0 ? this.lastMouseY : window.innerHeight / 2;
    this.cursor.setPosition(x, y);
    this.heldMs.fill(0);
    this.sinceFireMs.fill(0);
    this.applyMode(this.computeMenuMode(), true);
    this.lastPadTypePoll = -1e9;
    this.pollPadType(nowMs);
    this.hints.show(this.hintContext(), this.glyphStyle());
  }

  private deactivate(): void {
    if (!this.padActive) return;
    this.padActive = false;
    this.closeKeyboard();
    document.body.removeAttribute("data-input-mode");
    this.endAlternateView();
    this.clearHover();
    this.cursor.hide();
    this.hints.hide();
    this.navigator.clear();
  }

  private hintContext(): HintContext {
    return this.menuMode ? "menu" : "game";
  }

  private computeMenuMode(): boolean {
    return this.game === null || this.modalOpen;
  }

  private applyMode(menu: boolean, force = false): void {
    if (!force && menu === this.menuMode) return;
    this.menuMode = menu;
    if (menu) {
      this.cursor.hide();
      this.clearHover();
      this.navigator.focusInitial();
    } else {
      this.navigator.clear();
      this.cursor.show();
    }
    this.hints.show(this.hintContext(), this.glyphStyle());
  }

  // ---- settings ----

  private onSettingChanged = () => {
    this.readSettings();
    this.manager.setEnabled(this.enabled);
    if (!this.enabled) this.deactivate();
  };

  private readSettings(): void {
    this.enabled = this.settings.gamepadEnabled();
    this.cursorSpeed = this.settings.gamepadCursorSpeed();
    this.deadZone = this.settings.gamepadDeadZone();
    this.vibration = this.settings.gamepadVibration();
    const before = this.glyphStyle();
    this.buttonIcons = this.settings.gamepadButtonIcons();
    if (this.padActive && this.glyphStyle() !== before) {
      this.hints.show(this.hintContext(), this.glyphStyle());
    }
  }

  // ---- frame ----

  private onFrame = (f: PadFrame, dtMs: number, nowMs: number): void => {
    for (const listener of this.frameListeners) listener(f, nowMs);
    if (!this.padActive) {
      if (f.activity) this.activate(nowMs);
      return;
    }
    if (nowMs - this.lastSettingsRead > SETTINGS_REFRESH_MS) {
      this.lastSettingsRead = nowMs;
      this.readSettings();
    }
    if (this.game !== null && nowMs - this.lastModalCheck > MODAL_CHECK_MS) {
      this.lastModalCheck = nowMs;
      this.modalOpen = findTopModal() !== null;
    }
    this.pollPadType(nowMs);
    this.applyMode(this.computeMenuMode());
    if (this.menuMode) this.menuFrame(f, dtMs);
    else this.gameFrame(f, dtMs);
  };

  /** True on the press, then again at the repeat rate while held. */
  private fires(f: PadFrame, button: number, dtMs: number): boolean {
    if (f.pressed[button] === 1) {
      this.heldMs[button] = 0;
      this.sinceFireMs[button] = 0;
      return true;
    }
    if (f.down[button] === 0) return false;
    this.heldMs[button] += dtMs;
    this.sinceFireMs[button] += dtMs;
    if (
      repeatFires(
        this.heldMs[button],
        this.sinceFireMs[button],
        REPEAT_DELAY_MS,
        REPEAT_INTERVAL_MS,
      )
    ) {
      this.sinceFireMs[button] = 0;
      return true;
    }
    return false;
  }

  // ---- menus ----

  private menuFrame(f: PadFrame, dtMs: number): void {
    const nav = this.navigator;
    // Directions: D-pad and the left stick.
    if (this.fires(f, PadButton.Up, dtMs)) nav.move("up");
    if (this.fires(f, PadButton.Down, dtMs)) nav.move("down");
    if (this.fires(f, PadButton.Left, dtMs)) nav.move("left");
    if (this.fires(f, PadButton.Right, dtMs)) nav.move("right");
    this.stickNavigation(f, dtMs);

    for (let i = 0; i < PAD_BUTTON_COUNT; i++) {
      if (f.pressed[i] === 0) continue;
      switch (MENU_ACTIONS[i]) {
        case "activate":
          nav.activate();
          this.rumble();
          break;
        case "back":
          nav.back();
          break;
        case "tabPrev":
          nav.switchTab(-1);
          break;
        case "tabNext":
          nav.switchTab(1);
          break;
      }
    }
    // Triggers scroll a page, repeating while held.
    if (this.fires(f, PadButton.LT, dtMs)) nav.scrollPage(-1);
    if (this.fires(f, PadButton.RT, dtMs)) nav.scrollPage(1);
  }

  private stickNavigation(f: PadFrame, dtMs: number): void {
    const x = f.leftX;
    const y = f.leftY;
    let dir = 0; // 1 up, 2 down, 3 left, 4 right
    if (
      Math.abs(x) > STICK_NAV_THRESHOLD ||
      Math.abs(y) > STICK_NAV_THRESHOLD
    ) {
      dir = Math.abs(y) >= Math.abs(x) ? (y < 0 ? 1 : 2) : x < 0 ? 3 : 4;
    }
    if (dir === 0) {
      this.stickDir = 0;
      return;
    }
    let fire = false;
    if (dir !== this.stickDir) {
      this.stickDir = dir;
      this.stickHeldMs = 0;
      this.stickSinceMs = 0;
      fire = true;
    } else {
      this.stickHeldMs += dtMs;
      this.stickSinceMs += dtMs;
      if (
        repeatFires(
          this.stickHeldMs,
          this.stickSinceMs,
          REPEAT_DELAY_MS,
          REPEAT_INTERVAL_MS,
        )
      ) {
        this.stickSinceMs = 0;
        fire = true;
      }
    }
    if (!fire) return;
    this.navigator.move(
      dir === 1 ? "up" : dir === 2 ? "down" : dir === 3 ? "left" : "right",
    );
  }

  // ---- match ----

  private gameFrame(f: PadFrame, dtMs: number): void {
    const game = this.game;
    if (game === null) return;
    const dtSec = dtMs / 1000;
    const cursor = this.cursor;

    // Right stick: the cursor.
    applyRadialDeadZone(f.rightX, f.rightY, this.deadZone, this.stick);
    if (this.stick.x !== 0 || this.stick.y !== 0) {
      stepCursor(
        cursor.pos,
        this.stick,
        dtSec,
        this.cursorSpeed,
        window.innerWidth,
        window.innerHeight,
      );
      cursor.paint();
      this.pointerMoved();
    }

    // Left stick: pan the camera (dragging the map the other way).
    applyRadialDeadZone(f.leftX, f.leftY, this.deadZone, this.stick);
    const mag = Math.sqrt(
      this.stick.x * this.stick.x + this.stick.y * this.stick.y,
    );
    if (mag > 0) {
      const gain =
        (accelerationCurve(mag) / mag) * PAN_MAX_SPEED_PX_PER_S * dtSec;
      game.pan(-this.stick.x * gain, -this.stick.y * gain);
    }

    // Triggers: zoom around the cursor. LT out, RT in.
    const out = triggerAmount(f.lt);
    const into = triggerAmount(f.rt);
    if (out > 0)
      game.zoom(cursor.pos.x, cursor.pos.y, out * dtMs * ZOOM_PER_MS);
    if (into > 0) {
      game.zoom(cursor.pos.x, cursor.pos.y, -into * dtMs * ZOOM_PER_MS);
    }

    // Buttons.
    for (let i = 0; i < PAD_BUTTON_COUNT; i++) {
      const action = GAME_ACTIONS[i];
      if (action === null) continue;
      if (action === "ratioUp" || action === "ratioDown") {
        if (this.fires(f, i, dtMs)) {
          const inc = game.attackRatioIncrement();
          game.changeAttackRatio(action === "ratioUp" ? inc : -inc);
        }
        continue;
      }
      if (action === "alternateView") {
        if (f.pressed[i] === 1) {
          this.alternateHeld = true;
          game.setAlternateView(true);
        } else if (f.released[i] === 1) {
          this.endAlternateView();
        }
        continue;
      }
      if (f.pressed[i] === 0) continue;
      this.runGameAction(action, game);
    }
  }

  private runGameAction(
    action: NonNullable<(typeof GAME_ACTIONS)[number]>,
    game: GameBindings,
  ): void {
    const { x, y } = this.cursor.pos;
    switch (action) {
      case "click":
        this.click();
        break;
      case "cancel":
        this.sendEscape();
        break;
      case "buildMenu":
        game.showBuildMenu(x, y);
        break;
      case "radialMenu":
        this.dispatchMouse(game.canvas, "contextmenu", x, y, 2);
        break;
      case "centerCamera":
        game.centerCamera();
        break;
      case "menu":
        game.toggleGameMenu();
        break;
      case "leaderboard":
        this.toggleLeaderboard();
        break;
      case "boatAttack":
        game.boatAttack();
        break;
      case "emojiMenu":
        game.showEmojiMenu(x, y);
        break;
      case "cycleNext":
        this.cycleRadial(1);
        break;
      case "cyclePrev":
        this.cycleRadial(-1);
        break;
    }
  }

  private endAlternateView(): void {
    if (!this.alternateHeld) return;
    this.alternateHeld = false;
    this.game?.setAlternateView(false);
  }

  private sendEscape(): void {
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

  private rumble(): void {
    if (this.vibration) this.manager.vibrate(45, 0.35, 0.15);
  }

  // ---- synthetic pointer ----

  /** Tells the page the cursor moved, like a real mouse move would. */
  private pointerMoved(): void {
    const { x, y } = this.cursor.pos;
    const target = deepElementFromPoint(x, y) ?? document.body;
    if (target !== this.hovered) {
      if (this.hovered !== null && this.hovered.isConnected) {
        this.dispatchMouse(this.hovered, "mouseout", x, y, 0);
      }
      this.hovered = target;
      this.dispatchMouse(target, "mouseover", x, y, 0);
    }
    this.dispatchPointer(target, "pointermove", x, y, 0);
    this.dispatchMouse(target, "mousemove", x, y, 0);
  }

  private clearHover(): void {
    this.hovered = null;
  }

  /** A on the map is a mouse click; over a HUD element it clicks that. */
  private click(): void {
    const game = this.game;
    if (game === null) return;
    const { x, y } = this.cursor.pos;
    const target = deepElementFromPoint(x, y);
    this.lastPadClickAt = performance.now();
    this.pointerMoved();
    this.cursor.pulse();
    this.rumble();
    if (
      target === null ||
      target === game.canvas ||
      game.canvas.contains(target)
    ) {
      this.dispatchPointer(game.canvas, "pointerdown", x, y, 0);
      this.dispatchPointer(game.canvas, "pointerup", x, y, 0);
      return;
    }
    this.dispatchPointer(target, "pointerdown", x, y, 0);
    this.dispatchMouse(target, "mousedown", x, y, 0);
    this.dispatchPointer(target, "pointerup", x, y, 0);
    this.dispatchMouse(target, "mouseup", x, y, 0);
    this.dispatchMouse(target, "click", x, y, 0);
  }

  private dispatchPointer(
    target: EventTarget,
    type: string,
    x: number,
    y: number,
    button: number,
  ): void {
    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: x,
      clientY: y,
      button,
      buttons: type === "pointerdown" ? 1 : 0,
      pointerId: PAD_POINTER_ID,
      pointerType: "mouse",
      isPrimary: true,
    };
    const Ctor: typeof MouseEvent =
      typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
    target.dispatchEvent(new Ctor(type, init));
  }

  private dispatchMouse(
    target: EventTarget,
    type: string,
    x: number,
    y: number,
    button: number,
  ): void {
    target.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: x,
        clientY: y,
        button,
        buttons: type === "mousedown" ? 1 : 0,
        movementX: type === "mousemove" ? 1 : 0,
        movementY: 0,
      }),
    );
  }

  // ---- menus around the cursor ----

  /** Select button: the player stats / leaderboard panel of the match HUD. */
  private toggleLeaderboard(): void {
    let host: Element | null = null;
    walkDeep(document.body, (el) => {
      if (host === null && el.tagName === "GAME-LEFT-SIDEBAR") host = el;
    });
    const h = host as Element | null;
    const button = h?.querySelector('[role="button"]') as HTMLElement | null;
    button?.click();
  }

  /**
   * D-pad left/right while the radial menu is open: moves the cursor to the
   * center of the next (or previous) slice, in clockwise order.
   */
  private cycleRadial(dir: 1 | -1): void {
    const container = document.querySelector<HTMLElement>(
      ".radial-menu-container",
    );
    if (container === null || container.style.display === "none") return;
    const svg = container.querySelector("svg");
    if (svg === null) return;
    const slices: { x: number; y: number; angle: number; el: Element }[] = [];
    const paths = svg.querySelectorAll("path");
    const box = svg.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i] as SVGPathElement;
      if (getComputedStyle(path).pointerEvents === "none") continue;
      const c = pathCenterOnScreen(path);
      if (c === null) continue;
      slices.push({
        x: c.x,
        y: c.y,
        angle: Math.atan2(c.y - cy, c.x - cx),
        el: path,
      });
    }
    if (slices.length === 0) return;
    // Clockwise from the top.
    const key = (a: number) => (a + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
    slices.sort((a, b) => key(a.angle) - key(b.angle));
    const under = deepElementFromPoint(this.cursor.pos.x, this.cursor.pos.y);
    let idx = slices.findIndex((s) => s.el === under);
    if (idx < 0) idx = dir === 1 ? -1 : 0;
    const next = slices[(idx + dir + slices.length) % slices.length];
    this.cursor.setPosition(next.x, next.y);
    this.pointerMoved();
  }
}

/** Center of an SVG shape in screen pixels: the mean of points on its outline. */
function pathCenterOnScreen(path: SVGPathElement): Vec2 | null {
  try {
    const total = path.getTotalLength();
    const ctm = path.getScreenCTM();
    if (!(total > 0) || ctm === null) return null;
    const samples = 16;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < samples; i++) {
      const p = path.getPointAtLength((total * i) / samples);
      sx += ctm.a * p.x + ctm.c * p.y + ctm.e;
      sy += ctm.b * p.x + ctm.d * p.y + ctm.f;
    }
    return { x: sx / samples, y: sy / samples };
  } catch {
    return null;
  }
}

let instance: GamepadController | null = null;

/** The page-wide controller, created and started on first use. */
export function getGamepadController(): GamepadController {
  if (instance === null) {
    instance = new GamepadController();
    instance.start();
  }
  return instance;
}

/** Called from the match input handler. Returns the detacher. */
export function attachGamepadGame(bindings: GameBindings): () => void {
  return getGamepadController().attachGame(bindings);
}

/** Test helper: drops the singleton. */
export function resetGamepadController(): void {
  instance?.stop();
  instance = null;
}
