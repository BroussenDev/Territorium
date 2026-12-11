import { html } from "lit";
import { KEYBINDS_KEY } from "../../core/game/UserSettings";
import "../components/baseComponents/setting/SettingKeybind";
import { t } from "./RowTemplates";
import type {
  SettingRowDef,
  SettingsHost,
  SettingsSectionDef,
} from "./SettingsTypes";

interface KeybindDef {
  action: string;
  labelKey: string;
  descKey: string;
  descParams?: (host: SettingsHost) => Record<string, string | number>;
}

interface KeybindGroup {
  id: string;
  titleKey: string;
  keybinds: KeybindDef[];
}

const kb = (
  action: string,
  label: string,
  desc: string = `${label}_desc`,
): KeybindDef => ({
  action,
  labelKey: `user_setting.${label}`,
  descKey: `user_setting.${desc}`,
});

const ratioAmount = (host: SettingsHost) => ({
  amount: host.settings.attackRatioIncrement(),
});

/**
 * Every keybind of the screen, by category. The groups partition the actions
 * of getDefaultKeybinds: a test fails when one is left out or listed twice.
 */
export const KEYBIND_GROUPS: readonly KeybindGroup[] = [
  {
    id: "keys-camera",
    titleKey: "user_setting.camera_movement",
    keybinds: [
      kb("centerCamera", "center_camera"),
      kb("moveUp", "move_up"),
      kb("moveLeft", "move_left"),
      kb("moveDown", "move_down"),
      kb("moveRight", "move_right"),
      kb("zoomIn", "zoom_in"),
      kb("zoomOut", "zoom_out"),
    ],
  },
  {
    id: "keys-view",
    titleKey: "user_setting.view_options",
    keybinds: [
      kb("toggleView", "toggle_view"),
      kb("coordinateGrid", "coordinate_grid_label", "coordinate_grid_desc"),
      {
        action: "altKey",
        labelKey: "user_setting.graphics_refresh_modifier",
        descKey: "user_setting.graphics_refresh_modifier_desc",
        descParams: (host) => ({
          key: host.keyChar("resetGfx").toUpperCase(),
        }),
      },
      {
        action: "resetGfx",
        labelKey: "help_modal.action_reset_gfx",
        descKey: "user_setting.reset_gfx_desc",
      },
    ],
  },
  {
    id: "keys-attack",
    titleKey: "user_setting.attack_keybinds",
    keybinds: [
      kb("boatAttack", "boat_attack"),
      kb("groundAttack", "ground_attack"),
      kb("retaliateAttack", "retaliate_attack"),
      kb("swapDirection", "swap_direction"),
      {
        ...kb("attackRatioDown", "attack_ratio_down"),
        descParams: ratioAmount,
      },
      { ...kb("attackRatioUp", "attack_ratio_up"), descParams: ratioAmount },
      kb("boxSelectWarships", "box_select_warships"),
      kb("selectAllWarships", "select_all_warships"),
    ],
  },
  {
    id: "keys-allies",
    titleKey: "user_setting.ally_keybinds",
    keybinds: [
      kb("requestAlliance", "request_alliance"),
      kb("breakAlliance", "break_alliance"),
      kb("targetPlayer", "target_player"),
    ],
  },
  {
    id: "keys-build",
    titleKey: "user_setting.build_controls",
    keybinds: [
      kb("buildCity", "build_city"),
      kb("buildFactory", "build_factory"),
      kb("buildPort", "build_port"),
      kb("buildDefensePost", "build_defense_post"),
      kb("buildMissileSilo", "build_missile_silo"),
      kb("buildSamLauncher", "build_sam_launcher"),
      kb("buildRadar", "build_radar"),
      kb("buildWarship", "build_warship"),
      kb("buildAtomBomb", "build_atom_bomb"),
      kb("buildHydrogenBomb", "build_hydrogen_bomb"),
      kb("buildEmpBomb", "build_emp_bomb"),
      kb("buildMIRV", "build_mirv"),
      kb("buildMenuModifier", "build_menu_modifier"),
    ],
  },
  {
    id: "keys-interface",
    titleKey: "user_setting.menu_shortcuts",
    keybinds: [
      kb("pauseGame", "pause_game"),
      kb("gameMenu", "game_menu_key"),
      kb("gameSpeedUp", "game_speed_up"),
      kb("gameSpeedDown", "game_speed_down"),
    ],
  },
  {
    id: "keys-chat",
    titleKey: "user_setting.section_keys_chat",
    keybinds: [
      kb("emojiMenu", "emoji_menu"),
      kb("quickChat", "quick_chat"),
      kb("emojiMenuModifier", "emoji_menu_modifier"),
    ],
  },
];

export const KEYBIND_SECTIONS: SettingsSectionDef[] = KEYBIND_GROUPS.map(
  (group) => ({
    id: group.id,
    tab: "keybinds",
    titleKey: group.titleKey,
    resettable: true,
    // The only reset that touches keybinds, and only the ones listed here.
    reset: (host: SettingsHost) =>
      host.resetKeybinds(group.keybinds.map((k) => k.action)),
  }),
);

export const KEYBIND_ROWS: SettingRowDef[] = KEYBIND_GROUPS.flatMap((group) =>
  group.keybinds.map(
    (def): SettingRowDef => ({
      id: `keybind-${def.action}`,
      tab: "keybinds",
      section: group.id,
      labelKey: def.labelKey,
      descKey: def.descKey,
      descParams: def.descParams,
      keywords: ["key", "shortcut", "bind"],
      storage: [KEYBINDS_KEY],
      keybindAction: def.action,
      render: (host) =>
        html`<setting-keybind
          action=${def.action}
          label=${t(def.labelKey)}
          description=${t(def.descKey, def.descParams?.(host))}
          defaultKey=${host.defaultKeybinds[def.action]}
          .value=${host.keyValue(def.action)}
          .display=${host.keyChar(def.action)}
          @change=${(e: CustomEvent) => host.onKeybindChange(e)}
        ></setting-keybind>`,
    }),
  ),
);
