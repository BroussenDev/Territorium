import {
  HIGH_CONTRAST_KEY,
  REDUCE_MOTION_KEY,
  USER_SETTINGS_CHANGED_EVENT,
  UserSettings,
} from "../core/game/UserSettings";

/**
 * Whether motion and flashes are reduced: the player's own choice, or the
 * operating system's preference until they choose. Every animation that can
 * be switched off from code asks this one function.
 */
export function reduceMotionEnabled(): boolean {
  return new UserSettings().reduceMotion();
}

/** Whether the high-contrast variant of the UI is on. */
export function highContrastEnabled(): boolean {
  return new UserSettings().highContrast();
}

/** Mirrors both settings on the body; styles.css keys off the attributes. */
export function applyAccessibilityAttributes(
  body: HTMLElement = document.body,
): void {
  body.toggleAttribute("data-reduce-motion", reduceMotionEnabled());
  body.toggleAttribute("data-high-contrast", highContrastEnabled());
}

/**
 * Applies both attributes now and keeps them in step with the settings, so a
 * change shows at once, without a reload. Also follows the OS preference
 * while the player has not chosen. Returns a function that stops listening.
 */
export function initAccessibility(): () => void {
  applyAccessibilityAttributes();
  const onChange = () => applyAccessibilityAttributes();
  const media = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  globalThis.addEventListener(
    `${USER_SETTINGS_CHANGED_EVENT}:${REDUCE_MOTION_KEY}`,
    onChange,
  );
  globalThis.addEventListener(
    `${USER_SETTINGS_CHANGED_EVENT}:${HIGH_CONTRAST_KEY}`,
    onChange,
  );
  media?.addEventListener?.("change", onChange);
  return () => {
    globalThis.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${REDUCE_MOTION_KEY}`,
      onChange,
    );
    globalThis.removeEventListener(
      `${USER_SETTINGS_CHANGED_EVENT}:${HIGH_CONTRAST_KEY}`,
      onChange,
    );
    media?.removeEventListener?.("change", onChange);
  };
}
