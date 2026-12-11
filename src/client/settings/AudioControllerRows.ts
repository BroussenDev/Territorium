import { html } from "lit";
import {
  WORLD_SOUNDS_KEY,
  WORLD_SOUNDS_VOLUME_KEY,
  type AudioCategory,
} from "../../core/game/UserSettings";
import { openControllerSetup } from "../components/FirstLaunchLanguage";
import { actionRow, t } from "./RowTemplates";
import type { SettingRowDef, SettingsSectionDef } from "./SettingsTypes";

/** Mixer channels in the order the Audio tab shows them. */
export const AUDIO_TAB_ORDER: readonly AudioCategory[] = [
  "master",
  "music",
  "effects",
  "alerts",
  "ambience",
  "interface",
];

export const AUDIO_SECTIONS: SettingsSectionDef[] = [
  {
    id: "audio",
    tab: "audio",
    titleKey: "user_setting.tab_audio",
    resettable: true,
    // Drops every audio key, the legacy pair included, and tells the mixer
    // what each channel now resolves to.
    reset: (host) => host.settings.resetAudio(),
  },
];

const volumeRows: SettingRowDef[] = AUDIO_TAB_ORDER.map((category) => ({
  id: `volume-${category}`,
  tab: "audio",
  section: "audio",
  labelKey: `user_setting.audio_${category}`,
  descKey: `user_setting.audio_${category}_desc`,
  keywords: ["volume", "sound"],
  storage: [`settings.audio.${category}`],
  render: (host) => host.renderVolumeSlider(category),
}));

export const AUDIO_ROWS: SettingRowDef[] = [
  ...volumeRows,
  {
    id: "world-sounds",
    tab: "audio",
    section: "audio",
    labelKey: "user_setting.audio_world_sounds",
    descKey: "user_setting.audio_world_sounds_desc",
    storage: [WORLD_SOUNDS_KEY],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.audio_world_sounds")}
        description=${t("user_setting.audio_world_sounds_desc")}
        id="audio-world-sounds-toggle"
        .checked=${host.settings.worldSounds()}
        @change=${(e: Event) => {
          host.settings.setWorldSounds((e.target as HTMLInputElement).checked);
          host.refresh();
        }}
      ></setting-toggle>`,
  },
  {
    id: "world-volume",
    tab: "audio",
    section: "audio",
    labelKey: "user_setting.audio_world_volume",
    descKey: "user_setting.audio_world_volume_desc",
    storage: [WORLD_SOUNDS_VOLUME_KEY],
    render: (host) =>
      html`<setting-slider
        label=${t("user_setting.audio_world_volume")}
        description=${t("user_setting.audio_world_volume_desc")}
        id="audio-world-volume-slider"
        min="0"
        max="100"
        unit=""
        .value=${Math.round(host.settings.worldSoundsVolume() * 100)}
        @change=${(e: CustomEvent<{ value: number }>) => {
          const value = e.detail?.value;
          if (typeof value !== "number") return;
          host.settings.setWorldSoundsVolume(value / 100);
          host.refresh();
        }}
      ></setting-slider>`,
  },
  {
    id: "mute-on-blur",
    tab: "audio",
    section: "audio",
    labelKey: "user_setting.audio_mute_on_blur",
    descKey: "user_setting.audio_mute_on_blur_desc",
    storage: ["settings.audio.muteOnBlur"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.audio_mute_on_blur")}
        description=${t("user_setting.audio_mute_on_blur_desc")}
        id="audio-mute-on-blur-toggle"
        .checked=${host.settings.muteOnBlur()}
        @change=${(e: Event) => {
          host.settings.setMuteOnBlur((e.target as HTMLInputElement).checked);
          // Re-render so the dependent "keep alerts audible" row follows.
          host.refresh();
        }}
      ></setting-toggle>`,
  },
  {
    id: "alerts-when-unfocused",
    tab: "audio",
    section: "audio",
    labelKey: "user_setting.audio_alerts_when_unfocused",
    descKey: "user_setting.audio_alerts_when_unfocused_desc",
    storage: ["settings.audio.alertsWhenUnfocused"],
    // Dependent on the row above: meaningless when nothing is muted.
    render: (host) =>
      html`<div class="pl-6">
        <setting-toggle
          label=${t("user_setting.audio_alerts_when_unfocused")}
          description=${t("user_setting.audio_alerts_when_unfocused_desc")}
          id="audio-alerts-when-unfocused-toggle"
          .checked=${host.settings.alertsWhenUnfocused()}
          ?disabled=${!host.settings.muteOnBlur()}
          @change=${(e: Event) => {
            host.settings.setAlertsWhenUnfocused(
              (e.target as HTMLInputElement).checked,
            );
            host.refresh();
          }}
        ></setting-toggle>
      </div>`,
  },
];

// ---- Controller ----

