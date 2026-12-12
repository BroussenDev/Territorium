import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserMeResponse } from "../../../src/core/ApiSchemas";

vi.mock("../../../src/client/Utils", () => ({
  translateText: vi.fn((key: string) => key),
  showToast: vi.fn(),
}));

vi.mock("../../../src/client/Api", () => ({
  getUserMe: vi.fn(),
  invalidateUserMe: vi.fn(),
  setMarketingConsent: vi.fn(async () => true),
  deleteAccount: vi.fn(async () => ({ ok: true })),
  setTwoFactor: vi.fn(async () => "ok"),
}));

vi.mock("../../../src/client/Auth", () => ({
  clearLocalSession: vi.fn(),
  linkDiscord: vi.fn(async () => true),
  linkGoogle: vi.fn(async () => true),
  sendMagicLink: vi.fn(async () => true),
}));

vi.mock("../../../src/client/DiscordShare", () => ({
  unlinkDiscord: vi.fn(),
}));

vi.mock("../../../src/client/InGameModal", () => ({
  showInGameAlert: vi.fn(async () => true),
  showInGameConfirm: vi.fn(async () => true),
}));

import { getUserMe } from "../../../src/client/Api";
import { linkDiscord } from "../../../src/client/Auth";
import "../../../src/client/components/SettingsAccountPanels";
import { unlinkDiscord } from "../../../src/client/DiscordShare";
import { showInGameConfirm } from "../../../src/client/InGameModal";
import { showToast } from "../../../src/client/Utils";

const discord = {
  id: "1",
  avatar: null,
  username: "lucas",
  global_name: "Lucas",
  discriminator: "0",
};

function me(user: UserMeResponse["user"]): UserMeResponse {
  return {
    user,
    player: {
      publicId: "p1",
      adfree: true,
      unlimitedRanked: true,
      canCreatePublicLobbies: true,
      achievements: { singleplayerMap: [] },
      currency: { soft: 0, hard: 0 },
    },
  } as unknown as UserMeResponse;
}

type Panel = HTMLElement & { updateComplete: Promise<boolean> };

async function mount(
  tag: string,
  profile: UserMeResponse | false,
): Promise<Panel> {
  vi.mocked(getUserMe).mockResolvedValue(profile);
  const el = document.createElement(tag) as Panel;
  document.body.appendChild(el);
  // Let getUserMe resolve and the panel render it.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  return el;
}

const row = (el: HTMLElement, id: string) =>
  el.querySelector<HTMLElement>(`[data-linked-provider="${id}"]`)!;

describe("linked-accounts-panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("asks a signed-out player to sign in", async () => {
    const el = await mount("linked-accounts-panel", false);
    expect(el.querySelector("[data-linked-accounts-signed-out]")).toBeTruthy();
    expect(el.querySelector("[data-linked-accounts]")).toBeNull();
  });

  it("treats a guest session as signed out", async () => {
    const el = await mount("linked-accounts-panel", me({}));
    expect(el.querySelector("[data-linked-accounts-signed-out]")).toBeTruthy();
  });

  it("shows every sign-in method with its status badge", async () => {
    const el = await mount(
      "linked-accounts-panel",
      me({ email: "a@example.com", discord }),
    );
    expect(row(el, "email").dataset.linked).toBe("true");
    expect(row(el, "email").textContent).toContain("a@example.com");
    expect(row(el, "discord").dataset.linked).toBe("true");
    expect(row(el, "discord").textContent).toContain("Lucas");
    expect(row(el, "google").dataset.linked).toBe("false");
    expect(row(el, "steam").dataset.linked).toBe("false");
    expect(
      row(el, "discord").querySelector("[data-linked-badge]")!.textContent,
    ).toContain("user_setting.linked_status_linked");
    expect(
      row(el, "steam").querySelector("[data-linked-badge]")!.textContent,
    ).toContain("user_setting.linked_status_not_linked");
  });

  it("offers to link Discord when it is not linked", async () => {
    const el = await mount("linked-accounts-panel", me({ email: "a@b.c" }));
    expect(el.querySelector("[data-unlink-discord]")).toBeNull();
    el.querySelector<HTMLButtonElement>(
      '[data-link-provider="discord"]',
    )!.click();
    expect(linkDiscord).toHaveBeenCalledTimes(1);
  });

  it("disables the unlink when Discord is the only way in, and says why", async () => {
    const el = await mount("linked-accounts-panel", me({ discord }));
    const button = el.querySelector<HTMLButtonElement>(
      "[data-unlink-discord]",
    )!;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-describedby")).toBe(
      "linked-discord-only-login",
    );
    expect(el.querySelector("[data-discord-only-login]")).toBeTruthy();
    button.click();
    expect(showInGameConfirm).not.toHaveBeenCalled();
    expect(unlinkDiscord).not.toHaveBeenCalled();
  });

  it("unlinks after the confirmation, toasts and broadcasts the fresh profile", async () => {
    const el = await mount(
      "linked-accounts-panel",
      me({ email: "a@b.c", discord }),
    );
    vi.mocked(unlinkDiscord).mockResolvedValue("ok");
    vi.mocked(getUserMe).mockResolvedValue(me({ email: "a@b.c" }));
    const heard = vi.fn();
    document.addEventListener("userMeResponse", heard);
    el.querySelector<HTMLButtonElement>("[data-unlink-discord]")!.click();
    await vi.waitFor(() => expect(heard).toHaveBeenCalled());
    document.removeEventListener("userMeResponse", heard);
    expect(showInGameConfirm).toHaveBeenCalledTimes(1);
    expect(unlinkDiscord).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(
      "user_setting.unlink_discord_success",
      "green",
    );
    await el.updateComplete;
    expect(row(el, "discord").dataset.linked).toBe("false");
  });

  it("does nothing when the confirmation is declined", async () => {
    const el = await mount(
      "linked-accounts-panel",
      me({ email: "a@b.c", discord }),
    );
    vi.mocked(showInGameConfirm).mockResolvedValueOnce(false);
    el.querySelector<HTMLButtonElement>("[data-unlink-discord]")!.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(unlinkDiscord).not.toHaveBeenCalled();
  });

  it("explains a refusal with a translated toast", async () => {
    const el = await mount(
      "linked-accounts-panel",
      me({
        steam: { steamId: "1", personaName: null, avatarUrl: null },
        discord,
      }),
    );
    vi.mocked(unlinkDiscord).mockResolvedValue("only_login");
    el.querySelector<HTMLButtonElement>("[data-unlink-discord]")!.click();
    await vi.waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        "user_setting.unlink_discord_only_login",
        "red",
        5000,
      ),
    );
  });
});

describe("account-manage-panel", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("hosts the account settings for a signed-in player only", async () => {
    const signedIn = await mount(
      "account-manage-panel",
      me({ email: "a@b.c" }),
    );
    expect(signedIn.querySelector("account-settings-panel")).toBeTruthy();
    document.body.innerHTML = "";
    const signedOut = await mount("account-manage-panel", false);
    expect(signedOut.querySelector("account-settings-panel")).toBeNull();
  });
});
