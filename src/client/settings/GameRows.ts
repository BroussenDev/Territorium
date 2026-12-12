import { html } from "lit";
import { ClientEnv } from "../ClientEnv";
import { desktopDiscordLink, isDesktopShell } from "../DesktopShell";
import { OPENFRONT_NOTICE } from "../LegalNotice";
import { canHandOffToSteam } from "../SteamHandoff";
import "../components/DiscordShareToggle";
import "../components/SettingsAccountPanels";
import { actionRow, infoRow, t } from "./RowTemplates";
import type {
  SettingRowDef,
  SettingsHost,
  SettingsSectionDef,
} from "./SettingsTypes";

// ---- Game ----

export const GAME_SECTIONS: SettingsSectionDef[] = [
  {
    id: "game-attacks",
    tab: "game",
    titleKey: "user_setting.section_game_attacks",
    resettable: true,
  },
  {
    id: "game-match",
    tab: "game",
    titleKey: "user_setting.section_game_match",
    resettable: true,
  },
  {
    id: "game-notifications",
    tab: "game",
    titleKey: "user_setting.section_game_notifications",
    resettable: true,
  },
];

export const GAME_ROWS: SettingRowDef[] = [
  {
    id: "attack-ratio",
    tab: "game",
    section: "game-attacks",
    labelKey: "user_setting.attack_ratio_label",
    descKey: "user_setting.attack_ratio_desc",
    storage: ["settings.attackRatio"],
    render: (host) =>
      html`<setting-slider
        label=${t("user_setting.attack_ratio_label")}
        description=${t("user_setting.attack_ratio_desc")}
        id="attack-ratio-slider"
        min="1"
        max="100"
        .value=${Math.round(host.currentAttackRatio() * 100)}
        @change=${(e: CustomEvent<{ value: number }>) => {
          const value = e.detail?.value;
          if (typeof value === "number") {
            // ControlPanel listens for this and updates both its cached ratio
            // and UIState, so the running game follows the slider.
            host.settings.setAttackRatio(value / 100);
            host.refresh();
          } else {
            console.warn("Slider event missing detail.value", e);
          }
        }}
      ></setting-slider>`,
  },
  {
    id: "attack-ratio-increment",
    tab: "game",
    section: "game-attacks",
    labelKey: "user_setting.attack_ratio_increment_label",
    descKey: "user_setting.attack_ratio_increment_desc",
    storage: ["settings.attackRatioIncrement"],
    render: (host) =>
      html`<setting-select
        label=${t("user_setting.attack_ratio_increment_label")}
        description=${t("user_setting.attack_ratio_increment_desc")}
        id="attack-ratio-increment-select"
        .options=${[
          { value: 1, label: "1%" },
          { value: 2, label: "2%" },
          { value: 5, label: "5%" },
          { value: 10, label: "10%" },
          { value: 20, label: "20%" },
        ]}
        .value=${String(host.settings.attackRatioIncrement())}
        @change=${(e: CustomEvent<{ value: number | string }>) => {
          const raw = e.detail?.value;
          const value =
            typeof raw === "number" ? raw : parseInt(String(raw), 10);
          if (!Number.isFinite(value)) {
            console.warn("Select event missing detail.value", e);
            return;
          }
          host.settings.setAttackRatioIncrement(Math.round(value));
          host.refresh();
        }}
      ></setting-select>`,
  },
  {
    id: "nuke-alliance-safety",
    tab: "game",
    section: "game-attacks",
    labelKey: "user_setting.nuke_alliance_safety_label",
    descKey: "user_setting.nuke_alliance_safety_desc",
    storage: ["settings.nukeAllianceSafetyDuration"],
    render: (host) =>
      html`<setting-slider
        label=${t("user_setting.nuke_alliance_safety_label")}
        description=${t("user_setting.nuke_alliance_safety_desc")}
        id="nuke-alliance-safety-slider"
        min="0"
        max="30"
        .value=${host.settings.nukeAllianceSafetyDuration()}
        .formatValue=${(val: number) =>
          val > 0
            ? t("user_setting.nuke_alliance_safety_duration", {
                count: val,
                seconds: (val / 10).toFixed(1),
              })
            : t("user_setting.off")}
        @change=${(e: CustomEvent<{ value: number }>) => {
          host.settings.setNukeAllianceSafetyDuration(e.detail.value);
          host.refresh();
        }}
      ></setting-slider>`,
  },
  {
    id: "left-click-opens-menu",
    tab: "game",
    section: "game-attacks",
    labelKey: "user_setting.left_click_label",
    descKey: "user_setting.left_click_desc",
    storage: ["settings.leftClickOpensMenu"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.left_click_label")}
        description=${t("user_setting.left_click_desc")}
        id="left-click-toggle"
        .checked=${host.settings.leftClickOpensMenu()}
        @change=${() => {
          host.settings.toggleLeftClickOpenMenu();
          host.refresh();
        }}
      ></setting-toggle>`,
  },
  {
    id: "cursor-cost-label",
    tab: "game",
    section: "game-attacks",
    labelKey: "user_setting.cursor_cost_label_label",
    descKey: "user_setting.cursor_cost_label_desc",
    // The legacy key still feeds the default until the new one is stored.
    storage: ["settings.cursorCostLabel", "settings.ghostPricePill"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.cursor_cost_label_label")}
        description=${t("user_setting.cursor_cost_label_desc")}
        id="cursor_cost_label-toggle"
        .checked=${host.settings.cursorCostLabel()}
        @change=${() => host.settings.toggleCursorCostLabel()}
      ></setting-toggle>`,
  },
  {
    id: "go-to-player",
    tab: "game",
    section: "game-match",
    labelKey: "user_setting.go_to_player_label",
    descKey: "user_setting.go_to_player_desc",
    storage: ["settings.goToPlayer"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.go_to_player_label")}
        description=${t("user_setting.go_to_player_desc")}
        id="go-to-player-toggle"
        .checked=${host.settings.goToPlayer()}
        @change=${() => host.settings.toggleGoToPlayer()}
      ></setting-toggle>`,
  },
  {
    id: "steam-lobby-links",
    tab: "game",
    section: "game-match",
    labelKey: "user_setting.steam_lobby_links_label",
    descKey: "user_setting.steam_lobby_links_desc",
    storage: ["settings.steamLobbyLinks"],
    isAvailable: () => canHandOffToSteam(),
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.steam_lobby_links_label")}
        description=${t("user_setting.steam_lobby_links_desc")}
        id="steam-lobby-links-toggle"
        .checked=${host.settings.steamLobbyLinks() === "steam"}
        @change=${() =>
          host.settings.setSteamLobbyLinks(
            host.settings.steamLobbyLinks() === "steam" ? "browser" : "steam",
          )}
      ></setting-toggle>`,
  },
  {
    id: "easter-writing-speed",
    tab: "game",
    section: "game-match",
    labelKey: "user_setting.easter_writing_speed_label",
    descKey: "user_setting.easter_writing_speed_desc",
    isAvailable: (host) => host.showEasterEggSettings,
    render: () =>
      html`<setting-slider
        label=${t("user_setting.easter_writing_speed_label")}
        description=${t("user_setting.easter_writing_speed_desc")}
        min="0"
        max="100"
        value="40"
        easter="true"
        @change=${(e: CustomEvent) => {
          const value = e.detail?.value;
          if (value !== undefined) {
            console.log("Changed:", value);
          } else {
            console.warn("Slider event missing detail.value", e);
          }
        }}
      ></setting-slider>`,
  },
  {
    id: "easter-bug-count",
    tab: "game",
    section: "game-match",
    labelKey: "user_setting.easter_bug_count_label",
    descKey: "user_setting.easter_bug_count_desc",
    isAvailable: (host) => host.showEasterEggSettings,
    render: () =>
      html`<setting-number
        label=${t("user_setting.easter_bug_count_label")}
        description=${t("user_setting.easter_bug_count_desc")}
        value="100"
        min="0"
        max="1000"
        easter="true"
        @change=${(e: CustomEvent) => {
          const value = e.detail?.value;
          if (value !== undefined) {
            console.log("Changed:", value);
          } else {
            console.warn("Slider event missing detail.value", e);
          }
        }}
      ></setting-number>`,
  },
  {
    id: "alert-frame",
    tab: "game",
    section: "game-notifications",
    labelKey: "user_setting.alert_frame_label",
    descKey: "user_setting.alert_frame_desc",
    storage: ["settings.alertFrame"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.alert_frame_label")}
        description=${t("user_setting.alert_frame_desc")}
        id="alert-frame-toggle"
        .checked=${host.settings.alertFrame()}
        @change=${() => host.settings.toggleAlertFrame()}
      ></setting-toggle>`,
  },
  {
    id: "help-messages",
    tab: "game",
    section: "game-notifications",
    labelKey: "user_setting.help_messages_label",
    descKey: "user_setting.help_messages_desc",
    storage: ["settings.helpMessages"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.help_messages_label")}
        description=${t("user_setting.help_messages_desc")}
        id="help-messages-toggle"
        .checked=${host.settings.helpMessages()}
        @change=${() => host.settings.toggleHelpMessages()}
      ></setting-toggle>`,
  },
  {
    id: "game-tips",
    tab: "game",
    section: "game-notifications",
    labelKey: "user_setting.game_tips_label",
    descKey: "user_setting.game_tips_desc",
    storage: ["settings.gameTips"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.game_tips_label")}
        description=${t("user_setting.game_tips_desc")}
        id="game-tips-toggle"
        .checked=${host.settings.gameTips()}
        @change=${() => host.settings.toggleGameTips()}
      ></setting-toggle>`,
  },
  {
    id: "highlights",
    tab: "game",
    section: "game-notifications",
    labelKey: "user_setting.highlights_label",
    descKey: "user_setting.highlights_desc",
    storage: ["settings.highlights"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.highlights_label")}
        description=${t("user_setting.highlights_desc")}
        id="highlights-toggle"
        .checked=${host.settings.highlights()}
        @change=${() => host.settings.toggleHighlights()}
      ></setting-toggle>`,
  },
];

// ---- Interface ----

export const INTERFACE_SECTIONS: SettingsSectionDef[] = [
  {
    id: "interface-language",
    tab: "interface",
    titleKey: "user_setting.about_language",
    resettable: false,
  },
  {
    id: "interface-window",
    tab: "interface",
    titleKey: "user_setting.section_interface_window",
    // Owned by the desktop shell, not by UserSettings: nothing to restore here.
    resettable: false,
  },
  {
    id: "interface-hud",
    tab: "interface",
    titleKey: "user_setting.section_interface_hud",
    resettable: true,
  },
  {
    id: "interface-chat",
    tab: "interface",
    titleKey: "user_setting.section_interface_chat",
    resettable: true,
  },
];

export const INTERFACE_ROWS: SettingRowDef[] = [
  {
    id: "language",
    tab: "interface",
    section: "interface-language",
    labelKey: "user_setting.about_language",
    descKey: "user_setting.about_language_desc",
    keywords: ["langue", "idioma", "sprache"],
    render: (host) =>
      actionRow({
        id: "about-language",
        label: t("user_setting.about_language"),
        description: t("user_setting.about_language_desc"),
        buttonLabel: t("user_setting.about_language_change"),
        onClick: () => host.openLanguagePicker(),
      }),
  },
  {
    id: "display-mode",
    tab: "interface",
    section: "interface-window",
    labelKey: "user_setting.display_mode_label",
    descKey: "user_setting.display_mode_desc",
    isAvailable: (host) =>
      host.displayBridgeAvailable() && host.renderDisplayMode() !== null,
    render: (host) => host.renderDisplayMode() ?? html``,
  },
  {
    id: "display-ui-scale",
    tab: "interface",
    section: "interface-window",
    labelKey: "user_setting.display_ui_scale_label",
    descKey: "user_setting.display_ui_scale_desc",
    keywords: ["zoom", "size", "scale"],
    isAvailable: (host) =>
      host.displayBridgeAvailable() && host.renderDisplayUiScale() !== null,
    render: (host) => host.renderDisplayUiScale() ?? html``,
  },
  {
    id: "display-monitor",
    tab: "interface",
    section: "interface-window",
    labelKey: "user_setting.display_monitor_label",
    descKey: "user_setting.display_monitor_desc",
    isAvailable: (host) =>
      host.displayBridgeAvailable() && host.renderDisplayMonitor() !== null,
    render: (host) => host.renderDisplayMonitor() ?? html``,
  },
  {
    id: "attack-preview",
    tab: "interface",
    section: "interface-hud",
    labelKey: "user_setting.attack_preview_label",
    descKey: "user_setting.attack_preview_desc",
    storage: ["settings.attackPreview"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.attack_preview_label")}
        description=${t("user_setting.attack_preview_desc")}
        id="attack-preview-toggle"
        .checked=${host.settings.attackPreview()}
        @change=${() => host.settings.toggleAttackPreview()}
      ></setting-toggle>`,
  },
  {
    id: "attacking-troops-overlay",
    tab: "interface",
    section: "interface-hud",
    labelKey: "user_setting.attacking_troops_overlay_label",
    descKey: "user_setting.attacking_troops_overlay_desc",
    storage: ["settings.attackingTroopsOverlay"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.attacking_troops_overlay_label")}
        description=${t("user_setting.attacking_troops_overlay_desc")}
        id="attacking-troops-overlay-toggle"
        .checked=${host.settings.attackingTroopsOverlay()}
        @change=${() => host.settings.toggleAttackingTroopsOverlay()}
      ></setting-toggle>`,
  },
  {
    id: "objective-labels",
    tab: "interface",
    section: "interface-hud",
    labelKey: "user_setting.objective_labels_label",
    descKey: "user_setting.objective_labels_desc",
    storage: ["settings.objectiveLabels"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.objective_labels_label")}
        description=${t("user_setting.objective_labels_desc")}
        id="objective-labels-toggle"
        .checked=${host.settings.objectiveLabels()}
        @change=${() => host.settings.toggleObjectiveLabels()}
      ></setting-toggle>`,
  },
  {
    id: "emojis",
    tab: "interface",
    section: "interface-chat",
    labelKey: "user_setting.emojis_label",
    descKey: "user_setting.emojis_desc",
    storage: ["settings.emojis"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.emojis_label")}
        description=${t("user_setting.emojis_desc")}
        id="emoji-toggle"
        .checked=${host.settings.emojis()}
        @change=${() => host.settings.toggleEmojis()}
      ></setting-toggle>`,
  },
  {
    id: "game-chat",
    tab: "interface",
    section: "interface-chat",
    labelKey: "user_setting.game_chat_label",
    descKey: "user_setting.game_chat_desc",
    storage: ["settings.gameChat"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.game_chat_label")}
        description=${t("user_setting.game_chat_desc")}
        id="game-chat-toggle"
        .checked=${host.settings.gameChat()}
        @change=${() => host.settings.toggleGameChat()}
      ></setting-toggle>`,
  },
  {
    id: "anonymous-names",
    tab: "interface",
    section: "interface-chat",
    labelKey: "user_setting.anonymous_names_label",
    descKey: "user_setting.anonymous_names_desc",
    storage: ["settings.anonymousNames"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.anonymous_names_label")}
        description=${t("user_setting.anonymous_names_desc")}
        id="anonymous-names-toggle"
        .checked=${host.settings.anonymousNames()}
        @change=${() => host.settings.toggleRandomName()}
      ></setting-toggle>`,
  },
];

// ---- Accessibility ----
//
// Reduce motion and high contrast live here and nowhere else. The colour-blind
// palette and the interface size are owned by Graphics and Interface; these
// rows only point to them, so a setting never has two homes.

export const ACCESSIBILITY_SECTIONS: SettingsSectionDef[] = [
  {
    id: "accessibility-motion",
    tab: "accessibility",
    titleKey: "user_setting.section_accessibility_motion",
    resettable: true,
  },
  {
    id: "accessibility-vision",
    tab: "accessibility",
    titleKey: "user_setting.section_accessibility_vision",
    resettable: false,
  },
];

export const ACCESSIBILITY_ROWS: SettingRowDef[] = [
  {
    id: "reduce-motion",
    tab: "accessibility",
    section: "accessibility-motion",
    labelKey: "user_setting.reduce_motion_label",
    descKey: "user_setting.reduce_motion_desc",
    storage: ["settings.reduceMotion"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.reduce_motion_label")}
        description=${t("user_setting.reduce_motion_desc")}
        id="reduce-motion-toggle"
        .checked=${host.settings.reduceMotion()}
        @change=${() =>
          host.settings.setReduceMotion(!host.settings.reduceMotion())}
      ></setting-toggle>`,
  },
  {
    id: "high-contrast",
    tab: "accessibility",
    section: "accessibility-motion",
    labelKey: "user_setting.high_contrast_label",
    descKey: "user_setting.high_contrast_desc",
    storage: ["settings.highContrast"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.high_contrast_label")}
        description=${t("user_setting.high_contrast_desc")}
        id="high-contrast-toggle"
        .checked=${host.settings.highContrast()}
        @change=${() =>
          host.settings.setHighContrast(!host.settings.highContrast())}
      ></setting-toggle>`,
  },
  {
    id: "colorblind-link",
    tab: "accessibility",
    section: "accessibility-vision",
    labelKey: "user_setting.accessibility_colorblind_label",
    descKey: "user_setting.accessibility_colorblind_desc",
    keywords: ["colorblind", "daltonisme", "daltonien", "palette"],
    render: (host) =>
      actionRow({
        id: "accessibility-open-graphics",
        label: t("user_setting.accessibility_colorblind_label"),
        description: t("user_setting.accessibility_colorblind_desc"),
        buttonLabel: t("user_setting.accessibility_open_tab", {
          tab: t("user_setting.tab_graphics"),
        }),
        onClick: () => host.goToTab("graphics"),
      }),
  },
  {
    id: "interface-size-link",
    tab: "accessibility",
    section: "accessibility-vision",
    labelKey: "user_setting.accessibility_scale_label",
    descKey: "user_setting.accessibility_scale_desc",
    keywords: ["zoom", "text size", "scale"],
    isAvailable: (host) => host.displayBridgeAvailable(),
    render: (host) =>
      actionRow({
        id: "accessibility-open-interface",
        label: t("user_setting.accessibility_scale_label"),
        description: t("user_setting.accessibility_scale_desc"),
        buttonLabel: t("user_setting.accessibility_open_tab", {
          tab: t("user_setting.tab_interface"),
        }),
        onClick: () => host.goToTab("interface"),
      }),
  },
];

// ---- Account and privacy ----

export const ACCOUNT_SECTIONS: SettingsSectionDef[] = [
  {
    id: "account-main",
    tab: "account",
    titleKey: "user_setting.section_account",
    // Account data: never touched by a reset.
    resettable: false,
  },
  {
    id: "account-discord",
    tab: "account",
    titleKey: "user_setting.tab_discord",
    // Account data: never touched by a reset.
    resettable: false,
  },
  {
    id: "account-privacy",
    tab: "account",
    titleKey: "user_setting.section_account_privacy",
    resettable: true,
  },
];

export const ACCOUNT_ROWS: SettingRowDef[] = [
  {
    id: "linked-accounts",
    tab: "account",
    section: "account-main",
    labelKey: "user_setting.section_account_linked",
    descKey: "user_setting.linked_accounts_desc",
    keywords: ["discord", "google", "steam", "email", "unlink", "login"],
    render: () => html`<linked-accounts-panel></linked-accounts-panel>`,
  },
  {
    id: "account-manage",
    tab: "account",
    section: "account-main",
    labelKey: "user_setting.account_manage_label",
    descKey: "user_setting.account_manage_desc",
    keywords: ["email", "2fa", "delete", "gdpr", "rgpd", "newsletter"],
    render: () => html`<account-manage-panel></account-manage-panel>`,
  },
  {
    id: "discord",
    tab: "account",
    section: "account-discord",
    labelKey: "user_setting.account_discord_label",
    descKey: "user_setting.account_discord_desc",
    keywords: ["discord", "link", "share"],
    // Linking Discord needs its sign-in pages inside the window: a desktop
    // app too old for that would show a link that cannot complete.
    isAvailable: () => !(isDesktopShell() && !desktopDiscordLink()),
    render: () => html`<discord-share-toggle></discord-share-toggle>`,
  },
  {
    id: "lobby-id-visibility",
    tab: "account",
    section: "account-privacy",
    labelKey: "user_setting.lobby_id_visibility_label",
    descKey: "user_setting.lobby_id_visibility_desc",
    storage: ["settings.lobbyIdVisibility"],
    render: (host) =>
      html`<setting-toggle
        label=${t("user_setting.lobby_id_visibility_label")}
        description=${t("user_setting.lobby_id_visibility_desc")}
        id="lobby-id-visibility-toggle"
        .checked=${!host.settings.lobbyIdVisibility()}
        @change=${() => host.settings.toggleLobbyIdVisibility()}
      ></setting-toggle>`,
  },
  {
    id: "privacy-documents",
    tab: "account",
    section: "account-privacy",
    labelKey: "user_setting.privacy_documents_label",
    descKey: "user_setting.privacy_documents_desc",
    keywords: ["gdpr", "rgpd", "privacy", "terms", "data"],
    // The desktop app lists the same links under About. On the website they
    // are the site's own pages, as in the footer.
    isAvailable: () => !isDesktopShell(),
    render: () =>
      infoRow(
        t("user_setting.privacy_documents_label"),
        t("user_setting.privacy_documents_desc"),
        html`${aboutLink("/privacy-policy.html", t("main.privacy_policy"))}
        ${aboutLink("/terms-of-service.html", t("main.terms_of_service"))}`,
      ),
  },
];

// ---- About (desktop app only) ----

export const ABOUT_SECTIONS: SettingsSectionDef[] = [
  {
    id: "about",
    tab: "about",
    titleKey: "user_setting.tab_about",
    resettable: false,
  },
];

function aboutLink(href: string, label: string) {
  // Absolute links: the app opens them in the player's browser, and the
  // offline build has no site of its own to resolve them against.
  return html`<a
    href=${href}
    target="_blank"
    rel="noopener noreferrer"
    class="text-emerald-300 hover:text-emerald-200 underline decoration-emerald-300/30 transition-colors"
    >${label}</a
  >`;
}

function site(): string {
  return ClientEnv.siteOrigin() ?? "https://territorium.gg";
}

export const ABOUT_ROWS: SettingRowDef[] = [
  {
    id: "version",
    tab: "about",
    section: "about",
    labelKey: "user_setting.about_version",
    descKey: "user_setting.about_version_desc",
    isAvailable: () => isDesktopShell(),
    render: (host: SettingsHost) =>
      infoRow(
        t("user_setting.about_version"),
        t("user_setting.about_version_desc"),
        html`<span class="text-white/60" translate="no"
          >${host.aboutVersion}</span
        >`,
      ),
  },
  {
    id: "legal",
    tab: "about",
    section: "about",
    labelKey: "user_setting.about_legal",
    descKey: "user_setting.about_legal_desc",
    isAvailable: () => isDesktopShell(),
    render: () =>
      infoRow(
        t("user_setting.about_legal"),
        t("user_setting.about_legal_desc"),
        html`${aboutLink(
          `${site()}/terms-of-service.html#mentions`,
          t("main.legal_notice"),
        )}
        ${aboutLink(
          `${site()}/terms-of-service.html`,
          t("main.terms_of_service"),
        )}
        ${aboutLink(`${site()}/privacy-policy.html`, t("main.privacy_policy"))}`,
      ),
  },
  {
    id: "license",
    tab: "about",
    section: "about",
    labelKey: "user_setting.about_license",
    descKey: "user_setting.about_license_desc",
    isAvailable: () => isDesktopShell(),
    render: () =>
      html`${infoRow(
          t("user_setting.about_license"),
          t("user_setting.about_license_desc"),
          html`<span class="text-white/60"
              >${t("game_starting_modal.code_license")}</span
            >
            ${aboutLink(
              "https://github.com/BroussenDev/Territorium",
              t("user_setting.about_source"),
            )}
            ${aboutLink(
              "https://github.com/BroussenDev/Territorium/blob/main/CREDITS.md",
              t("game_starting_modal.credits"),
            )}`,
        )}
        <p class="px-1 pt-1 text-xs text-white/40">
          ${t("main.based_on_openfront")} · ${OPENFRONT_NOTICE}
        </p>`,
  },
];
