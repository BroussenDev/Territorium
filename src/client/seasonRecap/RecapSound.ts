import { UserSettings } from "../../core/game/UserSettings";
import { worldVolumeGain } from "../sound/WorldSoundMath";
import { worldSynth } from "../sound/WorldSounds";

export type RecapSting = "reveal" | "tier" | "final";

/** Level of the stings against the world sounds' own volume slider. */
const STING_LEVEL = 0.6;

/**
 * A short synthesized sting, only when the player has world sounds on and the
 * page can be heard; their volume applies. Silent on any failure.
 */
export function playRecapSting(sting: RecapSting): void {
  try {
    const settings = new UserSettings();
    if (!settings.worldSounds()) return;
    if (typeof document !== "undefined" && document.hidden) return;
    worldSynth()?.playSting(
      sting,
      STING_LEVEL * worldVolumeGain(settings.worldSoundsVolume()),
    );
  } catch {
    // Sound is a bonus.
  }
}
