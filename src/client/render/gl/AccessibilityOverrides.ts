import type { RenderSettings } from "./RenderSettings";

/** The accessibility choices that reach the map renderer. */
export interface AccessibilityRenderOptions {
  reduceMotion: boolean;
  highContrast: boolean;
}

/** High contrast: borders this much darker than the fill (absolute). */
export const HIGH_CONTRAST_BORDER_DARKEN = 0.15;
/** High contrast: border lightness multiplier, for the relative theme. */
export const HIGH_CONTRAST_BORDER_LIGHTNESS = 0.8;

/**
 * Applies the accessibility options onto a RenderSettings in place. Runs
 * after the quality level and the player's own overrides, so it wins.
 *
 * Reduce motion drops the conquest flash and freezes the pulsing and
 * breathing animations. High contrast darkens territory borders against
 * their fill so every border reads clearly; no fill color changes, so the
 * colors players know each other by stay the same.
 */
export function applyAccessibilityOverrides(
  settings: RenderSettings,
  options: AccessibilityRenderOptions,
): void {
  settings.accessibility.reducedMotion = options.reduceMotion;
  if (options.reduceMotion) {
    settings.passEnabled.conquestFlash = false;
    // The telegraph ring keeps its dashes but stops pulsing and spinning.
    settings.nukeTelegraph.pulseAmplitude = 0;
    settings.nukeTelegraph.rotationSpeed = 0;
    // Spawn rings and the small-player aura hold still instead of breathing.
    settings.spawnOverlay.animSpeed = 0;
    settings.smallPlayerGlow.pulseSpeed = 0;
  }
  if (options.highContrast) {
    const theme = settings.theme;
    theme.borderDarken = Math.min(
      0.5,
      theme.borderDarken + HIGH_CONTRAST_BORDER_DARKEN,
    );
    theme.borderLightnessScale *= HIGH_CONTRAST_BORDER_LIGHTNESS;
  }
}
