import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const userAuth = vi.fn();
vi.mock("../../src/client/Auth", () => ({
  userAuth: (...args: unknown[]) => userAuth(...args),
}));
vi.mock("../../src/client/ApiBase", () => ({
  getApiBase: () => "https://api",
}));
const openExternalLink = vi.fn();
vi.mock("../../src/client/Links", () => ({
  openExternalLink: (url: string) => openExternalLink(url),
}));
vi.mock("../../src/client/Utils", () => ({
  translateText: (key: string) => key,
}));

import {
  checkSupportReplies,
  replyPreview,
  resetSupportRepliesForTests,
  SUPPORT_REPLY_PREVIEW_CHARS,
} from "../../src/client/SupportReplies";

const reply = {
  ref: "SUP-2",
  subject: "Payment",
  text: "Hello, it is fixed.",
  at: 1,
};

function mockFetch(status: number, replies: unknown[] = [reply]) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ replies }), { status });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const cards = () => document.querySelectorAll("support-replies");
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  userAuth.mockResolvedValue({ jwt: "tok" });
  document.body.className = "";
  document.body.innerHTML = "";
  resetSupportRepliesForTests();
  openExternalLink.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("support replies card", () => {
  it("shows the unseen reply with the bearer header, once", async () => {
    const fetchFn = mockFetch(200);
    await checkSupportReplies();
    await settle();
    expect(cards()).toHaveLength(1);
    expect(document.body.textContent).toContain("Payment");
    expect(document.body.textContent).toContain("Hello, it is fixed.");
    const init = fetchFn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer tok",
    );
    await checkSupportReplies();
    expect(cards()).toHaveLength(1);
  });

  it("marks the reply seen on close and does not show it again", async () => {
    const fetchFn = mockFetch(200);
    await checkSupportReplies();
    await settle();
    const buttons = document.querySelectorAll("support-replies button");
    (buttons[1] as HTMLButtonElement).click();
    await settle();
    const post = fetchFn.mock.calls.find((c) => c[1]?.method === "POST");
    expect(post?.[0]).toBe("https://api/support/replies/seen");
    expect(JSON.parse(post?.[1]?.body as string)).toEqual({ refs: ["SUP-2"] });
    expect(cards()).toHaveLength(0);
    await checkSupportReplies();
    expect(cards()).toHaveLength(0);
  });

  it("opens the player's requests", async () => {
    mockFetch(200);
    await checkSupportReplies();
    await settle();
    (
      document.querySelectorAll(
        "support-replies button",
      )[0] as HTMLButtonElement
    ).click();
    expect(openExternalLink).toHaveBeenCalledWith(
      expect.stringContaining("support.territorium.gg"),
    );
  });

  it.each([401, 404, 500])("stays silent on %i", async (status) => {
    mockFetch(status);
    await checkSupportReplies();
    expect(cards()).toHaveLength(0);
  });

  it("stays silent on a network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(checkSupportReplies()).resolves.toBeUndefined();
    expect(cards()).toHaveLength(0);
  });

  it("does nothing when signed out", async () => {
    userAuth.mockResolvedValue(false);
    const fetchFn = mockFetch(200);
    await checkSupportReplies();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(0);
  });

  it("does nothing while in a game", async () => {
    document.body.classList.add("in-game");
    const fetchFn = mockFetch(200);
    await checkSupportReplies();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(0);
  });
});

describe("replyPreview", () => {
  it("keeps short replies and clips long ones", () => {
    expect(replyPreview("a  b\nc")).toBe("a b c");
    const long = replyPreview("word ".repeat(100));
    expect(Array.from(long).length).toBeLessThanOrEqual(
      SUPPORT_REPLY_PREVIEW_CHARS + 1,
    );
    expect(long.endsWith("…")).toBe(true);
  });
});
