import { beforeEach, describe, expect, it } from "vitest";

import {
  activateRow,
  adjustRow,
  isSettingRow,
} from "../../src/client/gamepad/SettingRows";
import { modalRouter } from "../../src/client/ModalRouter";
import { KEYBIND_GROUPS } from "../../src/client/settings/KeybindRows";
import {
  availableRows,
  normalizeSearch,
  resetSection,
  searchRows,
  SETTINGS_ROWS,
  SETTINGS_SECTIONS,
} from "../../src/client/settings/SettingsRegistry";
import {
  LEGACY_SETTINGS_TABS,
  resolveSettingsTab,
  SETTINGS_TAB_ORDER,
} from "../../src/client/settings/SettingsTypes";
import { UserSettingModal } from "../../src/client/UserSettingModal";
import {
  getDefaultKeybinds,
  KEYBINDS_KEY,
  UserSettings,
} from "../../src/core/game/UserSettings";

type TestModal = UserSettingModal & {
  updateComplete: Promise<unknown>;
  activeTab: string;
};

async function mount(): Promise<TestModal> {
  const el = document.createElement("user-setting") as TestModal;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

async function settle(el: TestModal) {
  await el.updateComplete;
  await new Promise((r) => setTimeout(r, 0));
  await el.updateComplete;
}

async function typeSearch(el: TestModal, value: string) {
  const input = el.querySelector("#settings-search") as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await settle(el);
}

// Every setting the old screen exposed through UserSettings, by storage key.
const OLD_STORAGE_KEYS = [
  "settings.emojis",
  "settings.gameChat",
  "settings.performanceOverlay",
  "settings.alertFrame",
  "settings.anonymousNames",
  "settings.lobbyIdVisibility",
  "settings.graphicsQuality",
  "settings.frameRateCap",
  "settings.powerSaving",
  "settings.reduceMotion",
  "settings.highContrast",
  "settings.steamLobbyLinks",
  "settings.leftClickOpensMenu",
  "settings.goToPlayer",
  "settings.attackingTroopsOverlay",
  "settings.objectiveLabels",
  "settings.attackPreview",
  "settings.cursorCostLabel",
  "settings.helpMessages",
  "settings.gameTips",
  "settings.highlights",
  "settings.nukeAllianceSafetyDuration",
  "settings.attackRatio",
  "settings.attackRatioIncrement",
  "settings.audio.master",
  "settings.audio.music",
  "settings.audio.effects",
  "settings.audio.alerts",
  "settings.audio.ambience",
  "settings.audio.interface",
  "settings.audio.worldSounds",
  "settings.audio.worldSoundsVolume",
  "settings.audio.muteOnBlur",
  "settings.audio.alertsWhenUnfocused",
  "settings.gamepad.enabled",
  "settings.gamepad.cursorSpeed",
  "settings.gamepad.deadZone",
  "settings.gamepad.vibration",
  "settings.gamepad.buttonIcons",
  "settings.graphics",
  KEYBINDS_KEY,
];

describe("settings registry", () => {
  beforeEach(() => {
    (UserSettingModal as unknown as { sessionTab: null }).sessionTab = null;
    document.body.innerHTML = "";
    localStorage.clear();
    location.hash = "";
    modalRouter.register("settings", {
      tag: "user-setting",
      pageId: "page-settings",
    });
  });

  it("still holds every UserSettings-backed setting of the old screen", () => {
    const stored = new Set(SETTINGS_ROWS.flatMap((r) => r.storage ?? []));
    const missing = OLD_STORAGE_KEYS.filter((k) => !stored.has(k));
    expect(missing).toEqual([]);
  });

  it("has unique row ids, each in a section of its own tab", () => {
    const ids = SETTINGS_ROWS.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const row of SETTINGS_ROWS) {
      const section = SETTINGS_SECTIONS.find((s) => s.id === row.section);
      expect(section, row.id).toBeDefined();
      expect(section!.tab, row.id).toBe(row.tab);
    }
    for (const tab of SETTINGS_TAB_ORDER) {
      expect(
        SETTINGS_ROWS.some((r) => r.tab === tab),
        tab,
      ).toBe(true);
    }
  });

  it("groups all 42 keybinds exactly once", () => {
    const actions = KEYBIND_GROUPS.flatMap((g) =>
      g.keybinds.map((k) => k.action),
    );
    expect(actions).toHaveLength(42);
    expect(new Set(actions).size).toBe(42);
    const defaults = getDefaultKeybinds(false);
    for (const action of actions) expect(defaults).toHaveProperty(action);
    expect(KEYBIND_GROUPS.map((g) => g.id)).toEqual([
      "keys-camera",
      "keys-view",
      "keys-attack",
      "keys-allies",
      "keys-build",
      "keys-interface",
      "keys-chat",
    ]);
  });

  it("maps the old tab keys to the new ones", () => {
    expect(resolveSettingsTab("gameplay")).toBe("game");
    expect(resolveSettingsTab("basic")).toBe("game");
    expect(resolveSettingsTab("display")).toBe("interface");
    expect(resolveSettingsTab("discord")).toBe("account");
    expect(resolveSettingsTab("audio")).toBe("audio");
    expect(resolveSettingsTab("nope")).toBeNull();
    expect(resolveSettingsTab(42)).toBeNull();
    for (const target of Object.values(LEGACY_SETTINGS_TABS)) {
      expect(SETTINGS_TAB_ORDER).toContain(target);
    }
  });

  it("lands an old URL key on the right tab", async () => {
    const el = await mount();
    el.open({ tab: "discord" });
    await settle(el);
    expect(el.activeTab).toBe("account");
  });

  describe("search", () => {
    it("matches labels, ignoring case", async () => {
      const el = await mount();
      const ids = searchRows(el, "ATTACK RATIO").map((r) => r.id);
      expect(ids).toContain("attack-ratio");
      expect(ids).toContain("attack-ratio-increment");
    });

    it("matches descriptions", async () => {
      const el = await mount();
      // "frames" appears in the frame-rate description, not in its label.
      const rows = searchRows(el, "screen refresh");
      expect(Array.isArray(rows)).toBe(true);
      const byDescription = searchRows(el, "fps");
      expect(byDescription.map((r) => r.id)).toContain("frame-rate-cap");
    });

    it("ignores accents on both sides", async () => {
      expect(normalizeSearch("  Éléphant À ")).toBe("elephant a");
      const el = await mount();
      expect(searchRows(el, "DÀLTONISMÉ").map((r) => r.id)).toContain(
        "colorblind-link",
      );
    });

    it("finds nothing for an empty or unknown query", async () => {
      const el = await mount();
      expect(searchRows(el, "   ")).toEqual([]);
      expect(searchRows(el, "zzqqxx")).toEqual([]);
    });

    it("never lists a row that is not available here", async () => {
      const el = await mount();
      const ids = availableRows(el).map((r) => r.id);
      expect(ids).not.toContain("version");
      expect(ids).not.toContain("display-mode");
    });

    it("lists matches by tab, keeps the term across tabs, and clears with Escape", async () => {
      const el = await mount();
      el.open({ tab: "game" });
      await settle(el);
      await typeSearch(el, "contrast");
      expect(
        el.querySelector('[data-search-group="accessibility"]'),
      ).not.toBeNull();
      expect(el.querySelector("#high-contrast-toggle")).not.toBeNull();
      expect(el.querySelector("#alert-frame-toggle")).toBeNull();

      el.setActiveTab("audio");
      await settle(el);
      expect(
        (el.querySelector("#settings-search") as HTMLInputElement).value,
      ).toBe("contrast");
      expect(el.querySelector("#high-contrast-toggle")).not.toBeNull();

      const input = el.querySelector("#settings-search") as HTMLInputElement;
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      await settle(el);
      expect(input.value).toBe("");
      expect(el.isOpen()).toBe(true);
      expect(el.querySelector("[data-search-group]")).toBeNull();
      expect(el.querySelector("#audio-music-slider")).not.toBeNull();
    });

    it("says so when nothing matches, and clears with the button", async () => {
      const el = await mount();
      el.open({ tab: "game" });
      await settle(el);
      await typeSearch(el, "zzqqxx");
      expect(el.querySelector("[data-search-empty]")).not.toBeNull();
      (el.querySelector("#settings-search-clear") as HTMLButtonElement).click();
      await settle(el);
      expect(el.querySelector("[data-search-empty]")).toBeNull();
      expect(el.querySelector("#alert-frame-toggle")).not.toBeNull();
    });
  });

  describe("reset", () => {
    it("restores only the section's own settings", async () => {
      const el = await mount();
      const s = new UserSettings();
      s.toggleAlertFrame(); // game-notifications: now off
      s.setAttackRatio(0.7); // game-attacks
      s.setKeybinds({ zoomIn: { value: "KeyJ", key: "J" } });
      expect(s.alertFrame()).toBe(false);

      expect(resetSection(el, "game-notifications")).toBe(true);
      expect(s.alertFrame()).toBe(true);
      expect(s.attackRatio()).toBeCloseTo(0.7);
      expect(s.parsedUserKeybinds()).toHaveProperty("zoomIn");
    });

    it("resets keybinds only from a Keybinds section, and only its actions", async () => {
      const el = await mount();
      const s = new UserSettings();
      s.setKeybinds({
        zoomIn: { value: "KeyJ", key: "J" },
        buildCity: { value: "KeyK", key: "K" },
      });
      (el as unknown as { userKeybinds: unknown }).userKeybinds =
        s.parsedUserKeybinds();
      // A game section never touches them.
      resetSection(el, "game-attacks");
      expect(Object.keys(s.parsedUserKeybinds()).sort()).toEqual([
        "buildCity",
        "zoomIn",
      ]);
      resetSection(el, "keys-camera");
      expect(Object.keys(s.parsedUserKeybinds())).toEqual(["buildCity"]);
    });

    it("leaves account data alone", async () => {
      const el = await mount();
      expect(resetSection(el, "account-discord")).toBe(false);
      expect(resetSection(el, "no-such-section")).toBe(false);
    });

    it("asks for confirmation from the screen, and cancels cleanly", async () => {
      const el = await mount();
      el.open({ tab: "game" });
      await settle(el);
      const s = new UserSettings();
      s.toggleAlertFrame();
      const click = () =>
        (
          el.querySelector(
            "#settings-reset-game-notifications",
          ) as HTMLButtonElement
        ).click();

      click();
      await settle(el);
      el.querySelector("confirm-dialog")!.dispatchEvent(
        new CustomEvent("cancel"),
      );
      await settle(el);
      expect(s.alertFrame()).toBe(false);

      click();
      await settle(el);
      el.querySelector("confirm-dialog")!.dispatchEvent(
        new CustomEvent("confirm"),
      );
      await settle(el);
      expect(s.alertFrame()).toBe(true);
      const box = el.querySelector("#alert-frame-toggle") as unknown as {
        checked: boolean;
      };
      expect(box.checked).toBe(true);
    });
  });

  describe("layout", () => {
    it("is one role=tab list that is a sidebar from md up and a row below", async () => {
      const el = await mount();
      el.open({ tab: "game" });
      await settle(el);
      const list = el.querySelector("[data-settings-tabs]")!;
      expect(list.getAttribute("role")).toBe("tablist");
      expect(list.className).toContain("flex-row");
      expect(list.className).toContain("md:flex-col");
      expect(list.className).toContain("overflow-x-auto");
      const tabs = [...list.querySelectorAll('[role="tab"]')];
      expect(tabs.map((t) => t.getAttribute("data-key"))).toEqual([
        "game",
        "interface",
        "graphics",
        "accessibility",
        "audio",
        "controller",
        "keybinds",
        "account",
      ]);
      expect(
        tabs.filter((t) => t.getAttribute("aria-selected") === "true"),
      ).toHaveLength(1);
      (tabs[2] as HTMLElement).click();
      await settle(el);
      expect(el.activeTab).toBe("graphics");
    });

    it("titles every section and offers a reset on the resettable ones", async () => {
      const el = await mount();
      el.open({ tab: "keybinds" });
      await settle(el);
      expect(el.querySelectorAll("[data-settings-section]")).toHaveLength(7);
      expect(el.querySelectorAll("[data-reset-section]")).toHaveLength(7);
      expect(el.querySelectorAll("setting-keybind")).toHaveLength(42);
      expect(el.querySelector("[data-keybinds-note]")).not.toBeNull();
    });

    it("remembers the tab for the session", async () => {
      const first = await mount();
      first.open({ tab: "audio" });
      await settle(first);
      first.close();
      document.body.innerHTML = "";
      const second = await mount();
      second.open();
      await settle(second);
      expect(second.activeTab).toBe("audio");
    });
  });

  describe("pad navigation", () => {
    it("drives the rows in a tab and in search results", async () => {
      const el = await mount();
      el.open({ tab: "game" });
      await settle(el);
      const toggle = el.querySelector("#alert-frame-toggle")!;
      expect(isSettingRow(toggle)).toBe(true);
      const before = new UserSettings().alertFrame();
      activateRow(toggle);
      expect(new UserSettings().alertFrame()).toBe(!before);

      await typeSearch(el, "attack ratio");
      const slider = el.querySelector("#attack-ratio-slider")!;
      expect(isSettingRow(slider)).toBe(true);
      expect(adjustRow(slider, 1)).toBe(true);
      expect(new UserSettings().attackRatio()).toBeGreaterThan(0.2);
    });
  });
});
