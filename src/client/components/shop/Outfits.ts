import {
  CosmeticLoadout,
  MAX_LOADOUTS,
  UserSettings,
} from "../../../core/game/UserSettings";
import { ResolvedCosmetic } from "../../Cosmetics";

/**
 * Outfits are the saved "loadouts" of UserSettings, presented as named slots.
 * The storage is unchanged (settings.cosmeticLoadouts); this file only maps a
 * stored loadout to the cosmetics it holds (for the thumbnail) and wraps the
 * add / apply / delete / rename actions.
 */

export const OUTFIT_NAME_MAX = 20;

export interface OutfitView {
  /** The stored name, also the identity of the slot. */
  name: string;
  active: boolean;
  skin: ResolvedCosmetic | null;
  flag: ResolvedCosmetic | null;
  crown: ResolvedCosmetic | null;
  effectCount: number;
}

/** Slots are "01", "02", ...: shown as "Outfit 1" by the caller. */
export function isNumberedSlot(name: string): boolean {
  return /^\d{2}$/.test(name);
}

/**
 * Finds the items a stored loadout holds. Unknown or no-longer-owned values
 * resolve to null, so a thumbnail never shows something the player cannot wear.
 */
export function resolveOutfit(
  loadout: CosmeticLoadout,
  items: readonly ResolvedCosmetic[],
  active: boolean,
): OutfitView {
  const owned = items.filter(
    (item) => item.cosmetic !== null && item.relationship === "owned",
  );
  const skin =
    loadout.pattern === null
      ? null
      : (owned.find(
          (item) =>
            (item.type === "pattern" || item.type === "skin") &&
            item.key === loadout.pattern,
        ) ?? null);
  const flag =
    loadout.flag === null
      ? null
      : (owned.find(
          (item) => item.type === "flag" && item.key === loadout.flag,
        ) ?? null);
  const crown =
    loadout.crown === null
      ? null
      : (owned.find(
          (item) =>
            item.type === "crown" && item.cosmetic?.name === loadout.crown,
        ) ?? null);
  return {
    name: loadout.name,
    active,
    skin,
    flag,
    crown,
    effectCount: Object.keys(loadout.effects).length,
  };
}

export function outfitViews(
  settings: UserSettings,
  items: readonly ResolvedCosmetic[],
): OutfitView[] {
  const active = settings.getActiveLoadout();
  return settings
    .getLoadouts()
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((loadout) => resolveOutfit(loadout, items, loadout.name === active));
}

export function canAddOutfit(settings: UserSettings): boolean {
  return settings.getLoadouts().length < MAX_LOADOUTS;
}

/** Saves what is worn now in the lowest free slot. Null when all are used. */
export function addOutfit(settings: UserSettings): string | null {
  return settings.addLoadout()?.name ?? null;
}

/** Wears the outfit. Re-selecting the active one changes nothing. */
export function applyOutfit(settings: UserSettings, name: string): boolean {
  if (settings.getActiveLoadout() === name) return false;
  return settings.applyLoadout(name);
}

export function deleteOutfit(settings: UserSettings, name: string): void {
  settings.deleteLoadout(name);
}

/**
 * Gives a slot a name of the player's choosing. The outfit keeps its content:
 * it is worn, saved under the new name, and the old slot is dropped. Fails on
 * a blank name, a name already used by another slot, or an unknown slot.
 */
export function renameOutfit(
  settings: UserSettings,
  from: string,
  to: string,
): boolean {
  const name = to.trim().slice(0, OUTFIT_NAME_MAX);
  if (name === "" || name === from) return false;
  if (settings.getLoadout(name) !== null) return false;
  if (settings.getLoadout(from) === null) return false;
  if (!settings.applyLoadout(from)) return false;
  if (settings.saveLoadout(name) === null) return false;
  settings.deleteLoadout(from);
  settings.setActiveLoadout(name);
  return true;
}
