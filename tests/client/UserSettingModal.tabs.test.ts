import { beforeEach, describe, expect, it } from "vitest";

import en from "../../resources/lang/en.json";
import { modalRouter } from "../../src/client/ModalRouter";
import type { UIState } from "../../src/client/UIState";
import { UserSettingModal } from "../../src/client/UserSettingModal";
import { UserSettings } from "../../src/core/game/UserSettings";

type TestModal = UserSettingModal & {
  updateComplete: Promise<unknown>;
  activeTab: string;
  modalConfig(): { tabs?: { key: string; label: string }[] };
};

async function mount(inline: boolean): Promise<TestModal> {
  const el = document.createElement("user-setting") as TestModal;
  if (inline) el.setAttribute("inline", "");
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

describe("user-setting tabs", () => {
  beforeEach(() => {
    (UserSettingModal as unknown as { sessionTab: null }).sessionTab = null;
    document.body.innerHTML = "";
    localStorage.clear();
    location.hash = "";
    // Main.ts registers this at boot; the URL sync is a no-op without it.
    modalRouter.register("settings", {
      tag: "user-setting",
      pageId: "page-settings",
    });
  });

  it("groups the settings as Game, Interface, Graphics, Accessibility, Audio, Controller, Keybinds and Account, in that order", async () => {
    const el = await mount(false);
    expect(el.modalConfig().tabs?.map((t) => t.key)).toEqual([
      "game",
      "interface",
      "graphics",
      "accessibility",
      "audio",
      "controller",
      "keybinds",
      "account",
    ]);
  });

  it("shows the Discord link in a desktop app that keeps Discord's sign-in in its window, not in an older one", async () => {
    const w = window as unknown as { openfrontDesktop?: unknown };
    try {
      w.openfrontDesktop = {};
      const old = await mount(false);
      old.open({ tab: "account" });
      await old.updateComplete;
      expect(old.querySelector("discord-share-toggle")).toBeNull();
      // The privacy rows stay: the tab is not only Discord.
      expect(old.querySelector("#lobby-id-visibility-toggle")).not.toBeNull();
      document.body.innerHTML = "";
      w.openfrontDesktop = { discordLinkInWindow: true };
      const current = await mount(false);
      current.open({ tab: "account" });
      await current.updateComplete;
      expect(current.querySelector("discord-share-toggle")).not.toBeNull();
    } finally {
      delete w.openfrontDesktop;
    }
  });

  it("holds the account settings and linked accounts in the Account tab", async () => {
    const el = await mount(false);
    el.open({ tab: "account" });
    await el.updateComplete;
    const account = el.querySelector('[data-settings-section="account-main"]');
    expect(account?.querySelector("linked-accounts-panel")).not.toBeNull();
    expect(account?.querySelector("account-manage-panel")).not.toBeNull();
    // On the website the privacy policy is one click away.
    expect(
      el.querySelector(
        '[data-settings-section="account-privacy"] a[href="/privacy-policy.html"]',
      ),
    ).not.toBeNull();
  });

  it("has an en.json label for every tab, so none renders as a raw key", async () => {
    const el = await mount(false);
    const strings = en.user_setting as Record<string, string | undefined>;
    for (const tab of el.modalConfig().tabs ?? []) {
      expect(strings[`tab_${tab.key}`]).toBeTruthy();
    }
    expect(strings.tab_graphics).toBe("Graphics");
    expect(strings.tab_game).toBe("Game");
  });

  it("opens on the requested tab", async () => {
    const el = await mount(false);
    el.open({ tab: "audio" });
    await el.updateComplete;
    expect(el.activeTab).toBe("audio");
  });

  it("lands an old tab=basic bookmark on Game", async () => {
    // BaseModal validates the requested tab against tabs[] and falls back to
    // the first one, so no alias for the retired "basic" key is needed.
    const el = await mount(false);
    el.open({ tab: "basic" });
    await el.updateComplete;
    expect(el.activeTab).toBe("game");
  });

  it("shows the toggles that moved out of the in-game menu", async () => {
    const el = await mount(false);
    el.open({ tab: "game" });
    await el.updateComplete;
    expect(el.querySelector("#help-messages-toggle")).not.toBeNull();
    el.setActiveTab("interface");
    await el.updateComplete;
    expect(el.querySelector("#attacking-troops-overlay-toggle")).not.toBeNull();
  });

  // Where each control lives now. Every selector is asserted on its own tab
  // and absent from the others, so a row that drifts to another tab fails.
  const PLACEMENT: [string, string][] = [
    ["#attack-ratio-slider", "game"],
    ["#left-click-toggle", "game"],
    ["#cursor_cost_label-toggle", "game"],
    ["#go-to-player-toggle", "game"],
    ["#alert-frame-toggle", "game"],
    ["#help-messages-toggle", "game"],
    ["#attacking-troops-overlay-toggle", "interface"],
    ["#emoji-toggle", "interface"],
    ["#anonymous-names-toggle", "interface"],
    ["graphics-preset-selector", "graphics"],
    ["#performance-overlay-toggle", "graphics"],
    ["#reduce-motion-toggle", "accessibility"],
    ["#high-contrast-toggle", "accessibility"],
    ["#controller-enabled-toggle", "controller"],
    ["#lobby-id-visibility-toggle", "account"],
  ];
  const OTHER_TABS = [
    "game",
    "interface",
    "graphics",
    "accessibility",
    "controller",
    "account",
  ];

  it.each(PLACEMENT)("renders %s on %s", async (selector, tab) => {
    const el = await mount(false);
    el.open({ tab });
    await el.updateComplete;
    expect(el.querySelector(selector)).not.toBeNull();
  });

  it.each(PLACEMENT)(
    "keeps %s off the other tabs (home: %s)",
    async (selector, home) => {
      const el = await mount(false);
      for (const tab of OTHER_TABS.filter((t) => t !== home)) {
        el.setActiveTab(tab);
        await el.updateComplete;
        expect(el.querySelector(selector), tab).toBeNull();
      }
    },
  );

  it("opens on Graphics when asked", async () => {
    const el = await mount(false);
    el.open({ tab: "graphics" });
    await el.updateComplete;
    expect(el.activeTab).toBe("graphics");
  });

  it("re-reads keybinds on every open, so two instances never diverge", async () => {
    const el = await mount(false);
    el.open({ tab: "keybinds" });
    await el.updateComplete;
    const before = el
      .querySelector('setting-keybind[action="zoomIn"]')
      ?.getAttribute("defaultkey");
    el.close();
    await el.updateComplete;

    // Stand in for the same setting being edited from the other instance.
    // UserSettings' cache is static and shared, so write through it rather
    // than straight to localStorage.
    new UserSettings().setKeybinds({ zoomIn: { value: "KeyJ", key: "J" } });

    el.open({ tab: "keybinds" });
    await el.updateComplete;
    const keybind = el.querySelector('setting-keybind[action="zoomIn"]') as
      | (HTMLElement & { value: string })
      | null;
    expect(keybind).not.toBeNull();
    expect(keybind!.value).toBe("KeyJ");
    expect(keybind!.value).not.toBe(before);
  });

  it("shows the ratio the player is attacking with, not the stored one", async () => {
    // The HUD's own attack ratio slider is session-only: it never writes
    // UserSettings. Without this, a player who nudged it to 50% mid-match
    // would open Settings on the stored 20% and silently reset themselves.
    new UserSettings().setAttackRatio(0.2);
    const el = await mount(false);
    // A float the HUD slider can actually produce: attackRatio is nudged by
    // AttackRatioEvent deltas, so it accumulates representation noise and
    // would render as "30.000000000000004%" unrounded.
    el.uiState = { attackRatio: 0.30000000000000004 } as UIState;
    el.open({ tab: "game" });
    await el.updateComplete;

    const slider = el.querySelector("#attack-ratio-slider") as HTMLElement & {
      value: number;
    };
    expect(slider.value).toBe(30);
    expect(new UserSettings().attackRatio()).toBeCloseTo(0.2);
  });

  it("falls back to the stored ratio on the page instance", async () => {
    new UserSettings().setAttackRatio(0.35);
    const el = await mount(true);
    el.open({ tab: "game" });
    await el.updateComplete;

    const slider = el.querySelector("#attack-ratio-slider") as HTMLElement & {
      value: number;
    };
    expect(el.uiState).toBeUndefined();
    expect(slider.value).toBe(35);
  });

  it("keeps the URL out of it on the non-inline in-game instance", async () => {
    // Main.ts's popstate handler treats a hash change during a match as a
    // request to leave the game, so #game-settings must never sync the URL.
    const el = await mount(false);
    const hashBefore = location.hash;
    el.open({ tab: "audio" });
    await el.updateComplete;
    expect(location.hash).toBe(hashBefore);
    el.close();
    await el.updateComplete;
    expect(location.hash).toBe(hashBefore);
  });

  it("still syncs the URL from the inline page instance", async () => {
    const el = await mount(true);
    el.open({ tab: "audio" });
    await el.updateComplete;
    expect(location.hash).toContain("modal=settings");
  });

  it("calls onReturn once, when the modal closes", async () => {
    const el = await mount(false);
    let returns = 0;
    el.open({ tab: "game", onReturn: () => returns++ });
    await el.updateComplete;
    expect(returns).toBe(0);

    el.close();
    await el.updateComplete;
    expect(returns).toBe(1);

    // A later open with no callback must not inherit the previous one.
    el.open({ tab: "game" });
    el.close();
    await el.updateComplete;
    expect(returns).toBe(1);
  });
});
