import { html, LitElement } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { assetUrl } from "../../core/AssetUrls";
import {
  AudioCategory,
  getDefaultKeybinds,
  UserSettings,
} from "../../core/game/UserSettings";
import { highContrastEnabled, reduceMotionEnabled } from "../Accessibility";
import {
  getGamepadController,
  type GamepadController,
} from "../gamepad/GamepadController";
import { glyphSvg, type GlyphToken } from "../gamepad/GamepadHints";
import { isUsablePad, type PadFrame } from "../gamepad/GamepadManager";
import {
  chooseGlyphStyle,
  cleanPadName,
  type BridgePadType,
  type PadStyle,
} from "../gamepad/GamepadMapping";
import { queryBridgePadType } from "../gamepad/PadBridge";
import { padTesterSvg, updatePadTester } from "../gamepad/PadTester";
import {
  keybindConflicts,
  readUserKeybinds,
  UserKeybinds,
} from "../KeybindRules";
import { Platform } from "../Platform";
import { audioControls } from "../sound/CuePlayer";
import {
  formatKeyForDisplay,
  KEYBOARD_LAYOUT_READY_EVENT,
  translateText,
} from "../Utils";
import "./baseComponents/setting/SettingKeybind";
import "./baseComponents/setting/SettingSelect";
import "./baseComponents/setting/SettingSlider";
import "./baseComponents/setting/SettingToggle";
import {
  firstLaunchSteps,
  type FirstLaunchStep,
  type InputDevice,
} from "./FirstLaunchSteps";
import "./GraphicsCheck";

export interface FirstLaunchLanguageEntry {
  code: string;
  native: string;
  en: string;
  svg: string;
}

type Step = FirstLaunchStep;

// A real mouse event this soon after a pad press is Steam Input echoing the
// press as a click, not the mouse taking over.
const PAD_ECHO_MS = 600;
const PAD_TYPE_POLL_MS = 4000;

/** Fired on window when the first-launch setup closes. */
export const FIRST_LAUNCH_DONE_EVENT = "first-launch-done";

/**
 * Fired on document to start the guided training game (Main.ts handles it,
 * as for the play page's Training card).
 */
export const START_TUTORIAL_EVENT = "start-tutorial";

/** Where the master volume starts on a first launch. */
export const FIRST_LAUNCH_MASTER_VOLUME = 0.5;

/** The channels the sound step offers; the rest live in Settings > Audio. */
const AUDIO_CHANNELS: readonly AudioCategory[] = [
  "master",
  "music",
  "effects",
  "alerts",
];

/**
 * The keys a new player needs first; every other one lives in
 * Settings > Keybinds.
 */
export const FIRST_LAUNCH_KEYS: readonly { action: string; label: string }[] = [
  { action: "moveUp", label: "user_setting.move_up" },
  { action: "moveLeft", label: "user_setting.move_left" },
  { action: "moveDown", label: "user_setting.move_down" },
  { action: "moveRight", label: "user_setting.move_right" },
  { action: "zoomIn", label: "user_setting.zoom_in" },
  { action: "zoomOut", label: "user_setting.zoom_out" },
  { action: "centerCamera", label: "user_setting.center_camera" },
  { action: "attackRatioDown", label: "user_setting.attack_ratio_down" },
  { action: "attackRatioUp", label: "user_setting.attack_ratio_up" },
  { action: "boatAttack", label: "user_setting.boat_attack" },
  { action: "toggleView", label: "user_setting.toggle_view" },
  { action: "pauseGame", label: "user_setting.pause_game" },
];

// Longest the Test button stays disabled waiting for its cue.
const PREVIEW_CEILING_MS = 10_000;

/**
 * The Steam app's first screens after the studio splash: the language
 * (already set to the one Steam or the system reports, so most players only
 * press Continue), then the sound, then the graphics quality (measured by a
 * short test), then the main keys, and last the choice between a guided
 * training game (recommended: a new player learns the game there rather
 * than losing their first game without knowing why) and the menu.
 *
 * Picking a language switches the game to it at once (these screens
 * included, through LangSelector). Shown once: LangSelector opens it only
 * while no language has been saved, and the language is saved on the first
 * Continue. Keys are skipped on a touch device, which has none.
 */
