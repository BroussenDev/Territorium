import { html, nothing } from "lit";
import {
  FRAME_RATE_CAPS,
  GRAPHICS_KEY,
  GRAPHICS_QUALITIES,
  GRAPHICS_QUALITY_KEY,
  PERFORMANCE_OVERLAY_KEY,
  POWER_SAVING_KEY,
  type GraphicsQuality,
} from "../../core/game/UserSettings";
import "../components/GraphicsAdvancedSettings";
import "../components/GraphicsCheck";
import "../components/GraphicsPresetSelector";
import "../components/GraphicsPresetTools";
import { PRIMARY_BUTTON_CLASS, rowText, t } from "./RowTemplates";
import type { SettingRowDef, SettingsSectionDef } from "./SettingsTypes";

export const GRAPHICS_SECTIONS: SettingsSectionDef[] = [
  {
    id: "graphics-quality",
    tab: "graphics",
    titleKey: "user_setting.section_graphics_quality",
    resettable: true,
  },
  {
    id: "graphics-presets",
    tab: "graphics",
    titleKey: "user_setting.graphics_preset_label",
    resettable: true,
    // Clears the tuned values only: the presets the player saved are theirs.
    reset: (host) => host.settings.setGraphicsOverrides({}),
  },
  {
    id: "graphics-performance",
    tab: "graphics",
    titleKey: "user_setting.section_graphics_performance",
    resettable: true,
  },
  {
    id: "graphics-advanced",
    tab: "graphics",
    titleKey: "graphics_setting.advanced_label",
    resettable: true,
    reset: (host) => host.settings.setGraphicsOverrides({}),
  },
];

