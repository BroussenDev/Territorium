import type { TemplateResult } from "lit";
import type { AudioCategory, UserSettings } from "../../core/game/UserSettings";

/** The tabs of the Settings screen, in the order they are shown. */
export const SETTINGS_TAB_ORDER = [
  "game",
  "interface",
  "graphics",
  "accessibility",
  "audio",
  "controller",
  "keybinds",
  "account",
  "about",
] as const;

export type SettingsTabKey = (typeof SETTINGS_TAB_ORDER)[number];

/** Translation key of each tab's label. */
export const SETTINGS_TAB_LABEL_KEYS: Record<SettingsTabKey, string> = {
  game: "user_setting.tab_game",
  interface: "user_setting.tab_interface",
  graphics: "user_setting.tab_graphics",
  accessibility: "user_setting.tab_accessibility",
  audio: "user_setting.tab_audio",
  controller: "user_setting.tab_controller",
  keybinds: "user_setting.tab_keybinds",
  account: "user_setting.tab_account",
  about: "user_setting.tab_about",
};

/**
 * Tab keys the screen used before it was reorganised. Old bookmarks
 * (`#modal=settings&tab=gameplay`) and callers (`open({ tab: "gameplay" })`)
 * still land on the tab that now holds what the old one did.
 */
export const LEGACY_SETTINGS_TABS: Readonly<Record<string, SettingsTabKey>> = {
  gameplay: "game",
  basic: "game",
  display: "interface",
  discord: "account",
};

/** The tab a requested key means, or null when it names none. */
export function resolveSettingsTab(raw: unknown): SettingsTabKey | null {
  if (typeof raw !== "string") return null;
  if ((SETTINGS_TAB_ORDER as readonly string[]).includes(raw)) {
    return raw as SettingsTabKey;
  }
  return LEGACY_SETTINGS_TABS[raw] ?? null;
}

/**
 * What a row needs from the Settings screen that shows it. The screen owns
 * everything that is not a plain UserSettings read or write: the desktop
 * display bridge, the audio previews, the keybind bookkeeping.
 */
export interface SettingsHost {
  readonly settings: UserSettings;
  /** Re-render the screen after a change that other rows depend on. */
  refresh(): void;
  /** Switch to another tab (used by the rows that link to a setting). */
  goToTab(tab: SettingsTabKey): void;

  // Game
  currentAttackRatio(): number;
  readonly showEasterEggSettings: boolean;

  // Interface
  openLanguagePicker(): void;
  /** True when the desktop shell exposes the display bridge. */
  displayBridgeAvailable(): boolean;
  renderDisplayNotes(): TemplateResult | null;
  renderDisplayMode(): TemplateResult | null;
  renderDisplayUiScale(): TemplateResult | null;
  renderDisplayMonitor(): TemplateResult | null;

  // Graphics
  readonly graphicsAdvancedOpen: boolean;
  readonly graphicsCheckOpen: boolean;
  openGraphicsCheck(): void;
  toggleGraphicsAdvanced(): void;

  // Audio
  renderVolumeSlider(category: AudioCategory): TemplateResult;

  // Keybinds
  readonly defaultKeybinds: Record<string, string>;
  keyValue(action: string): string | undefined;
  keyChar(action: string): string;
  onKeybindChange(e: CustomEvent): void;
  /** Restores the default key of the listed actions, and only those. */
  resetKeybinds(actions: readonly string[]): void;

  // About
  readonly aboutVersion: string;
}

/** One titled group of rows inside a tab. */
export interface SettingsSectionDef {
  id: string;
  tab: SettingsTabKey;
  titleKey: string;
  /** Rows of this section are restored by "Reset this section". */
  resettable: boolean;
  /**
   * Custom reset. Without it every storage key of the section's rows is
   * cleared, which restores each setting's own default.
   */
  reset?: (host: SettingsHost) => void;
}

/** One setting (or action row) of the Settings screen. */
export interface SettingRowDef {
  /** Stable identifier, unique across the registry. */
  id: string;
  tab: SettingsTabKey;
  section: string;
  labelKey: string;
  descKey?: string;
  descParams?: (host: SettingsHost) => Record<string, string | number>;
  /** Extra search terms, matched like the label and description. */
  keywords?: readonly string[];
  /** The UserSettings storage keys this row reads and writes. */
  storage?: readonly string[];
  /** The keybind action this row rebinds. */
  keybindAction?: string;
  /** Hidden (and not searchable) when this returns false. */
  isAvailable?: (host: SettingsHost) => boolean;
  render: (host: SettingsHost) => TemplateResult;
}
