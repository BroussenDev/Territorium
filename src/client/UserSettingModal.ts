import { html, nothing, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { formatKeyForDisplay, translateText } from "../client/Utils";
import type { MapLayer } from "../core/game/TerrainMapLoader";
import {
  AudioCategory,
  getDefaultKeybinds,
  GRAPHICS_KEY,
  USER_SETTINGS_CHANGED_EVENT,
  UserSettings,
} from "../core/game/UserSettings";
import { reduceMotionEnabled } from "./Accessibility";
import { SettingKeybind } from "./components/baseComponents/setting/SettingKeybind";
import "./components/baseComponents/setting/SettingNumber";
import "./components/baseComponents/setting/SettingSelect";
import { SettingSelect } from "./components/baseComponents/setting/SettingSelect";
import "./components/baseComponents/setting/SettingSlider";
import "./components/baseComponents/setting/SettingToggle";
import { BaseModal } from "./components/BaseModal";
import type { GraphicsAdvancedSettings } from "./components/GraphicsAdvancedSettings";
import type { AccountManagePanel } from "./components/SettingsAccountPanels";
import { modalHeader } from "./components/ui/ModalHeader";
import {
  desktopDisplay,
  DISPLAY_SETTLE_TIMEOUT_MS,
  isDisplaySnapshot,
  selectedDisplayId,
  UI_SCALE_OPTIONS,
  uiScaleOptions,
  type DesktopDisplayInfo,
  type DesktopDisplayPrefsPatch,
  type DesktopDisplaySnapshot,
} from "./DesktopDisplay";
import {
  composeVersionDisplay,
  desktopVersion,
  isDesktopShell,
} from "./DesktopShell";
import { currentGameVersion } from "./GameVersion";
import { keybindConflicts, readUserKeybinds } from "./KeybindRules";
import type { LangSelector } from "./LangSelector";
import { consumeLinkResult } from "./LinkResult";
import { pushMapLayerState } from "./MapLayerSettings";
import { Platform } from "./Platform";
import {
  availableRows,
  groupRowsByTab,
  resetSection,
  searchRows,
  sectionsOfTab,
} from "./settings/SettingsRegistry";
import {
  resolveSettingsTab,
  SETTINGS_TAB_LABEL_KEYS,
  SETTINGS_TAB_ORDER,
  type SettingRowDef,
  type SettingsHost,
  type SettingsSectionDef,
  type SettingsTabKey,
} from "./settings/SettingsTypes";
import type { AudioControls } from "./sound/CuePlayer";
import { audioControls, playCue } from "./sound/CuePlayer";
import type { CueCategory } from "./sound/Sounds";
import type { UIState } from "./UIState";

/**
 * Logged with no payload, ever.
 *
 * A display snapshot is not sensitive, but this runs in the Steam build
 * alongside code that handles account and purchase identifiers, and "log the
 * object you were given" is the habit that leaks them. The failure is also
 * not actionable by the player — the tab keeps rendering the last state it
 * could read — so a fixed breadcrumb is the whole of what a log is worth here.
 */
function warnDisplayBridgeFailure(): void {
  console.warn("[display] bridge call failed");
}

/**
 * Rows that get a Test button. Master is tested by every other button and
 * music is already playing, so neither is previewable. Ambience is previewable
 * in principle but AudioMixer.previewCue("ambience") resolves without playing
 * — an ambience loop has no natural end — so a button there would do nothing.
 */
const PREVIEWABLE: readonly CueCategory[] = ["effects", "alerts", "interface"];

/**
 * Longest a Test button stays disabled waiting for its cue. Comfortably past
 * the longest preview cue; it only ever fires when a preview cannot settle.
 */
const PREVIEW_CEILING_MS = 10_000;

@customElement("user-setting")
export class UserSettingModal extends BaseModal implements SettingsHost {
  private currentUiScale: number | undefined;
  protected routerName: string | undefined = "settings";

  /**
   * Also set on the in-game instance by GameRenderer. The HUD's own attack
   * ratio slider is session-only — it never writes UserSettings — so in a
   * running game the live ratio is the one in UIState, not the stored one.
   */
  public uiState?: UIState;

  // ---- Graphics: the running game's map layers ----
  //
  // Also set on the in-game instance by GameRenderer. Every other graphics
  // option is stored under one settings key that ClientGameRunner watches, so
  // a running game follows it with no reference here; map layers are the
  // exception. Their control set comes from the current map, and the renderer
  // does not re-read their visibility or alpha from settings after startup —
  // so the layer rows exist only where a game hands them over, and every
  // change to the graphics key re-pushes them through these callbacks.

  /** Map layers for the current game. Empty on the page instance. */
  public mapLayers: MapLayer[] = [];

  /** Callback to toggle layer visibility on the renderer. */
  public onLayerVisibilityChange:
    | ((layerId: string, visible: boolean) => void)
    | null = null;

  /** Callback to set layer alpha on the renderer. */
  public onLayerAlphaChange: ((layerId: string, alpha: number) => void) | null =
    null;

  private userSettings: UserSettings = new UserSettings();
  readonly defaultKeybinds = getDefaultKeybinds(Platform.isMac);

  // Optional "return to where you came from" callback, supplied by the caller
  // of open() and invoked once on close. The in-game menu uses it to reappear.
  private onReturn?: () => void;

  @state() private keySequence: string[] = [];
  @state() graphicsAdvancedOpen = false;
  @state() graphicsCheckOpen = false;
  @state() showEasterEggSettings = false;

  // ---- Search, tabs and per-tab state ----

  /** What the player typed in the search field; kept across tab switches. */
  @state() private searchQuery = "";

  /**
   * Bumped by "Reset this section". The rows are keyed on it, so they are
   * rebuilt from the stored values: a setting component keeps the value the
   * player last gave it, which a plain re-render would not overwrite.
   */
  @state() private resetEpoch = 0;

  /** The tab showing now, to save its scroll position when it is left. */
  private shownTab: string | null = null;
  private readonly tabScroll = new Map<string, number>();

  /**
   * The last tab any Settings screen was on: the page and the in-game
   * instance share it, so the screen reopens where the player left it.
   */
  private static sessionTab: SettingsTabKey | null = null;

  @state() private userKeybinds: Record<
    string,
    { value: string; key: string }
  > = {};

  // ---- Display state (desktop shell only) ----
  //
  // Every field here is inert on the web: displayBridgeAvailable() is false
  // when desktopDisplay() is null, so the rows never exist and no bridge
  // reference is ever evaluated.

  /** The shell's last readable snapshot; null until the first one arrives. */
  @state() private display: DesktopDisplaySnapshot | null = null;

  /** True from a write leaving until the shell reports back, or the ceiling. */
  @state() private displayBusy = false;

  // The bridge's own unsubscribe. Called on close, on leaving the tab, and
  // before every subscribe — so repeated opens cannot stack listeners.
  private displayUnsubscribe: (() => void) | null = null;

  // Bumped on every write and on every leave. A bridge response carrying a
  // stale id is dropped, so a slow first patch cannot overwrite what a later
  // one already settled, and nothing in flight when the tab closed can land
  // on the next open.
  private displayRequestId = 0;

  private displaySettleTimer: ReturnType<typeof setTimeout> | undefined;

  connectedCallback() {
    super.connectedCallback();
    // Only the inline page instance owns the #modal=settings URL state. The
    // in-game instance must not touch the hash: Main's popstate handler treats
    // a hash change during a match as a request to leave the game.
    if (!this.inline) {
      this.routerName = undefined;
    }
    this.loadKeybindsFromStorage();
    globalThis.addEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${GRAPHICS_KEY}`,
      this.onGraphicsChanged,
    );
  }

  disconnectedCallback() {
    globalThis.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${GRAPHICS_KEY}`,
      this.onGraphicsChanged,
    );
    window.removeEventListener("keydown", this.handleEasterEggKey);
    // An element torn down without close() being called (the in-game instance
    // when the match ends) would otherwise leave the bridge holding a
    // callback into a dead component.
    this.leaveDisplayTab();
    super.disconnectedCallback();
  }

  /**
   * The single place layer state reaches the renderer.
   *
   * It belongs here rather than in the advanced graphics body because that
   * body only exists while the Advanced fold is open, and a preset picked or a
   * configuration imported with the fold collapsed changes layers just the
   * same. Off a game the callbacks are null and this is a no-op.
   */
  private readonly onGraphicsChanged = () => {
    pushMapLayerState(
      this.userSettings.graphicsOverrides(),
      this.mapLayers,
      this.onLayerVisibilityChange,
      this.onLayerAlphaChange,
    );
  };

  private loadKeybindsFromStorage() {
    this.userKeybinds = readUserKeybinds(this.userSettings);
  }

  onKeybindChange(
    e: CustomEvent<{
      action: string;
      value: string;
      key: string;
      prevValue?: string;
    }>,
  ) {
    const { action, value, key, prevValue } = e.detail;

    if (
      keybindConflicts(this.defaultKeybinds, this.userKeybinds, action, value)
    ) {
      const displayKey = formatKeyForDisplay(key || value);
      window.dispatchEvent(
        new CustomEvent("show-message", {
          detail: {
            message: html`
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="h-6 w-6 text-red-500 inline-block align-middle mr-2"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              <span class="font-medium">
                ${(() => {
                  const placeholder = "__KEY__";
                  const message = translateText(
                    "user_setting.keybind_conflict_error",
                    { key: placeholder },
                  );
                  const [prefix, suffix] = message.split(placeholder);
                  return html`${prefix}<span
                      class="font-mono font-bold bg-white/10 px-1.5 py-0.5 rounded text-red-200 mx-1 border border-white/10"
                      >${displayKey}</span
                    >${suffix || ""}`;
                })()}
              </span>
            `,
            color: "red",
            duration: 3000,
          },
        }),
      );

      const element = this.renderRoot.querySelector<SettingKeybind>(
        `setting-keybind[action="${action}"]`,
      );
      if (element) {
        element.value = prevValue ?? this.defaultKeybinds[action] ?? "";
        element.requestUpdate();
      }
      return;
    }

    this.userKeybinds = {
      ...this.userKeybinds,
      [action]: { value: value, key: key },
    };
    this.userSettings.setKeybinds(this.userKeybinds);
  }

  keyValue(action: string): string | undefined {
    const entry = this.userKeybinds[action];
    if (!entry) return undefined;
    const normalizedValue = entry.value;
    if (normalizedValue === "Null") return "";
    return normalizedValue || undefined;
  }

  keyChar(action: string): string {
    const entry = this.userKeybinds[action];
    if (!entry) return formatKeyForDisplay(this.defaultKeybinds[action] || "");
    return entry.key || formatKeyForDisplay(entry.value || "");
  }

  private handleEasterEggKey = (e: KeyboardEvent) => {
    if (!this.isModalOpen || this.showEasterEggSettings) return;

    // Validate that the event target is inside this component. A key sent by
    // code (the gamepad's Escape) has the window or no node as its target.
    const target = e.target;
    if (!(target instanceof Node) || !this.contains(target)) {
      return;
    }
    // Typing in the search field is not a secret code.
    if (target instanceof HTMLInputElement) return;

    const key = e.key.toLowerCase();
    const nextSequence = [...this.keySequence, key].slice(-4);
    this.keySequence = nextSequence;

    if (nextSequence.join("") === "evan") {
      this.triggerEasterEgg();
      this.keySequence = [];
    }
  };

  private triggerEasterEgg() {
    console.log("🪺 Setting~ unlocked by EVAN combo!");
    this.showEasterEggSettings = true;
    const popup = document.createElement("div");
    popup.className =
      "fixed top-10 left-1/2 p-4 px-6 bg-black/80 text-white text-xl rounded-xl animate-fadePop z-[9999]";
    popup.textContent = "🎉 You found a secret setting!";
    document.body.appendChild(popup);

    setTimeout(() => {
      popup.remove();
    }, 5000);
  }

  get settings(): UserSettings {
    return this.userSettings;
  }

  refresh(): void {
    this.requestUpdate();
  }

  goToTab(tab: SettingsTabKey): void {
    this.onTabClick(tab);
  }

  /** The ratio the player is actually attacking with right now. */
  currentAttackRatio(): number {
    return this.uiState?.attackRatio ?? this.userSettings.attackRatio();
  }

  // A slider handler writes the setting and stops. AudioMixer follows
  // USER_SETTINGS_CHANGED_EVENT for that key, which reaches the menu theme on
  // this page and a running game's music alike — no volume event, no bus, and
  // so no second EventBus for the home page to be missing.
  private sliderAudio(
    category: AudioCategory,
    e: CustomEvent<{ value: number }>,
  ) {
    const value = e.detail?.value;
    if (typeof value !== "number") {
      console.warn("Slider event missing detail.value", e);
      return;
    }
    this.userSettings.setAudioVolume(category, value / 100);
    this.playSliderTick();
    this.requestUpdate();
  }

  // @change fires throughout a drag; rate-limit the tick so dragging sounds
  // like a ratchet rather than a buzz.
  private lastSliderTickMs = 0;

  /**
   * Only ever reached from a slider's `change` handler, which `setting-slider`
   * dispatches from its `@input` — a user drag. Setting `.value`
   * programmatically never routes through here, so the tick cannot fire on a
   * re-render. Via CuePlayer so this modal does not drag howler into every
   * test that mounts it.
   */
  private playSliderTick() {
    const now = Date.now();
    if (now - this.lastSliderTickMs < 150) return;
    this.lastSliderTickMs = now;
    playCue("slider");
  }

  /**
   * Channels with a preview cue in flight. A button stays disabled until its
   * own cue finishes, so a player cannot stack copies of it.
   */
  @state() private previewing: ReadonlySet<CueCategory> = new Set();

  private async playTestCue(category: CueCategory) {
    const controls = audioControls();
    if (controls === null || this.previewing.has(category)) return;
    this.previewing = new Set([...this.previewing, category]);
    let ceiling: ReturnType<typeof setTimeout> | undefined;
    try {
      // A cue whose asset fails to load or play settles neither `end` nor
      // `stop` in Howler, so previewCue would never resolve and the button
      // would stay disabled for the life of the page. Race a ceiling so the
      // worst case is one dead press, not a permanently dead button.
      await Promise.race([
        controls.previewCue(category),
        new Promise<void>((resolve) => {
          ceiling = setTimeout(resolve, PREVIEW_CEILING_MS);
        }),
      ]);
    } catch (error) {
      // The cue is a convenience; a failed preview must not break the tab.
      console.warn("Failed to play audio preview", error);
    } finally {
      if (ceiling !== undefined) clearTimeout(ceiling);
      const remaining = new Set(this.previewing);
      remaining.delete(category);
      this.previewing = remaining;
    }
  }

  /** What the Test button of a volume row needs: label, state and hint. */
  private testButtonProps(controls: AudioControls, category: CueCategory) {
    // isAudible gates on master before the channel, so with master at 0 every
    // button would otherwise read "turn this category up", blaming a slider
    // that is already up. The master row has no Test button, so that hint
    // cannot even be followed.
    const masterMuted = !controls.isAudible("master");
    const muted = masterMuted || !controls.isAudible(category);
    const hint = masterMuted
      ? "user_setting.audio_test_master_muted"
      : "user_setting.audio_test_muted";
    const pending = this.previewing.has(category);
    return {
      id: `audio-${category}-test`,
      disabled: muted || pending,
      title: muted ? translateText(hint) : "",
      label: translateText("user_setting.audio_test"),
    };
  }

  renderVolumeSlider(category: AudioCategory) {
    const controls = audioControls();
    const test =
      controls !== null && PREVIEWABLE.includes(category as CueCategory)
        ? this.testButtonProps(controls, category as CueCategory)
        : null;
    return html`
      <setting-slider
        label="${translateText(`user_setting.audio_${category}`)}"
        description="${translateText(`user_setting.audio_${category}_desc`)}"
        id="audio-${category}-slider"
        min="0"
        max="100"
        unit=""
        .value=${Math.round(this.userSettings.audioVolume(category) * 100)}
        actionLabel=${test?.label ?? ""}
        actionId=${test?.id ?? ""}
        actionTitle=${test?.title ?? ""}
        ?actionDisabled=${test?.disabled ?? false}
        @slider-action=${() => this.playTestCue(category as CueCategory)}
        @change=${(e: CustomEvent<{ value: number }>) =>
          this.sliderAudio(category, e)}
      ></setting-slider>
    `;
  }

  // ---- Tabs ----

  private tabAvailable(tab: SettingsTabKey): boolean {
    // Keybinds is about having keys. A touch device has none, so the tab is a
    // list of rebind controls the player can neither use nor trigger.
    //
    // Platform.isTouch tests the PRIMARY pointer (`pointer: coarse`), not the
    // viewport, which is the distinction that matters here: a laptop with a
    // touchscreen and a mouse keeps the tab, and a tablet loses it at any
    // width. A CSS breakpoint would get both backwards.
    if (tab === "keybinds") return !Platform.isTouch;
    // The desktop app has no website footer: its version and legal links live
    // here instead.
    if (tab === "about") return isDesktopShell();
    return true;
  }

  protected modalConfig() {
    return {
      // The screen draws its own tab list (a sidebar, or a scrolling row on a
      // narrow screen). The tabs below are what BaseModal validates a
      // requested tab against, and what the pad's LB/RB step through.
      hideTabs: true,
      tabs: SETTINGS_TAB_ORDER.filter((tab) => this.tabAvailable(tab)).map(
        (key) => ({
          key,
          label: translateText(SETTINGS_TAB_LABEL_KEYS[key]),
        }),
      ),
    };
  }

  /**
   * Accepts the tab keys the screen used before it was reorganised
   * ("gameplay", "display", "discord", "basic") as well as the new ones, and
   * reopens on the last tab of the session when none is asked for. A key that
   * names no available tab is dropped, so BaseModal keeps the current one.
   */
  public open(args?: Record<string, unknown>): void {
    const requested = resolveSettingsTab(args?.tab);
    let tab: SettingsTabKey | null =
      requested !== null && this.tabAvailable(requested) ? requested : null;
    const remembered = UserSettingModal.sessionTab;
    if (
      tab === null &&
      !this.isModalOpen &&
      remembered !== null &&
      this.tabAvailable(remembered)
    ) {
      tab = remembered;
    }
    const rest: Record<string, unknown> = { ...args };
    delete rest.tab;
    super.open(tab !== null ? { ...rest, tab } : rest);
  }

  protected onTabEnter(key: string): void {
    // BaseModal has no onTabLeave: entering a tab is when the previous one's
    // scroll position is saved, and this one's is restored.
    if (this.shownTab !== null && this.shownTab !== key) {
      this.tabScroll.set(this.shownTab, this.modalEl?.getScrollTop() ?? 0);
    }
    this.shownTab = key;
    const resolved = resolveSettingsTab(key);
    if (resolved !== null) UserSettingModal.sessionTab = resolved;
    // Re-entering is idempotent: it unsubscribes before it subscribes.
    this.syncDisplayWatch(true);
    if (this.searchQuery === "") {
      void this.updateComplete.then(() =>
        this.modalEl?.setScrollTop(this.tabScroll.get(key) ?? 0),
      );
    }
  }

  private onTabClick(key: SettingsTabKey): void {
    this.setActiveTab(key);
    void this.updateComplete.then(() => {
      // While a search is on, every tab's matches are listed: a tab takes the
      // player to its group of results instead of replacing the list.
      if (this.searchQuery !== "") {
        this.querySelector(`[data-search-group="${key}"]`)?.scrollIntoView?.({
          block: "start",
        });
      }
    });
  }

  /** Keeps the selected tab in view in the narrow, scrolling tab row. */
  private revealActiveTab(): void {
    const selected = this.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"]',
    );
    // Centred, so both neighbours stay on screen for the pad's LB/RB.
    selected?.scrollIntoView?.({
      block: "nearest",
      inline: "center",
      behavior: reduceMotionEnabled() ? "auto" : "smooth",
    });
  }

  private lastRevealedTab = "";

  // ---- Search ----

  private get isSearching(): boolean {
    return this.searchQuery.trim() !== "";
  }

  private setSearch(query: string): void {
    if (query.trim() !== "" && !this.isSearching) {
      // Remember where the tab was, and start the results from the top.
      this.tabScroll.set(this.activeTab, this.modalEl?.getScrollTop() ?? 0);
      this.modalEl?.setScrollTop(0);
    }
    const wasSearching = this.isSearching;
    this.searchQuery = query;
    this.syncDisplayWatch();
    if (wasSearching && !this.isSearching) {
      void this.updateComplete.then(() =>
        this.modalEl?.setScrollTop(this.tabScroll.get(this.activeTab) ?? 0),
      );
    }
  }

  private clearSearch(): void {
    this.setSearch("");
    this.querySelector<HTMLInputElement>("#settings-search")?.focus();
  }

  private onSearchKeydown(e: KeyboardEvent): void {
    // Escape empties the field first. Only an empty field lets it through to
    // close the screen, so one stray key does not throw the search away along
    // with the whole modal.
    if (e.key === "Escape" && this.searchQuery !== "") {
      e.preventDefault();
      e.stopPropagation();
      this.clearSearch();
    }
  }

  private renderSearchField(): TemplateResult {
    const label = translateText("user_setting.search_placeholder");
    return html`
      <div class="relative">
        <svg
          class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          id="settings-search"
          type="search"
          autocomplete="off"
          spellcheck="false"
          enterkeyhint="search"
          aria-label=${label}
          placeholder=${translateText("user_setting.search_placeholder")}
          class="w-full rounded-lg border border-white/15 bg-black/40 py-2 pl-9 pr-10 text-sm text-white placeholder:text-white/40 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-cancel-button]:appearance-none"
          .value=${this.searchQuery}
          @input=${(e: Event) =>
            this.setSearch((e.target as HTMLInputElement).value)}
          @keydown=${(e: KeyboardEvent) => this.onSearchKeydown(e)}
        />
        ${this.searchQuery !== ""
          ? html`<button
              type="button"
              id="settings-search-clear"
              aria-label=${translateText("user_setting.search_clear")}
              class="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/80"
              @click=${() => this.clearSearch()}
            >
              <svg
                class="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>`
          : nothing}
      </div>
    `;
  }

  protected renderHeaderSlot() {
    return html`
      ${modalHeader({
        title: translateText("user_setting.title"),
        onBack: () => this.close(),
        ariaLabel: translateText("common.back"),
        showDivider: false,
      })}
      <div class="shrink-0 border-b border-white/10 px-4 pb-3 lg:px-6">
        ${this.renderSearchField()}
      </div>
    `;
  }

  // ---- Body ----

  protected renderBody(tab: string) {
    this.askAboutVersion();
    const matches = this.isSearching ? searchRows(this, this.searchQuery) : [];
    return html`
      <div class="flex min-h-full flex-col md:flex-row" data-settings-layout>
        ${this.renderTabList(tab, matches)}
        <div
          role="tabpanel"
          id="settings-panel"
          class="flex min-w-0 flex-1 flex-col gap-5 p-4 lg:p-[1.4rem]"
        >
          ${keyed(
            this.resetEpoch,
            this.isSearching
              ? this.renderSearchResults(matches)
              : this.renderTabBody(tab as SettingsTabKey),
          )}
        </div>
      </div>
    `;
  }

  /**
   * One list of tabs for every width: a column down the side from the md
   * breakpoint up, a scrolling row above the content below it. Keeping a
   * single role="tab" list means the pad's LB/RB and a screen reader see each
   * tab once.
   */
  private renderTabList(
    active: string,
    matches: readonly SettingRowDef[],
  ): TemplateResult {
    const counts = new Map<string, number>();
    for (const row of matches)
      counts.set(row.tab, (counts.get(row.tab) ?? 0) + 1);
    return html`
      <div
        role="tablist"
        aria-orientation="vertical"
        aria-label=${translateText("user_setting.tabs_label")}
        data-settings-tabs
        class="sticky top-0 z-10 flex shrink-0 flex-row gap-1 overflow-x-auto pr-10 [mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)] md:[mask-image:none] md:pr-3 border-b border-white/10 bg-black/80 px-3 py-2 backdrop-blur md:w-60 md:flex-col md:self-start md:overflow-x-visible md:border-b-0 md:border-r md:bg-transparent md:p-3 md:backdrop-blur-none"
      >
        ${this.modalConfig().tabs.map((tab) => {
          const selected = tab.key === active;
          const hits = counts.get(tab.key) ?? 0;
          const dim = this.isSearching && hits === 0;
          return html`<button
            type="button"
            role="tab"
            data-key=${tab.key}
            aria-selected=${selected}
            aria-controls="settings-panel"
            class="flex shrink-0 cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-start md:whitespace-normal font-display text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/80 ${selected
              ? "bg-white/10 text-white ring-1 ring-white/15"
              : "text-white/55 hover:bg-white/5 hover:text-white/90"} ${dim
              ? "opacity-40"
              : ""}"
            @click=${() => this.onTabClick(tab.key as SettingsTabKey)}
          >
            <span>${tab.label}</span>
            ${this.isSearching && hits > 0
              ? html`<span
                  class="rounded-full bg-emerald-500/20 px-2 text-xs font-bold text-emerald-300"
                  >${hits}</span
                >`
              : nothing}
          </button>`;
        })}
      </div>
    `;
  }

  private renderTabBody(tab: SettingsTabKey): TemplateResult {
    return html`
      ${tab === "keybinds"
        ? html`<div
            class="flex items-center gap-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300/70"
            data-keybinds-note
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-3.5 w-3.5 shrink-0 opacity-70"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            ${translateText("user_setting.keybinds_hint")}
          </div>`
        : nothing}
      ${sectionsOfTab(tab).map((section) => this.renderSection(section))}
    `;
  }

  private renderSection(
    section: SettingsSectionDef,
  ): TemplateResult | typeof nothing {
    const rows = availableRows(this).filter((r) => r.section === section.id);
    const notes =
      section.id === "interface-window" ? this.renderDisplayNotes() : null;
    if (rows.length === 0 && notes === null) return nothing;
    const title = translateText(section.titleKey);
    return html`
      <section
        data-settings-section=${section.id}
        aria-labelledby="settings-title-${section.id}"
        class="flex flex-col gap-2"
      >
        <div class="flex items-center justify-between gap-3 px-1">
          <h3
            id="settings-title-${section.id}"
            class="text-xs font-bold uppercase tracking-wider text-white/50"
          >
            ${title}
          </h3>
          ${section.resettable
            ? html`<button
                type="button"
                id="settings-reset-${section.id}"
                data-reset-section=${section.id}
                aria-label=${`${translateText("user_setting.reset_section")}: ${title}`}
                class="shrink-0 rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-white/80 transition-colors hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/80"
                @click=${() => void this.onResetSection(section)}
              >
                ${translateText("user_setting.reset_section")}
              </button>`
            : nothing}
        </div>
        ${notes} ${rows.map((row) => row.render(this))}
      </section>
    `;
  }

  private renderSearchResults(
    matches: readonly SettingRowDef[],
  ): TemplateResult {
    const groups = groupRowsByTab(matches);
    return html`
      <div class="sr-only" role="status" aria-live="polite">
        ${translateText("user_setting.search_results", {
          count: matches.length,
        })}
      </div>
      ${groups.length === 0
        ? html`<p
            data-search-empty
            class="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-sm text-white/60"
          >
            ${translateText("user_setting.search_empty", {
              query: this.searchQuery.trim(),
            })}
          </p>`
        : groups.map(
            (group) => html`
              <section
                data-search-group=${group.tab}
                class="flex scroll-mt-16 flex-col gap-2"
              >
                <h3
                  class="px-1 text-xs font-bold uppercase tracking-wider text-white/50"
                >
                  ${translateText(SETTINGS_TAB_LABEL_KEYS[group.tab])}
                </h3>
                ${group.rows.map((row) => row.render(this))}
              </section>
            `,
          )}
    `;
  }

  // ---- Reset ----

  private async onResetSection(section: SettingsSectionDef): Promise<void> {
    const ok = await this.confirmClose(
      translateText("user_setting.reset_section_confirm", {
        section: translateText(section.titleKey),
      }),
    );
    if (!ok) return;
    resetSection(this, section.id);
    // A reset can leave a default key on one another action holds: reading
    // the merged keybinds settles that, as it does at game start.
    this.userSettings.keybinds(Platform.isMac);
    this.loadKeybindsFromStorage();
    this.resetEpoch++;
  }

  resetKeybinds(actions: readonly string[]): void {
    const next = { ...this.userKeybinds };
    for (const action of actions) delete next[action];
    this.userKeybinds = next;
    this.userSettings.setKeybinds(next);
  }

  // ---- Host helpers for the rows ----

  openLanguagePicker(): void {
    (
      document.querySelector("lang-selector") as LangSelector | null
    )?.openLanguagePicker();
  }

  openGraphicsCheck(): void {
    this.graphicsCheckOpen = true;
  }

  toggleGraphicsAdvanced(): void {
    this.graphicsAdvancedOpen = !this.graphicsAdvancedOpen;
  }

  displayBridgeAvailable(): boolean {
    // isDesktopShell() is documentation — desktopDisplay() is already null
    // everywhere it is false — and the second condition is what keeps the
    // rows away from a shell too old to serve them, where rendering them
    // would offer controls that do nothing.
    return isDesktopShell() && desktopDisplay() !== null;
  }

  @state() aboutVersion = currentGameVersion();
  private aboutVersionAsked = false;

  private askAboutVersion(): void {
    if (this.aboutVersionAsked || !isDesktopShell()) return;
    this.aboutVersionAsked = true;
    void desktopVersion().then((shell) => {
      this.aboutVersion = composeVersionDisplay(currentGameVersion(), shell);
    });
  }

  protected updated(): void {
    this.syncDisplayControls();
    this.syncGraphicsLayerWiring();
    if (this.lastRevealedTab !== this.activeTab) {
      this.lastRevealedTab = this.activeTab;
      this.revealActiveTab();
    }
  }

  /**
   * Hand the advanced graphics body the current game's layers, so it can draw
   * a row per layer. It only exists while the Graphics tab is open and
   * Advanced is expanded, so this runs on every update rather than once: the
   * element is created and destroyed as the player moves between tabs.
   */
  private syncGraphicsLayerWiring(): void {
    const advanced = this.querySelector<GraphicsAdvancedSettings>(
      "graphics-advanced-settings",
    );
    if (advanced === null) return;
    advanced.mapLayers = this.mapLayers;
  }

  protected onClose(): void {
    this.leaveDisplayTab();
    // The delete-account dialog portals to document.body, so it would outlive
    // this (merely hidden) screen if left open.
    this.querySelector<AccountManagePanel>(
      "account-manage-panel",
    )?.closeDialogs();
    // A new visit starts with an empty search; the tab is what is remembered.
    this.searchQuery = "";
    window.removeEventListener("keydown", this.handleEasterEggKey);
    // Fire once: a caller that reopens us on return would otherwise inherit
    // the previous caller's callback.
    const onReturn = this.onReturn;
    this.onReturn = undefined;
    onReturn?.();
  }

  // ---- Display tab ----
  //
  // The shell owns window mode and monitor choice; this tab is a view of the
  // shell's state, never a second copy of it. It therefore renders only what
  // the shell last reported and never what the player just clicked: the shell
  // may refuse a patch (an unplugged monitor, a mode it does not know), and
  // when it does it answers with the state that actually holds.

  /**
   * The display rows live on Interface, and a search lists them wherever it
   * is, so the shell is watched only while one of those is on screen. A
   * settings modal the player left open on Game takes no IPC push on every
   * monitor change for the rest of the session.
   */
  private syncDisplayWatch(reenter = false): void {
    const wanted =
      this.isModalOpen &&
      this.displayBridgeAvailable() &&
      (this.activeTab === "interface" || this.isSearching);
    if (wanted && (reenter || !this.displayWatching)) this.enterDisplayTab();
    else if (!wanted && this.displayWatching) this.leaveDisplayTab();
  }

  private displayWatching = false;

  private enterDisplayTab(): void {
    const bridge = desktopDisplay();
    if (bridge === null) return;
    // Idempotent on purpose. open() calls onTabEnter for the already-active
    // tab, so re-opening the modal on Display re-enters it — and a second
    // subscribe without this would leak one listener per open.
    this.leaveDisplayTab();
    this.displayWatching = true;
    const requestId = this.displayRequestId;
    void this.readDisplaySnapshot(requestId);
    if (typeof bridge.subscribe !== "function") return;
    try {
      this.displayUnsubscribe = bridge.subscribe((snapshot) => {
        // A push is the shell's current truth whatever else is in flight —
        // it is emitted for monitors being plugged in as well as for our own
        // writes — so it is applied unconditionally, and it is what normally
        // settles a pending write.
        //
        // Nothing below happens for a push we cannot read. adoptDisplaySnapshot
        // would drop it anyway, but the bump and the settle would still run --
        // retiring the real setPrefs answer, cancelling the ceiling's recovery
        // read, and re-enabling the controls on state we never updated. The
        // player's change would silently read as reverted while the shell had
        // in fact applied it. An unreadable push is not evidence of anything.
        if (!isDisplaySnapshot(snapshot)) return;
        // Bumped BEFORE adopting, which invalidates whatever was in flight:
        // a push is strictly newer than any request that has not answered
        // yet, so letting the initial read (or the ceiling's re-read) land
        // afterwards would overwrite fresher truth with staler truth.
        this.displayRequestId++;
        this.adoptDisplaySnapshot(snapshot);
        this.settleDisplayWrite();
      });
    } catch {
      // A shell whose subscribe throws still has a usable read/write pair;
      // the tab just falls back to re-reading after each write.
      this.displayUnsubscribe = null;
      warnDisplayBridgeFailure();
    }
  }

  private leaveDisplayTab(): void {
    this.displayWatching = false;
    const unsubscribe = this.displayUnsubscribe;
    this.displayUnsubscribe = null;
    try {
      unsubscribe?.();
    } catch {
      // Closing the settings modal must not fail because the shell's
      // unsubscribe did.
      warnDisplayBridgeFailure();
    }
    this.clearDisplaySettleTimer();
    this.displayBusy = false;
    // Invalidate anything still in flight, so a response cannot arrive after
    // the tab is gone and re-enable controls that are no longer on screen.
    this.displayRequestId++;
  }

  private async readDisplaySnapshot(requestId: number): Promise<void> {
    const bridge = desktopDisplay();
    if (bridge === null) return;
    try {
      const snapshot = await bridge.getPrefs();
      if (requestId !== this.displayRequestId) return;
      this.adoptDisplaySnapshot(snapshot);
    } catch {
      // Keep whatever was last rendered. The shell's handlers are written
      // never to reject — a refused patch comes back as the current snapshot
      // — so a rejection means the bridge itself is broken, and retrying
      // against a broken bridge is worse than a stale control.
      warnDisplayBridgeFailure();
    }
  }

  private adoptDisplaySnapshot(snapshot: unknown): void {
    // Dropped rather than rendered when unreadable: see isDisplaySnapshot.
    if (!isDisplaySnapshot(snapshot)) return;
    this.display = snapshot;
  }

  /**
   * Sends a patch and waits for the shell to say what happened.
   *
   * Three ways this ends, and all three end with the controls enabled and
   * showing a state the shell reported:
   *
   *   - the shell pushes `display:changed` or answers the invoke — re-render
   *     from that snapshot (the normal path, and the only one that can
   *     actually change what is selected);
   *   - the bridge rejects — keep the last snapshot, since that is still the
   *     mode the window is really in, and re-enable so the player can retry;
   *   - nothing answers within DISPLAY_SETTLE_TIMEOUT_MS — re-enable anyway
   *     and re-read, so the tab ends up on the shell's state rather than
   *     stuck on the player's click.
   */
  private applyDisplayPatch(patch: DesktopDisplayPrefsPatch): void {
    const bridge = desktopDisplay();
    // Both controls are disabled while busy; this is the guard for a change
    // event arriving anyway (a test, or a select driven programmatically).
    if (bridge === null || this.displayBusy) return;

    this.displayBusy = true;
    this.displayRequestId++;
    const requestId = this.displayRequestId;

    this.clearDisplaySettleTimer();
    this.displaySettleTimer = setTimeout(() => {
      this.displaySettleTimer = undefined;
      // Re-enable BEFORE the re-read, not after it: the ceiling has to hold
      // even when getPrefs never answers either.
      this.displayBusy = false;
      void this.readDisplaySnapshot(requestId);
    }, DISPLAY_SETTLE_TIMEOUT_MS);

    let pending: Promise<DesktopDisplaySnapshot>;
    try {
      pending = bridge.setPrefs(patch);
    } catch {
      // A bridge that throws synchronously rather than rejecting.
      warnDisplayBridgeFailure();
      this.settleDisplayWrite();
      return;
    }
    void pending.then(
      (snapshot) => {
        if (requestId !== this.displayRequestId) return;
        this.adoptDisplaySnapshot(snapshot);
        this.settleDisplayWrite();
      },
      () => {
        warnDisplayBridgeFailure();
        if (requestId !== this.displayRequestId) return;
        this.settleDisplayWrite();
      },
    );
  }

  private settleDisplayWrite(): void {
    this.clearDisplaySettleTimer();
    this.displayBusy = false;
  }

  /**
   * Forces the two selects back onto the snapshot once a write has settled.
   *
   * `<setting-select>` writes the player's choice into its OWN `value` on
   * change, which is right for a setting the page owns outright and wrong
   * here: these two are owned by the shell. Without this, a refused or failed
   * change leaves the control reading "Windowed" over a window that is still
   * borderless — the binding cannot fix it by itself, because the modal's
   * state never changed and so Lit has nothing to re-commit.
   *
   * Deliberately skipped while a change is in flight. The control is disabled
   * then, and leaving the requested value on screen is the only feedback that
   * anything is happening; snapping it back and forward again would read as a
   * glitch rather than as a wait.
   */
  private syncDisplayControls(): void {
    const snapshot = this.display;
    if (snapshot === null || this.displayBusy) return;
    if (!this.displayWatching) return;

    const mode = this.querySelector<SettingSelect>("#display-mode-select");
    if (mode && mode.value !== snapshot.prefs.mode) {
      mode.value = snapshot.prefs.mode;
    }

    const scale = this.querySelector<SettingSelect>("#display-ui-scale-select");
    const uiScale = snapshot.prefs.uiScale;
    this.currentUiScale = uiScale;
    if (scale && uiScale !== undefined && scale.value !== String(uiScale)) {
      scale.value = String(uiScale);
    }

    const monitor = this.querySelector<SettingSelect>(
      "#display-monitor-select",
    );
    if (monitor === null) return;
    const expected = String(selectedDisplayId(snapshot));
    if (monitor.value !== expected) {
      monitor.value = expected;
    }
  }

  private clearDisplaySettleTimer(): void {
    if (this.displaySettleTimer === undefined) return;
    clearTimeout(this.displaySettleTimer);
    this.displaySettleTimer = undefined;
  }

  private handleDisplayModeChange = (e: CustomEvent<{ value: unknown }>) => {
    const value = e.detail?.value;
    // Validated here rather than trusted: the shell refuses an unknown mode,
    // and there is no reason to spend an IPC round trip to be told so.
    if (value !== "windowed" && value !== "borderless") return;
    this.applyDisplayPatch({ mode: value });
  };

  private handleUiScaleChange = (e: CustomEvent<{ value: unknown }>) => {
    const value = Number(e.detail?.value);
    const current = this.currentUiScale;
    const validOptions =
      current !== undefined ? uiScaleOptions(current) : UI_SCALE_OPTIONS;
    if (!Number.isFinite(value) || !validOptions.includes(value)) return;
    this.applyDisplayPatch({ uiScale: value });
  };

  private handleDisplayMonitorChange = (e: CustomEvent<{ value: unknown }>) => {
    const raw = e.detail?.value;
    const id = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isInteger(id)) return;
    const chosen = this.display?.displays.find((d) => d.id === id);
    // An id we are not currently showing is a race with a monitor being
    // unplugged, not a choice. The shell refuses it too.
    if (chosen === undefined) return;
    // The primary display is stored as null rather than as its id, because
    // that is what null MEANS to the shell: "whichever display the OS calls
    // primary". A player who picks the primary keeps following it if the OS
    // primary later changes, and a renumbered id cannot strand them on a
    // display they never chose.
    this.applyDisplayPatch({ displayId: chosen.primary ? null : chosen.id });
  };

  private displayOptionLabel(info: DesktopDisplayInfo, index: number): string {
    // Never a bare id: a display id is a position in the OS list that means
    // nothing to a player and is not stable across sessions. This enforces a
    // readable label on our side of the boundary instead of assuming the app
    // always sends one.
    const trimmed = info.label.trim();
    const label =
      trimmed === ""
        ? translateText("user_setting.display_unnamed", { index: index + 1 })
        : trimmed;
    return info.primary
      ? `${label} (${translateText("user_setting.display_primary")})`
      : label;
  }

  // ---- Display rows (desktop shell only) ----
  //
  // The shell owns window mode and monitor choice; these rows are a view of
  // the shell's state, never a second copy of it. They therefore render only
  // what the shell last reported and never what the player just clicked: the
  // shell may refuse a patch (an unplugged monitor, a mode it does not know),
  // and when it does it answers with the state that actually holds.

  renderDisplayNotes(): TemplateResult | null {
    if (!this.displayBridgeAvailable()) return null;
    const snapshot = this.display;
    // F11 is the shell's own escape hatch from a window with no title bar,
    // and it is worth saying so next to Borderless, which removes that title
    // bar. Suppressed on macOS, where F11 is bound to Mission Control's Show
    // Desktop by default and frequently never reaches the window — a hint
    // that names a key that does nothing is worse than no hint.
    const f11Hint = Platform.isMac
      ? null
      : html`
          <div
            id="display-f11-hint"
            class="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300/70 text-xs"
          >
            ${translateText("user_setting.display_f11_hint")}
          </div>
        `;
    // Rendered as its own note rather than as an extra option inside the
    // picker: losing the remembered monitor usually drops the count to one,
    // which hides the picker — and with it the only explanation of why the
    // game is suddenly on the other display.
    const missingNote =
      snapshot !== null && !snapshot.preferredDisplayPresent
        ? html`
            <div
              id="display-missing-note"
              class="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-200/80 text-xs"
            >
              ${translateText("user_setting.display_missing")}
            </div>
          `
        : null;
    if (f11Hint === null && missingNote === null) return null;
    return html`${f11Hint} ${missingNote}`;
  }

  renderDisplayMode(): TemplateResult | null {
    const snapshot = this.display;
    // Before the first snapshot arrives there is nothing truthful to select,
    // so the controls are withheld rather than rendered empty.
    if (snapshot === null) return null;
    return html`<setting-select
      id="display-mode-select"
      label=${translateText("user_setting.display_mode_label")}
      description=${translateText("user_setting.display_mode_desc")}
      .value=${snapshot.prefs.mode}
      ?disabled=${this.displayBusy}
      .options=${[
        {
          value: "windowed",
          label: translateText("user_setting.display_mode_windowed"),
        },
        {
          value: "borderless",
          label: translateText("user_setting.display_mode_borderless"),
        },
      ]}
      @change=${this.handleDisplayModeChange}
    ></setting-select>`;
  }

  renderDisplayUiScale(): TemplateResult | null {
    const uiScale = this.display?.prefs.uiScale;
    if (uiScale === undefined) return null;
    return html`<setting-select
      id="display-ui-scale-select"
      label=${translateText("user_setting.display_ui_scale_label")}
      description=${translateText("user_setting.display_ui_scale_desc")}
      .value=${String(uiScale)}
      ?disabled=${this.displayBusy}
      .options=${uiScaleOptions(uiScale).map((scale) => ({
        value: scale,
        label: translateText("user_setting.display_ui_scale_option", {
          scale,
        }),
      }))}
      @change=${this.handleUiScaleChange}
    ></setting-select>`;
  }

  renderDisplayMonitor(): TemplateResult | null {
    const snapshot = this.display;
    if (snapshot === null || snapshot.displays.length <= 1) return null;
    return html`<setting-select
      id="display-monitor-select"
      label=${translateText("user_setting.display_monitor_label")}
      description=${translateText("user_setting.display_monitor_desc")}
      .value=${String(selectedDisplayId(snapshot))}
      ?disabled=${this.displayBusy}
      .options=${snapshot.displays.map((d, i) => ({
        value: d.id,
        label: this.displayOptionLabel(d, i),
      }))}
      @change=${this.handleDisplayMonitorChange}
    ></setting-select>`;
  }

  protected onOpen(args?: Record<string, unknown>): void {
    window.addEventListener("keydown", this.handleEasterEggKey);
    // Keybinds are editable from either instance and were only read in
    // connectedCallback, so re-read them or the other one renders stale.
    this.loadKeybindsFromStorage();
    if (typeof args?.onReturn === "function") {
      this.onReturn = args.onReturn as () => void;
    }
    // Linking Google or Discord from the Account tab returns here with a
    // `link=<result>` arg: say how it went.
    consumeLinkResult(args);
  }
}