export const GRAPHICS_ROWS: SettingRowDef[] = [
  {
    id: "graphics-quality",
    tab: "graphics",
    section: "graphics-quality",
    labelKey: "user_setting.graphics_quality_label",
    descKey: "user_setting.graphics_quality_desc",
    storage: [GRAPHICS_QUALITY_KEY],
    render: (host) =>
      html`<setting-select
        id="graphics-quality-select"
        label=${t("user_setting.graphics_quality_label")}
        description=${t("user_setting.graphics_quality_desc")}
        .value=${host.settings.graphicsQuality()}
        .options=${GRAPHICS_QUALITIES.map((quality) => ({
          value: quality,
          label: t(`user_setting.graphics_quality_${quality}`),
        }))}
        @change=${(e: CustomEvent<{ value: unknown }>) =>
          host.settings.setGraphicsQuality(e.detail?.value as GraphicsQuality)}
      ></setting-select>`,
  },
  {
    id: "graphics-check",
    tab: "graphics",
    section: "graphics-quality",
    labelKey: "graphics_check.settings_label",
    descKey: "graphics_check.settings_desc",
    keywords: ["benchmark", "test", "performance"],
    render: (host) =>
      html`<div
        class="flex flex-col w-full p-4 bg-white/5 border border-white/10 rounded-xl gap-3"
        data-graphics-test-row
      >
        <div class="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
          ${rowText(
            t("graphics_check.settings_label"),
            t("graphics_check.settings_desc"),
          )}
          ${host.graphicsCheckOpen
            ? nothing
            : html`<button
                type="button"
                data-graphics-test-open
                class=${PRIMARY_BUTTON_CLASS}
                @click=${() => host.openGraphicsCheck()}
              >
                ${t("graphics_check.run")}
              </button>`}
        </div>
        ${host.graphicsCheckOpen
          ? html`<graphics-check
              autostart
              @quality-change=${() => host.refresh()}
            ></graphics-check>`
          : nothing}
      </div>`,
  },
  {
    id: "graphics-preset",
    tab: "graphics",
    section: "graphics-presets",
    labelKey: "user_setting.graphics_preset_label",
    descKey: "user_setting.graphics_preset_desc",
    keywords: ["colorblind", "colourblind", "palette", "classic"],
    storage: [GRAPHICS_KEY],
    render: () =>
      html`<div
        class="flex flex-col w-full p-4 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all gap-3"
      >
        ${rowText(
          t("user_setting.graphics_preset_label"),
          t("user_setting.graphics_preset_desc"),
        )}
        <graphics-preset-selector></graphics-preset-selector>
      </div>`,
  },
  {
    id: "graphics-preset-tools",
    tab: "graphics",
    section: "graphics-presets",
    labelKey: "graphics_setting.copy_json_label",
    descKey: "graphics_setting.copy_json_desc",
    keywords: ["save", "share", "import", "export", "json"],
    // Top level, not inside Advanced: a player who never expands the fold
    // should still find it.
    render: () => html`<graphics-preset-tools></graphics-preset-tools>`,
  },
  {
    id: "frame-rate-cap",
    tab: "graphics",
    section: "graphics-performance",
    labelKey: "user_setting.frame_rate_cap_label",
    descKey: "user_setting.frame_rate_cap_desc",
    keywords: ["fps"],
    storage: ["settings.frameRateCap"],
    render: (host) =>
      html`<setting-select
        id="frame-rate-cap-select"
        label=${t("user_setting.frame_rate_cap_label")}
        description=${t("user_setting.frame_rate_cap_desc")}
        .value=${String(host.settings.frameRateCap())}
        .options=${FRAME_RATE_CAPS.map((cap) => ({
          value: String(cap),
          label:
            cap === 0
              ? t("user_setting.frame_rate_cap_display")
              : t("user_setting.frame_rate_cap_fps", { fps: cap }),
        }))}
        @change=${(e: CustomEvent<{ value: unknown }>) =>
          host.settings.setFrameRateCap(Number(e.detail?.value))}
      ></setting-select>`,
  },
  {
    id: "power-saving",
    tab: "graphics",
    section: "graphics-performance",
    labelKey: "user_setting.power_saving_label",
    descKey: "user_setting.power_saving_desc",
    storage: [POWER_SAVING_KEY],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.power_saving_label")}
        description=${t("user_setting.power_saving_desc")}
        id="power-saving-toggle"
        .checked=${host.settings.powerSaving()}
        @change=${() =>
          host.settings.setPowerSaving(!host.settings.powerSaving())}
      ></setting-toggle>`,
  },
  {
    id: "performance-overlay",
    tab: "graphics",
    section: "graphics-performance",
    labelKey: "user_setting.performance_overlay_label",
    descKey: "user_setting.performance_overlay_desc",
    storage: [PERFORMANCE_OVERLAY_KEY],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.performance_overlay_label")}
        description=${t("user_setting.performance_overlay_desc")}
        id="performance-overlay-toggle"
        .checked=${host.settings.performanceOverlay()}
        @change=${() => host.settings.togglePerformanceOverlay()}
      ></setting-toggle>`,
  },
  {
    id: "graphics-advanced",
    tab: "graphics",
    section: "graphics-advanced",
    labelKey: "graphics_setting.advanced_label",
    descKey: "graphics_setting.advanced_desc",
    // The fold holds dozens of tuning controls that are not rows of their own:
    // these terms let a search find the fold.
    keywords: [
      "ambient light",
      "glow",
      "icons",
      "names",
      "territory",
      "colors",
      "ocean",
      "highlight",
      "fallout",
      "effects",
      "rails",
      "opacity",
      "saturation",
    ],
    storage: [GRAPHICS_KEY],
    render: (host) =>
      html`<setting-toggle
          label=${t("graphics_setting.advanced_label")}
          description=${t("graphics_setting.advanced_desc")}
          id="graphics-advanced-toggle"
          .checked=${host.graphicsAdvancedOpen}
          @change=${() => host.toggleGraphicsAdvanced()}
        ></setting-toggle>
        ${host.graphicsAdvancedOpen
          ? html`<graphics-advanced-settings></graphics-advanced-settings>`
          : nothing}`,
  },
];