export const CONTROLLER_SECTIONS: SettingsSectionDef[] = [
  {
    id: "controller-pad",
    tab: "controller",
    titleKey: "user_setting.controller_title",
    resettable: true,
  },
  {
    id: "controller-sticks",
    tab: "controller",
    titleKey: "user_setting.section_controller_sticks",
    resettable: true,
  },
  {
    id: "controller-setup",
    tab: "controller",
    titleKey: "user_setting.controller_setup",
    resettable: false,
  },
];

export const CONTROLLER_ROWS: SettingRowDef[] = [
  {
    id: "controller-enabled",
    tab: "controller",
    section: "controller-pad",
    labelKey: "user_setting.controller_enabled",
    descKey: "user_setting.controller_enabled_desc",
    keywords: ["gamepad", "pad", "manette"],
    storage: ["settings.gamepad.enabled"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.controller_enabled")}
        description=${t("user_setting.controller_enabled_desc")}
        id="controller-enabled-toggle"
        .checked=${host.settings.gamepadEnabled()}
        @change=${() => {
          host.settings.setGamepadEnabled(!host.settings.gamepadEnabled());
          host.refresh();
        }}
      ></setting-toggle>`,
  },
  {
    id: "controller-button-icons",
    tab: "controller",
    section: "controller-pad",
    labelKey: "user_setting.controller_button_icons",
    descKey: "user_setting.controller_button_icons_desc",
    keywords: ["xbox", "playstation", "glyph"],
    storage: ["settings.gamepad.buttonIcons"],
    render: (host) =>
      html`<setting-select
        label=${t("user_setting.controller_button_icons")}
        description=${t("user_setting.controller_button_icons_desc")}
        id="controller-button-icons-select"
        .options=${[
          { value: "auto", label: t("user_setting.controller_icons_auto") },
          { value: "xbox", label: t("user_setting.controller_icons_xbox") },
          {
            value: "playstation",
            label: t("user_setting.controller_icons_playstation"),
          },
        ]}
        .value=${host.settings.gamepadButtonIcons()}
        @change=${(e: CustomEvent<{ value: string }>) => {
          const value = e.detail?.value;
          if (value !== "auto" && value !== "xbox" && value !== "playstation") {
            return;
          }
          host.settings.setGamepadButtonIcons(value);
        }}
      ></setting-select>`,
  },
  {
    id: "controller-vibration",
    tab: "controller",
    section: "controller-pad",
    labelKey: "user_setting.controller_vibration",
    descKey: "user_setting.controller_vibration_desc",
    keywords: ["rumble"],
    storage: ["settings.gamepad.vibration"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.controller_vibration")}
        description=${t("user_setting.controller_vibration_desc")}
        id="controller-vibration-toggle"
        .checked=${host.settings.gamepadVibration()}
        @change=${() =>
          host.settings.setGamepadVibration(!host.settings.gamepadVibration())}
      ></setting-toggle>`,
  },
  {
    id: "controller-cursor-speed",
    tab: "controller",
    section: "controller-sticks",
    labelKey: "user_setting.controller_cursor_speed",
    descKey: "user_setting.controller_cursor_speed_desc",
    storage: ["settings.gamepad.cursorSpeed"],
    render: (host) =>
      html`<setting-slider
        label=${t("user_setting.controller_cursor_speed")}
        description=${t("user_setting.controller_cursor_speed_desc")}
        id="controller-cursor-speed-slider"
        min="40"
        max="250"
        step="5"
        .value=${Math.round(host.settings.gamepadCursorSpeed() * 100)}
        @change=${(e: CustomEvent<{ value: number }>) => {
          const value = e.detail?.value;
          if (typeof value !== "number") return;
          host.settings.setGamepadCursorSpeed(value / 100);
        }}
      ></setting-slider>`,
  },
  {
    id: "controller-dead-zone",
    tab: "controller",
    section: "controller-sticks",
    labelKey: "user_setting.controller_dead_zone",
    descKey: "user_setting.controller_dead_zone_desc",
    keywords: ["stick", "drift"],
    storage: ["settings.gamepad.deadZone"],
    render: (host) =>
      html`<setting-slider
        label=${t("user_setting.controller_dead_zone")}
        description=${t("user_setting.controller_dead_zone_desc")}
        id="controller-dead-zone-slider"
        min="5"
        max="40"
        .value=${Math.round(host.settings.gamepadDeadZone() * 100)}
        @change=${(e: CustomEvent<{ value: number }>) => {
          const value = e.detail?.value;
          if (typeof value !== "number") return;
          host.settings.setGamepadDeadZone(value / 100);
        }}
      ></setting-slider>`,
  },
  {
    id: "controller-setup",
    tab: "controller",
    section: "controller-setup",
    labelKey: "user_setting.controller_setup",
    descKey: "user_setting.controller_setup_desc",
    render: () =>
      actionRow({
        id: "controller-setup-button",
        label: t("user_setting.controller_setup"),
        description: t("user_setting.controller_setup_desc"),
        buttonLabel: t("user_setting.controller_setup_run"),
        onClick: () => openControllerSetup(),
      }),
  },
];