@customElement("first-launch-language")
export class FirstLaunchLanguage extends LitElement {
  @property({ attribute: false }) languages: FirstLaunchLanguageEntry[] = [];
  // The language the player most likely reads (their Steam language, else
  // their system's), offered first; null when that is English.
  @property({ attribute: false }) suggested: string | null = null;
  @state() private selected = "en";
  @state() private step: Step = "language";
  @state() private keybinds: UserKeybinds = {};
  @state() private conflict: string | null = null;
  @state() private previewing = false;
  // Reopened from Settings: only this step, then closes.
  @property({ attribute: false }) only: Step | null = null;
  // The pad driver; the page-wide one unless a test brings its own.
  @property({ attribute: false }) padController: GamepadController | null =
    null;
  // A pad was detected (null: none yet), by its cleaned name.
  @state() private padName: string | null = null;
  // The pad was pressed or moved during the setup, not just plugged in.
  @state() private padUsed = false;
  @state() private lastDevice: InputDevice | null = null;
  @state() private bridgeType: BridgePadType | null = null;
  private padId = "";
  private pads: GamepadController | null = null;
  private stopFrames: (() => void) | null = null;
  private lastPadAt = -Infinity;
  private lastTypePoll = -Infinity;

  private readonly userSettings = new UserSettings();
  private readonly defaultKeybinds = getDefaultKeybinds(Platform.isMac);

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    // The game already runs in the suggested language: keep it selected.
    if (this.suggested !== null) this.selected = this.suggested;
    if (this.only !== null) this.step = this.only;
    else {
      this.userSettings.setAudioVolume("master", FIRST_LAUNCH_MASTER_VOLUME);
    }
    this.keybinds = readUserKeybinds(this.userSettings);
    document.addEventListener("keydown", this.onKeyDown);
    window.addEventListener(KEYBOARD_LAYOUT_READY_EVENT, this.onLayout);
    // B arrives as an Escape on window; capture so the page below (the
    // Settings modal) does not close with it.
    window.addEventListener("keydown", this.onEscape, true);
    window.addEventListener("gamepadconnected", this.onPadConnected);
    window.addEventListener("keydown", this.onKeyboardUsed, true);
    window.addEventListener("pointerdown", this.onMouseUsed, true);
    window.addEventListener("mousemove", this.onMouseUsed, true);
    this.addEventListener("gamepad-tab", this.onPadTab as EventListener);
    this.pads = this.padController ?? getGamepadController();
    this.stopFrames = this.pads.addFrameListener(this.onPadFrame);
    this.scanPads();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener(KEYBOARD_LAYOUT_READY_EVENT, this.onLayout);
    window.removeEventListener("keydown", this.onEscape, true);
    window.removeEventListener("gamepadconnected", this.onPadConnected);
    window.removeEventListener("keydown", this.onKeyboardUsed, true);
    window.removeEventListener("pointerdown", this.onMouseUsed, true);
    window.removeEventListener("mousemove", this.onMouseUsed, true);
    this.removeEventListener("gamepad-tab", this.onPadTab as EventListener);
    this.stopFrames?.();
    this.stopFrames = null;
  }

  // ---- pad detection ----

  /** A pad the browser already exposes: known by name, not yet used. */
  private scanPads() {
    const list =
      typeof navigator !== "undefined" &&
      typeof navigator.getGamepads === "function"
        ? navigator.getGamepads()
        : null;
    for (const pad of list ?? []) {
      if (isUsablePad(pad)) {
        this.notePad(pad.id, false);
        return;
      }
    }
  }

  private notePad(id: string, used: boolean) {
    if (id !== "") {
      this.padId = id;
      const name = cleanPadName(id);
      if (name !== this.padName) this.padName = name;
    } else {
      this.padName ??= "";
    }
    if (used) {
      this.lastPadAt = performance.now();
      this.padUsed = true;
      this.lastDevice = "pad";
    }
  }

  // Browsers fire this on the first press of a pad.
  private onPadConnected = (e: Event) =>
    this.notePad((e as GamepadEvent).gamepad?.id ?? "", true);

  private onPadFrame = (f: PadFrame, nowMs: number) => {
    if (f.activity) this.notePad(f.id, true);
    if (this.step !== "controller") return;
    updatePadTester(this, f);
    if (f.activity && nowMs - this.lastTypePoll > PAD_TYPE_POLL_MS) {
      this.lastTypePoll = nowMs;
      void this.pollBridge();
    }
  };

  private async pollBridge() {
    const type = await queryBridgePadType();
    if (type !== this.bridgeType) this.bridgeType = type;
  }

  private onKeyboardUsed = (e: KeyboardEvent) => {
    if (e.isTrusted && this.lastDevice !== "keyboard") {
      this.lastDevice = "keyboard";
    }
  };

  private onMouseUsed = (e: Event) => {
    if (!e.isTrusted || this.lastDevice === "keyboard") return;
    if (e.type === "mousemove") {
      const m = e as MouseEvent;
      if (m.movementX === 0 && m.movementY === 0) return;
    }
    if (performance.now() - this.lastPadAt < PAD_ECHO_MS) return;
    this.lastDevice = "keyboard";
  };

  /** B (Escape): back one step, or skip the first step. */
  private onEscape = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    // Only the pad sends an untrusted Escape; a real one is left alone
    // (it may cancel a key being bound), except to close the Settings run.
    if (e.isTrusted && this.only === null) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (this.only !== null) this.finish(false);
    else if (this.step === "language") this.next();
    else this.back();
  };

  /** LB / RB: the previous or next step. */
  private onPadTab = (e: CustomEvent<{ delta: -1 | 1 }>) => {
    e.preventDefault();
    if (e.detail.delta < 0) this.back();
    else if (this.step !== "ready" && this.only === null) this.next();
  };

  // The keys step shows the player's own letters once they are known.
  private onLayout = () => this.requestUpdate();

  private steps(): Step[] {
    return firstLaunchSteps({
      touch: Platform.isTouch,
      padUsed: this.padUsed,
      lastDevice: this.lastDevice,
      current: this.step,
      only: this.only,
    });
  }

  updated(changed: Map<string, unknown>) {
    if (changed.has("step")) {
      if (this.step === "controller") void this.pollBridge();
      // The pad drives the new step: put the ring on it when nothing is.
      const nav = this.pads?.navigator;
      if (nav && this.pads?.isPadActive() && nav.currentElement() === null) {
        nav.focusInitial();
      }
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    // On the keys step Enter may be the key being bound.
    if (e.key === "Enter" && this.step !== "keys") this.next();
  };

  private pick(code: string) {
    this.selected = code;
    window.dispatchEvent(
      new CustomEvent("language-selected", { detail: { lang: code } }),
    );
  }

  private next() {
    if (this.step === "language") {
      // Saves the choice even when it is the language the game started in.
      window.dispatchEvent(
        new CustomEvent("language-selected", {
          detail: { lang: this.selected },
        }),
      );
    }
    // Enter on the last step takes the recommended choice.
    if (this.step === "ready") {
      this.finish(true);
      return;
    }
    if (this.only !== null) {
      this.finish(false);
      return;
    }
    const steps = this.steps();
    this.conflict = null;
    this.step = steps[steps.indexOf(this.step) + 1];
  }

  /** Closes the setup, into the guided training game or the menu. */
  private finish(training: boolean) {
    this.dispatchEvent(new CustomEvent("close"));
    // Reopened from Settings: the first-launch flow is not starting again.
    if (this.only !== null) return;
    window.dispatchEvent(new Event(FIRST_LAUNCH_DONE_EVENT));
    if (training) {
      // After the overlay is gone, so the game starts on a clean page.
      setTimeout(() =>
        document.dispatchEvent(new CustomEvent(START_TUTORIAL_EVENT)),
      );
    }
  }

  private back() {
    const steps = this.steps();
    const at = steps.indexOf(this.step);
    if (at > 0) {
      this.conflict = null;
      this.step = steps[at - 1];
    }
  }

  private ordered(): FirstLaunchLanguageEntry[] {
    const first = [this.suggested, "en"].filter(
      (code, i, all): code is string =>
        code !== null && all.indexOf(code) === i,
    );
    const head = first
      .map((code) => this.languages.find((l) => l.code === code))
      .filter((l): l is FirstLaunchLanguageEntry => l !== undefined);
    const rest = this.languages
      .filter((l) => !first.includes(l.code))
      .sort((a, b) => a.en.localeCompare(b.en));
    return [...head, ...rest];
  }

  private setVolume(
    category: AudioCategory,
    e: CustomEvent<{ value: number }>,
  ) {
    this.userSettings.setAudioVolume(category, e.detail.value / 100);
    this.requestUpdate();
  }

  private async testSound() {
    const controls = audioControls();
    if (controls === null || this.previewing) return;
    this.previewing = true;
    let ceiling: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        controls.previewCue("effects"),
        new Promise<void>((resolve) => {
          ceiling = setTimeout(resolve, PREVIEW_CEILING_MS);
        }),
      ]);
    } catch (error) {
      console.warn("Failed to play audio preview", error);
    } finally {
      if (ceiling !== undefined) clearTimeout(ceiling);
      this.previewing = false;
    }
  }

  private changeKey(
    e: CustomEvent<{
      action: string;
      value: string;
      key: string;
      prevValue?: string;
    }>,
  ) {
    const { action, value, key, prevValue } = e.detail;
    if (keybindConflicts(this.defaultKeybinds, this.keybinds, action, value)) {
      this.conflict = formatKeyForDisplay(key || value);
      const element = this.querySelector<HTMLElement & { value: string }>(
        `setting-keybind[action="${action}"]`,
      );
      if (element) element.value = prevValue ?? this.defaultKeybinds[action];
      return;
    }
    this.conflict = null;
    this.keybinds = { ...this.keybinds, [action]: { value, key } };
    this.userSettings.setKeybinds(this.keybinds);
  }

  private keyValue(action: string): string | undefined {
    const entry = this.keybinds[action];
    if (!entry) return undefined;
    return entry.value === "Null" ? "" : entry.value || undefined;
  }

  private keyDisplay(action: string): string {
    const entry = this.keybinds[action];
    if (!entry) return formatKeyForDisplay(this.defaultKeybinds[action] ?? "");
    return entry.key || formatKeyForDisplay(entry.value || "");
  }

  private renderProgress() {
    const steps = this.steps();
    const at = steps.indexOf(this.step);
    return html`
      <ol
        class="flex items-center gap-2"
        aria-label="${at + 1}/${steps.length}"
      >
        ${steps.map(
          (step, i) => html`
            <li class="flex items-center gap-2">
              ${i > 0
                ? html`<span
                    class="h-px w-8 ${i <= at
                      ? "bg-emerald-400/70"
                      : "bg-white/15"}"
                  ></span>`
                : null}
              <span
                class="flex items-center gap-2 text-sm font-semibold ${i === at
                  ? "text-white"
                  : i < at
                    ? "text-emerald-300/80"
                    : "text-white/35"}"
                aria-current=${i === at ? "step" : "false"}
              >
                <span
                  class="flex size-6 items-center justify-center rounded-full border text-xs ${i ===
                  at
                    ? "border-emerald-400 bg-emerald-500/20"
                    : i < at
                      ? "border-emerald-400/50"
                      : "border-white/20"}"
                  >${i + 1}</span
                >
                ${translateText(`first_launch.step_${step}`)}
              </span>
            </li>
          `,
        )}
      </ol>
    `;
  }

  private renderLanguage() {
    return html`
      <div class="text-center">
        <h1
          id="first-launch-title"
          class="font-display text-3xl font-bold text-balance"
        >
          ${translateText("first_launch.title")}
        </h1>
        <p class="mt-2 text-sm text-white/60 text-balance">
          ${translateText("first_launch.subtitle")}
        </p>
      </div>

      <ul
        class="grid max-h-[50vh] w-full grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3 lg:grid-cols-5"
      >
        ${this.ordered().map((lang) => {
          const selected = lang.code === this.selected;
          return html`<li>
            <button
              type="button"
              data-lang=${lang.code}
              aria-pressed=${selected}
              @click=${() => this.pick(lang.code)}
              class="flex w-full items-center gap-3 rounded-md border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 ${selected
                ? "border-emerald-400/70 bg-emerald-500/15"
                : "border-white/10 bg-black/30 hover:border-white/25 hover:bg-white/[0.04]"}"
            >
              <img
                src=${assetUrl(`flags/${lang.svg}.svg`)}
                alt=""
                class="h-6 w-8 shrink-0 rounded-sm object-cover"
                draggable="false"
              />
              <span class="flex min-w-0 flex-col">
                <span class="truncate font-display font-semibold"
                  >${lang.native}</span
                >
                <span class="truncate text-xs text-white/50"
                  >${lang.code === this.suggested
                    ? translateText("first_launch.suggested")
                    : lang.en}</span
                >
              </span>
            </button>
          </li>`;
        })}
      </ul>
    `;
  }

  private renderAudio() {
    const controls = audioControls();
    const audible = controls?.isAudible("effects") ?? false;
    return html`
      <div class="text-center">
        <h1
          id="first-launch-title"
          class="font-display text-3xl font-bold text-balance"
        >
          ${translateText("first_launch.audio_title")}
        </h1>
        <p class="mt-2 text-sm text-white/60 text-balance">
          ${translateText("first_launch.audio_subtitle")}
        </p>
      </div>

      <div class="flex w-full max-w-2xl flex-col gap-2" data-first-launch-audio>
        ${AUDIO_CHANNELS.map(
          (category) => html`
            <setting-slider
              label=${translateText(`user_setting.audio_${category}`)}
              description=${translateText(
                `user_setting.audio_${category}_desc`,
              )}
              id="first-launch-${category}"
              min="0"
              max="100"
              unit=""
              .value=${Math.round(
                this.userSettings.audioVolume(category) * 100,
              )}
              @change=${(e: CustomEvent<{ value: number }>) =>
                this.setVolume(category, e)}
            ></setting-slider>
          `,
        )}
        ${controls !== null
          ? html`<div class="flex justify-end">
              <button
                type="button"
                data-first-launch-test
                class="rounded-md border border-white/15 px-4 py-2 text-sm font-semibold text-white transition-colors ${audible &&
                !this.previewing
                  ? "bg-white/5 hover:bg-white/15"
                  : "cursor-not-allowed opacity-40"}"
                ?disabled=${!audible || this.previewing}
                @click=${() => this.testSound()}
              >
                ${translateText("first_launch.audio_test")}
              </button>
            </div>`
          : null}
      </div>
    `;
  }

  private renderGraphics() {
    return html`
      <div class="text-center">
        <h1
          id="first-launch-title"
          class="font-display text-3xl font-bold text-balance"
        >
          ${translateText("graphics_check.title")}
        </h1>
        <p class="mt-2 text-sm text-white/60 text-balance">
          ${translateText("graphics_check.subtitle")}
        </p>
      </div>

      <div class="w-full max-w-3xl">
        <graphics-check autostart></graphics-check>
      </div>
    `;
  }

  private glyphStyle(): PadStyle {
    return chooseGlyphStyle(
      this.userSettings.gamepadButtonIcons(),
      this.bridgeType,
      this.padId,
    );
  }

  private glyphs(tokens: GlyphToken[], style: PadStyle) {
    return html`<span class="inline-flex items-center gap-0.5"
      >${unsafeHTML(tokens.map((g) => glyphSvg(g, style)).join(""))}</span
    >`;
  }

  private renderController() {
    const style = this.glyphStyle();
    const setting = this.userSettings.gamepadButtonIcons();
    const kind =
      style === "playstation"
        ? translateText("user_setting.controller_icons_playstation")
        : translateText("user_setting.controller_icons_xbox");
    const name =
      this.padName === null
        ? null
        : this.padName !== ""
          ? this.padName
          : translateText("first_launch.controller_generic");
    const controls: { glyphs: GlyphToken[]; key: string }[] = [
      { glyphs: ["south"], key: "gamepad.hint_click" },
      { glyphs: ["east"], key: "gamepad.hint_cancel" },
      { glyphs: ["west"], key: "gamepad.hint_build" },
      { glyphs: ["north"], key: "gamepad.hint_radial" },
      { glyphs: ["stickR", "stickL"], key: "first_launch.controller_sticks" },
      { glyphs: ["lt", "rt"], key: "gamepad.hint_zoom" },
      { glyphs: ["start"], key: "gamepad.hint_menu" },
    ];
    return html`
      <div class="text-center">
        <h1
          id="first-launch-title"
          class="font-display text-3xl font-bold text-balance"
        >
          ${translateText("first_launch.controller_title")}
        </h1>
        <p class="mt-2 text-sm text-white/60 text-balance">
          ${translateText("first_launch.controller_subtitle")}
        </p>
      </div>

      <div
        class="grid max-h-[52vh] w-full max-w-4xl grid-cols-1 gap-4 overflow-y-auto p-1 lg:grid-cols-2"
        data-first-launch-controller
      >
        <div class="flex flex-col items-center gap-3">
          <p
            class="text-sm font-semibold ${name !== null
              ? "text-emerald-300"
              : "text-white/60"}"
            data-pad-name
            role="status"
          >
            ${name !== null
              ? translateText("first_launch.controller_detected", { name })
              : translateText("first_launch.controller_waiting")}
          </p>
          <div
            class="flex w-full justify-center rounded-lg border border-white/10 bg-black/30 p-4"
            data-pad-tester
          >
            ${unsafeHTML(
              padTesterSvg(style, {
                highContrast: highContrastEnabled(),
                smooth: !reduceMotionEnabled(),
              }),
            )}
          </div>
          <div
            class="flex flex-wrap items-center justify-center gap-2 text-sm text-white/70"
            data-pad-preview
          >
            <span>${translateText("first_launch.controller_preview")}</span>
            ${this.glyphs(["south", "east", "west", "north"], style)}
            <span class="font-semibold text-white">${kind}</span>
          </div>
        </div>

        <div class="flex flex-col gap-2">
          <setting-select
            label=${translateText("user_setting.controller_button_icons")}
            description=${translateText(
              "user_setting.controller_button_icons_desc",
            )}
            id="first-launch-button-icons"
            .options=${[
              {
                value: "auto",
                label: translateText("user_setting.controller_icons_auto"),
              },
              {
                value: "xbox",
                label: translateText("user_setting.controller_icons_xbox"),
              },
              {
                value: "playstation",
                label: translateText(
                  "user_setting.controller_icons_playstation",
                ),
              },
            ]}
            .value=${setting}
            @change=${(e: CustomEvent<{ value: string }>) => {
              const v = e.detail?.value;
              if (v !== "auto" && v !== "xbox" && v !== "playstation") return;
              this.userSettings.setGamepadButtonIcons(v);
              this.requestUpdate();
            }}
          ></setting-select>
          <setting-slider
            label=${translateText("user_setting.controller_cursor_speed")}
            description=${translateText(
              "user_setting.controller_cursor_speed_desc",
            )}
            id="first-launch-cursor-speed"
            min="40"
            max="250"
            step="5"
            .value=${Math.round(this.userSettings.gamepadCursorSpeed() * 100)}
            @change=${(e: CustomEvent<{ value: number }>) => {
              const v = e.detail?.value;
              if (typeof v === "number") {
                this.userSettings.setGamepadCursorSpeed(v / 100);
              }
            }}
          ></setting-slider>
          <setting-slider
            label=${translateText("user_setting.controller_dead_zone")}
            description=${translateText(
              "user_setting.controller_dead_zone_desc",
            )}
            id="first-launch-dead-zone"
            min="5"
            max="40"
            .value=${Math.round(this.userSettings.gamepadDeadZone() * 100)}
            @change=${(e: CustomEvent<{ value: number }>) => {
              const v = e.detail?.value;
              if (typeof v === "number") {
                this.userSettings.setGamepadDeadZone(v / 100);
              }
            }}
          ></setting-slider>
          <setting-toggle
            label=${translateText("user_setting.controller_vibration")}
            description=${translateText(
              "user_setting.controller_vibration_desc",
            )}
            id="first-launch-vibration"
            .checked=${this.userSettings.gamepadVibration()}
            @change=${() =>
              this.userSettings.setGamepadVibration(
                !this.userSettings.gamepadVibration(),
              )}
          ></setting-toggle>
        </div>

        <div class="lg:col-span-2" data-pad-controls>
          <h2
            class="mb-2 text-xs font-bold uppercase tracking-wider text-white/50"
          >
            ${translateText("first_launch.controller_controls")}
          </h2>
          <ul
            class="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            ${controls.map(
              (c) =>
                html`<li class="flex items-center gap-2 text-sm">
                  ${this.glyphs(c.glyphs, style)}
                  <span class="text-white/80">${translateText(c.key)}</span>
                </li>`,
            )}
          </ul>
        </div>
      </div>
    `;
  }

  private renderReady() {
    const choice = (
      training: boolean,
      icon: unknown,
      title: string,
      desc: string,
    ) =>
      html`<button
        type="button"
        data-first-launch-choice=${training ? "training" : "menu"}
        @click=${() => this.finish(training)}
        class="group flex flex-1 flex-col items-start gap-3 rounded-lg border p-5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${training
          ? "border-emerald-400/60 bg-emerald-500/[0.12] hover:bg-emerald-500/20"
          : "border-white/10 bg-black/30 hover:border-white/25 hover:bg-white/[0.04]"}"
      >
        <span class="flex w-full items-center gap-3">
          ${icon}
          ${training
            ? html`<span
                class="ml-auto rounded-sm bg-emerald-400/20 px-2 py-0.5 text-xs font-semibold text-emerald-200"
                >${translateText("first_launch.ready_recommended")}</span
              >`
            : null}
        </span>
        <span class="font-display text-xl font-bold text-balance"
          >${title}</span
        >
        <span class="text-sm leading-snug text-white/65">${desc}</span>
      </button>`;
    // A flag planted on conquered ground: the training game.
    const trainingIcon = html`<svg
      viewBox="0 0 32 32"
      class="size-8 shrink-0 text-emerald-300"
      aria-hidden="true"
    >
      <path
        d="M4 26h24"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
      />
      <path
        d="M11 26V5"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
      />
      <path d="M12 6h13l-3.5 4.5L25 15H12z" fill="currentColor" />
    </svg>`;
    // Four tiles: the menu's modes.
    const menuIcon = html`<svg
      viewBox="0 0 32 32"
      class="size-8 shrink-0 text-white/70"
      aria-hidden="true"
    >
      <rect x="5" y="5" width="9.5" height="9.5" rx="2" fill="currentColor" />
      <rect
        x="17.5"
        y="5"
        width="9.5"
        height="9.5"
        rx="2"
        fill="currentColor"
        opacity="0.55"
      />
      <rect
        x="5"
        y="17.5"
        width="9.5"
        height="9.5"
        rx="2"
        fill="currentColor"
        opacity="0.55"
      />
      <rect
        x="17.5"
        y="17.5"
        width="9.5"
        height="9.5"
        rx="2"
        fill="currentColor"
        opacity="0.3"
      />
    </svg>`;
    return html`
      <div class="text-center">
        <h1
          id="first-launch-title"
          class="font-display text-3xl font-bold text-balance"
        >
          ${translateText("first_launch.ready_title")}
        </h1>
        <p class="mt-2 text-sm text-white/60 text-balance">
          ${translateText("first_launch.ready_subtitle")}
        </p>
      </div>

      <div
        class="flex w-full max-w-3xl flex-col gap-3 md:flex-row"
        data-first-launch-ready
      >
        ${choice(
          true,
          trainingIcon,
          translateText("first_launch.ready_training"),
          translateText("first_launch.ready_training_desc"),
        )}
        ${choice(
          false,
          menuIcon,
          translateText("first_launch.ready_menu"),
          translateText("first_launch.ready_menu_desc"),
        )}
      </div>
    `;
  }

  private renderKeys() {
    return html`
      <div class="text-center">
        <h1
          id="first-launch-title"
          class="font-display text-3xl font-bold text-balance"
        >
          ${translateText("first_launch.keys_title")}
        </h1>
        <p class="mt-2 text-sm text-white/60 text-balance">
          ${translateText("first_launch.keys_subtitle")}
        </p>
      </div>

      <div
        class="grid max-h-[50vh] w-full grid-cols-1 gap-2 overflow-y-auto p-1 lg:grid-cols-2"
        data-first-launch-keys
      >
        ${FIRST_LAUNCH_KEYS.map(
          ({ action, label }) => html`
            <setting-keybind
              action=${action}
              label=${translateText(label, { amount: 10 })}
              .defaultKey=${this.defaultKeybinds[action]}
              .value=${this.keyValue(action)}
              .display=${this.keyDisplay(action)}
              @change=${this.changeKey}
            ></setting-keybind>
          `,
        )}
      </div>
      ${this.conflict !== null
        ? html`<p class="text-sm font-medium text-red-300" role="alert">
            ${translateText("user_setting.keybind_conflict_error", {
              key: this.conflict,
            })}
          </p>`
        : null}
    `;
  }

  render() {
    const body =
      this.step === "language"
        ? this.renderLanguage()
        : this.step === "audio"
          ? this.renderAudio()
          : this.step === "graphics"
            ? this.renderGraphics()
            : this.step === "controller"
              ? this.renderController()
              : this.step === "keys"
                ? this.renderKeys()
                : this.renderReady();
    return html`
      <div
        role="dialog"
        aria-modal="true"
        data-gamepad-modal
        aria-labelledby="first-launch-title"
        class="fixed inset-0 z-[10030] flex items-center justify-center overflow-hidden bg-[#050b09] p-4 text-white"
      >
        <div
          class="territory-mesh absolute inset-0 bg-emerald-500/[0.05] [mask-image:radial-gradient(ellipse_at_50%_20%,#000,transparent_70%)]"
          aria-hidden="true"
        ></div>
        <div
          class="absolute inset-x-0 top-0 h-[45vh] bg-[radial-gradient(ellipse_at_50%_0%,rgb(16_185_129/0.18),transparent_70%)]"
          aria-hidden="true"
        ></div>

        <div class="relative flex w-full max-w-5xl flex-col items-center gap-6">
          <img
            src=${assetUrl("images/TerritoriumLogo.svg")}
            alt="Territorium"
            class="h-10 w-auto"
            draggable="false"
          />
          ${this.steps().length > 1 ? this.renderProgress() : null} ${body}

          <div class="flex items-center gap-3">
            ${this.step !== this.steps()[0]
              ? html`<button
                  type="button"
                  data-first-launch-back
                  @click=${() => this.back()}
                  class="rounded-md border border-white/15 bg-white/[0.04] px-6 py-3 font-display text-base font-semibold text-white/80 transition-colors hover:border-white/30 hover:text-white"
                >
                  ${translateText("first_launch.back")}
                </button>`
              : null}
            ${this.step !== "ready"
              ? html`<button
                  type="button"
                  data-first-launch-continue
                  @click=${() => this.next()}
                  class="min-w-56 rounded-md bg-capital px-10 py-3 font-display text-base font-bold text-capital-ink transition-colors hover:bg-capital-light"
                >
                  ${translateText(
                    this.only !== null
                      ? "first_launch.done"
                      : "first_launch.continue",
                  )}
                </button>`
              : null}
          </div>
        </div>
      </div>
    `;
  }
}

/**
 * Opens the controller step alone, over the current page (Settings >
 * Controller). It closes on Done or B and starts nothing else.
 */
export function openControllerSetup(): FirstLaunchLanguage {
  const overlay = document.createElement(
    "first-launch-language",
  ) as FirstLaunchLanguage;
  overlay.only = "controller";
  overlay.addEventListener("close", () => overlay.remove());
  document.body.appendChild(overlay);
  return overlay;
}
