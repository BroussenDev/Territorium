import { KEYBINDS_KEY } from "../../core/game/UserSettings";
import { translateText } from "../Utils";
import {
  AUDIO_ROWS,
  AUDIO_SECTIONS,
  CONTROLLER_ROWS,
  CONTROLLER_SECTIONS,
} from "./AudioControllerRows";
import {
  ABOUT_ROWS,
  ABOUT_SECTIONS,
  ACCESSIBILITY_ROWS,
  ACCESSIBILITY_SECTIONS,
  ACCOUNT_ROWS,
  ACCOUNT_SECTIONS,
  GAME_ROWS,
  GAME_SECTIONS,
  INTERFACE_ROWS,
  INTERFACE_SECTIONS,
} from "./GameRows";
import { GRAPHICS_ROWS, GRAPHICS_SECTIONS } from "./GraphicsRows";
import { KEYBIND_ROWS, KEYBIND_SECTIONS } from "./KeybindRows";
import {
  SETTINGS_TAB_ORDER,
  type SettingRowDef,
  type SettingsHost,
  type SettingsSectionDef,
  type SettingsTabKey,
} from "./SettingsTypes";

/**
 * The one list the Settings screen is drawn from. The tabs, the search and
 * "Reset this section" all read it, so a setting added here shows up in all
 * three, and one that is missing here is missing everywhere.
 */
export const SETTINGS_SECTIONS: readonly SettingsSectionDef[] = [
  ...GAME_SECTIONS,
  ...INTERFACE_SECTIONS,
  ...GRAPHICS_SECTIONS,
  ...ACCESSIBILITY_SECTIONS,
  ...AUDIO_SECTIONS,
  ...CONTROLLER_SECTIONS,
  ...KEYBIND_SECTIONS,
  ...ACCOUNT_SECTIONS,
  ...ABOUT_SECTIONS,
];

export const SETTINGS_ROWS: readonly SettingRowDef[] = [
  ...GAME_ROWS,
  ...INTERFACE_ROWS,
  ...GRAPHICS_ROWS,
  ...ACCESSIBILITY_ROWS,
  ...AUDIO_ROWS,
  ...CONTROLLER_ROWS,
  ...KEYBIND_ROWS,
  ...ACCOUNT_ROWS,
  ...ABOUT_ROWS,
];

export function sectionsOfTab(tab: SettingsTabKey): SettingsSectionDef[] {
  return SETTINGS_SECTIONS.filter((s) => s.tab === tab);
}

export function rowsOfSection(sectionId: string): SettingRowDef[] {
  return SETTINGS_ROWS.filter((r) => r.section === sectionId);
}

export function findSection(id: string): SettingsSectionDef | undefined {
  return SETTINGS_SECTIONS.find((s) => s.id === id);
}

/** Rows the player can see right now (some depend on the platform). */
export function availableRows(host: SettingsHost): SettingRowDef[] {
  return SETTINGS_ROWS.filter((r) => r.isAvailable?.(host) !== false);
}

export function rowLabel(def: SettingRowDef): string {
  return translateText(def.labelKey);
}

export function rowDescription(def: SettingRowDef, host: SettingsHost): string {
  return def.descKey ? translateText(def.descKey, def.descParams?.(host)) : "";
}

/** Lower case with the accents removed, so "Resolution" finds "résolution". */
export function normalizeSearch(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/**
 * The available rows that match a search, in registry order. Every word of
 * the query has to appear in the label, the description or the row's
 * keywords; case and accents do not matter. An empty query matches nothing:
 * the screen shows its tabs instead.
 */
export function searchRows(host: SettingsHost, query: string): SettingRowDef[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return availableRows(host).filter((row) => {
    const haystack = normalizeSearch(
      [rowLabel(row), rowDescription(row, host), ...(row.keywords ?? [])].join(
        " ",
      ),
    );
    return words.every((word) => haystack.includes(word));
  });
}

/** Matching rows grouped by tab, in tab order. */
export function groupRowsByTab(
  rows: readonly SettingRowDef[],
): { tab: SettingsTabKey; rows: SettingRowDef[] }[] {
  return SETTINGS_TAB_ORDER.map((tab) => ({
    tab,
    rows: rows.filter((r) => r.tab === tab),
  })).filter((group) => group.rows.length > 0);
}

/**
 * Restores the defaults of one section and nothing else.
 *
 * The generic path clears each row's own storage keys, so a setting returns
 * to what it is on a fresh install (a "follow the system" default stays
 * "follow the system"). The keybinds key is never cleared that way: only a
 * Keybinds section resets keys, and only its own actions, through its
 * `reset`. Sections that hold account data are not resettable at all.
 */
export function resetSection(host: SettingsHost, sectionId: string): boolean {
  const section = findSection(sectionId);
  if (section === undefined || !section.resettable) return false;
  if (section.reset) {
    section.reset(host);
    return true;
  }
  const keys = new Set(
    rowsOfSection(sectionId).flatMap((r) => r.storage ?? []),
  );
  keys.delete(KEYBINDS_KEY);
  for (const key of keys) host.settings.removeCached(key);
  return true;
}
