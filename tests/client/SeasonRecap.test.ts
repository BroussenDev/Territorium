import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { translateText } from "../../src/client/Utils";
import {
  buildImageContent,
  buildShareText,
  type RecapTextDeps,
} from "../../src/client/seasonRecap/RecapContent";
import { makeFormatter } from "../../src/client/seasonRecap/RecapFormat";
import {
  advance,
  BEAT_MS,
  beatProgress,
  beatsFor,
  countUp,
  createSequence,
  currentBeat,
  easeOutCubic,
  isFinal,
  skip,
  startedBy,
  tick,
  totalMs,
} from "../../src/client/seasonRecap/RecapSequencer";
import {
  ellipsize,
  fitFontSize,
  RECAP_IMAGE_SIZE,
  recapImageFileName,
  recapImageLayout,
} from "../../src/client/seasonRecap/RecapShareImage";
import {
  SeasonRecapSchema,
  type SeasonRecap,
} from "../../src/client/seasonRecap/SeasonRecapData";
import {
  QUIET_MS,
  resetRecapTriggerForTests,
  runRecapTrigger,
  type RecapTriggerDeps,
} from "../../src/client/seasonRecap/SeasonRecapTrigger";

const FULL: SeasonRecap = {
  season: 2,
  start: "2026-10-31T23:00:00.000Z",
  end: "2026-11-30T23:00:00.000Z",
  games: 40,
  wins: 12,
  winRate: 30,
  secondsPlayed: 54_000,
  bestStreak: 3,
  bestWin: {
    map: "World",
    mode: "Free For All",
    players: 40,
    durationSeconds: 1800,
  },
  favouriteMap: { name: "Europe", games: 10, wins: 4 },
  favouriteMode: { name: "Free For All", games: 30, wins: 10 },
  favouriteCountry: { nation: 7, games: 5, wins: 2 },
  ranked: {
    games: 12,
    wins: 3,
    startElo: 1000,
    endElo: 1120,
    peak: 1150,
    gain: 120,
    tier: "gold",
    rank: 8,
    of: 120,
    topPercent: 7,
  },
  rival: {
    publicId: "abc",
    name: "Rival.1234",
    gamesTogether: 6,
    yourWins: 4,
    theirWins: 2,
  },
  clan: { tag: "WIN", name: "Gagnants", rank: 2, of: 30, champion: false },
};

const SPARSE: SeasonRecap = {
  season: 1,
  end: "2026-10-31T23:00:00.000Z",
  games: 3,
  wins: 0,
  winRate: 0,
  secondsPlayed: 600,
};

describe("beat sequencer", () => {
  it("only plays the beats the recap has data for", () => {
    expect(beatsFor(FULL)).toEqual([
      "intro",
      "numbers",
      "rank",
      "bestWin",
      "favourites",
      "rival",
      "clan",
      "final",
    ]);
    expect(beatsFor(SPARSE)).toEqual(["intro", "numbers", "final"]);
  });

  it("plays about half a minute with every beat", () => {
    const ms = totalMs(beatsFor(FULL));
    expect(ms).toBeGreaterThanOrEqual(25_000);
    expect(ms).toBeLessThanOrEqual(35_000);
  });

  it("advances one beat at a time and stays on the final card", () => {
    let s = createSequence(beatsFor(SPARSE), false);
    expect(currentBeat(s)).toBe("intro");
    s = advance(s);
    expect(currentBeat(s)).toBe("numbers");
    expect(s.elapsedMs).toBe(0);
    s = advance(s);
    expect(isFinal(s)).toBe(true);
    expect(advance(s)).toBe(s);
  });

  it("skips straight to the final card", () => {
    const s = skip(createSequence(beatsFor(FULL), false));
    expect(currentBeat(s)).toBe("final");
    expect(skip(s)).toBe(s);
  });

  it("moves on by itself once a beat has played its length", () => {
    let s = createSequence(beatsFor(SPARSE), false);
    s = tick(s, BEAT_MS.intro - 1);
    expect(currentBeat(s)).toBe("intro");
    expect(beatProgress(s)).toBeCloseTo(0.9997, 3);
    s = tick(s, 1);
    expect(currentBeat(s)).toBe("numbers");
    s = tick(s, BEAT_MS.numbers);
    expect(isFinal(s)).toBe(true);
    // The final card never times out.
    expect(tick(s, 1e9)).toBe(s);
  });

  it("with reduced motion, never advances by itself", () => {
    let s = createSequence(beatsFor(FULL), true);
    s = tick(s, 10 * 60_000);
    expect(currentBeat(s)).toBe("intro");
    s = advance(s);
    expect(currentBeat(s)).toBe("numbers");
  });

  it("ignores time that does not pass", () => {
    const s = createSequence(beatsFor(FULL), false);
    expect(tick(s, 0)).toBe(s);
    expect(tick(s, -5)).toBe(s);
  });
});

describe("count-up", () => {
  it("eases out between 0 and 1 and clamps", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(easeOutCubic(-3)).toBe(0);
    expect(easeOutCubic(9)).toBe(1);
  });

  it("counts from the start value to the target and never past it", () => {
    const o = { durationMs: 1000 };
    expect(countUp(100, 0, o)).toBe(0);
    expect(countUp(100, 500, o)).toBeGreaterThan(50);
    expect(countUp(100, 500, o)).toBeLessThan(100);
    expect(countUp(100, 1000, o)).toBe(100);
    expect(countUp(100, 9999, o)).toBe(100);
    let last = -1;
    for (let t = 0; t <= 1000; t += 50) {
      const v = countUp(100, t, o);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });

  it("waits for its delay and starts from `from`", () => {
    const o = { delayMs: 900, durationMs: 1000, from: 1000 };
    expect(countUp(1120, 899, o)).toBe(1000);
    expect(countUp(1120, 1900, o)).toBe(1120);
    expect(startedBy(100, 900, false)).toBe(false);
    expect(startedBy(900, 900, false)).toBe(true);
  });

  it("keeps decimals when asked", () => {
    expect(countUp(15, 500, { durationMs: 1000, decimals: 1 })).toBeCloseTo(
      13.1,
      0,
    );
    expect(countUp(15.5, 2000, { durationMs: 1000, decimals: 1 })).toBe(15.5);
  });

  it("shows the final value at once with reduced motion", () => {
    expect(countUp(40, 0, { reducedMotion: true })).toBe(40);
    expect(startedBy(0, 5000, true)).toBe(true);
  });
});

describe("share image", () => {
  it("has the two sizes of the video", () => {
    expect(RECAP_IMAGE_SIZE.square).toEqual({ width: 1080, height: 1080 });
    expect(RECAP_IMAGE_SIZE.vertical).toEqual({ width: 1080, height: 1920 });
    expect(recapImageLayout("square")).toMatchObject({
      width: 1080,
      height: 1080,
    });
    expect(recapImageLayout("vertical")).toMatchObject({
      width: 1080,
      height: 1920,
    });
  });

  it("is named after the season", () => {
    expect(recapImageFileName(3)).toBe("territorium-season-3.png");
  });

  it("keeps every box inside the picture, for both formats", () => {
    for (const format of ["square", "vertical"] as const) {
      const L = recapImageLayout(format);
      const boxes = [L.logo, L.emblem, ...L.statCells, ...L.lineRows];
      for (const b of boxes) {
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(L.width);
        // Above the footer line, which sits inside the bottom margin.
        expect(b.y + b.height).toBeLessThanOrEqual(L.footer.y - 30);
      }
      expect(L.statCells).toHaveLength(4);
    }
  });

  it("shrinks long names to fit, down to a floor", () => {
    const measureAt = (text: string) => (px: number) => text.length * px * 0.6;
    const short = fitFontSize(measureAt("Bob"), 900, 48, 22);
    expect(short).toBe(48);
    const long = "A".repeat(60);
    const fit = fitFontSize(measureAt(long), 900, 48, 22);
    expect(fit).toBeLessThan(48);
    expect(fit).toBeGreaterThanOrEqual(22);
    const absurd = "A".repeat(500);
    expect(fitFontSize(measureAt(absurd), 900, 48, 22)).toBe(22);
  });

  it("cuts what still does not fit with an ellipsis", () => {
    const measure = (t: string) => t.length * 10;
    expect(ellipsize("short", 100, measure)).toBe("short");
    const cut = ellipsize("a very long player name indeed", 100, measure);
    expect(cut.endsWith("…")).toBe(true);
    expect(measure(cut)).toBeLessThanOrEqual(100);
    expect(ellipsize("x", 1, measure)).toBe("…");
  });
});

describe("recap text", () => {
  const deps = (over: Partial<RecapTextDeps> = {}): RecapTextDeps => ({
    tr: translateText,
    fmt: makeFormatter("en"),
    tierLabel: (t) => t.toUpperCase(),
    mapName: (n) => n,
    countryName: () => "Atlantis",
    ...over,
  });

  it("hides the player's name when asked", () => {
    const hidden = buildImageContent(deps(), FULL, null);
    expect(hidden.name).toBeNull();
    expect(JSON.stringify(hidden)).not.toContain("Bastien");
    expect(buildImageContent(deps(), FULL, "Bastien").name).toBe("Bastien");
  });

  it("carries the four numbers, the tier and the highlights", () => {
    const c = buildImageContent(deps(), FULL, "Bastien");
    expect(c.stats.map((s) => s.value)).toEqual(["40", "12", "30%", "15"]);
    expect(c.tier?.key).toBe("gold");
    expect(c.lines.length).toBeGreaterThanOrEqual(4);
    expect(c.footer).toBe("territorium.gg");
  });

  it("makes a picture out of a sparse recap, without tier or highlights", () => {
    const c = buildImageContent(deps(), SPARSE, null);
    expect(c.tier).toBeNull();
    expect(c.lines).toEqual([]);
    expect(c.stats).toHaveLength(4);
  });

  it("dates the season in the player's language, last day included", () => {
    const fmt = makeFormatter("en");
    expect(
      fmt.range("2026-10-31T23:00:00.000Z", "2026-11-30T23:00:00.000Z"),
    ).toBe("November 1, 2026 - November 30, 2026");
    expect(makeFormatter("fr").number(1234.5, 1)).not.toBe("1234.5");
  });

  it("copies a text without any personal data", () => {
    const text = buildShareText(
      deps({ tr: (k, p) => `${k} ${JSON.stringify(p ?? {})}` }),
      FULL,
    );
    expect(text).toContain('"games":"40"');
    expect(text).not.toContain("Rival");
  });
});

describe("recap data", () => {
  it("accepts the API shape and a sparse one", () => {
    expect(SeasonRecapSchema.safeParse(FULL).success).toBe(true);
    expect(SeasonRecapSchema.safeParse(SPARSE).success).toBe(true);
    expect(SeasonRecapSchema.safeParse({ season: 1 }).success).toBe(false);
  });
});

describe("trigger rules", () => {
  beforeEach(() => resetRecapTriggerForTests());
  afterEach(() => vi.restoreAllMocks());

  // A clock the fake sleep moves.
  function harness(over: Partial<RecapTriggerDeps> = {}) {
    let t = 0;
    const play = vi.fn();
    const deps: RecapTriggerDeps = {
      fetchLatest: vi.fn(async () => FULL),
      isInGame: () => false,
      popupOpen: () => false,
      play,
      now: () => t,
      sleep: async (ms) => {
        t += ms;
      },
      ...over,
    };
    return { deps, play, advance: (ms: number) => (t += ms) };
  }
  const fast = { pollMs: 100, quietMs: QUIET_MS, maxWaitMs: 60_000 };

  it("plays the recap once the menu is quiet", async () => {
    const h = harness();
    expect(await runRecapTrigger(h.deps, fast)).toBe(true);
    expect(h.play).toHaveBeenCalledOnce();
    expect(h.play).toHaveBeenCalledWith(FULL);
  });

  it("shows once per page load", async () => {
    const h = harness();
    expect(await runRecapTrigger(h.deps, fast)).toBe(true);
    expect(await runRecapTrigger(h.deps, fast)).toBe(false);
    expect(h.play).toHaveBeenCalledOnce();
  });

  it("does nothing during a match", async () => {
    const fetchLatest = vi.fn(async () => FULL);
    const h = harness({ isInGame: () => true, fetchLatest });
    expect(await runRecapTrigger(h.deps, fast)).toBe(false);
    expect(fetchLatest).not.toHaveBeenCalled();
    expect(h.play).not.toHaveBeenCalled();
  });

  it("does not play when a match starts while it waits", async () => {
    let inGame = false;
    const h = harness({ isInGame: () => inGame });
    const sleep = h.deps.sleep;
    h.deps.sleep = async (ms) => {
      inGame = true;
      await sleep(ms);
    };
    expect(await runRecapTrigger(h.deps, { ...fast, maxWaitMs: 10_000 })).toBe(
      false,
    );
    expect(h.play).not.toHaveBeenCalled();
  });

  it("waits for the other popups to be gone, and stay gone", async () => {
    let popupUntil = 7_000;
    let clock: () => number = () => 0;
    const h = harness({ popupOpen: () => clock() < popupUntil });
    clock = h.deps.now;
    expect(await runRecapTrigger(h.deps, fast)).toBe(true);
    // Shown only after the popup closed and the quiet period passed.
    expect(h.deps.now()).toBeGreaterThanOrEqual(popupUntil + QUIET_MS);
    popupUntil = 0;
  });

  it("restarts the quiet period when a popup reappears", async () => {
    let clock: () => number = () => 0;
    // Free, then a late popup (a support reply) at 2 s, gone by 4 s.
    const h = harness({
      popupOpen: () => clock() >= 2_000 && clock() < 4_000,
    });
    clock = h.deps.now;
    await runRecapTrigger(h.deps, fast);
    expect(h.deps.now()).toBeGreaterThanOrEqual(4_000 + QUIET_MS);
  });

  it("gives up silently when the menu never frees up", async () => {
    const h = harness({ popupOpen: () => true });
    expect(await runRecapTrigger(h.deps, { ...fast, maxWaitMs: 5_000 })).toBe(
      false,
    );
    expect(h.play).not.toHaveBeenCalled();
  });

  it("handles the API's 204 (no recap) quietly", async () => {
    const h = harness({ fetchLatest: async () => null });
    expect(await runRecapTrigger(h.deps, fast)).toBe(false);
    expect(h.play).not.toHaveBeenCalled();
  });

  it("does not replay a recap already marked seen", async () => {
    const h = harness({ fetchLatest: async () => ({ ...FULL, seen: true }) });
    expect(await runRecapTrigger(h.deps, fast)).toBe(false);
  });

  it("swallows errors", async () => {
    const h = harness({
      fetchLatest: async () => {
        throw new Error("network");
      },
    });
    await expect(runRecapTrigger(h.deps, fast)).resolves.toBe(false);
  });
});

describe("season recap API with a mocked fetch", () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("../../src/client/Auth");
    vi.doUnmock("../../src/client/ApiBase");
    vi.resetModules();
  });

  async function load(response: () => Response | Promise<Response>) {
    vi.doMock("../../src/client/ApiBase", () => ({
      getApiBase: () => "https://api.test",
    }));
    vi.doMock("../../src/client/Auth", () => ({
      userAuth: async () => ({ jwt: "token", claims: {} }),
    }));
    const fetchMock = vi.fn(async () => response());
    vi.stubGlobal("fetch", fetchMock);
    const api = await import("../../src/client/seasonRecap/SeasonRecapApi");
    return { api, fetchMock };
  }

  it("returns the recap of a 200", async () => {
    const { api, fetchMock } = await load(
      () =>
        new Response(JSON.stringify(FULL), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    expect(await api.fetchLatestRecap()).toMatchObject({
      season: 2,
      games: 40,
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain("/season-recap/latest");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer token",
    );
  });

  it("reads a 204 as nothing to show", async () => {
    const { api } = await load(() => new Response(null, { status: 204 }));
    expect(await api.fetchLatestRecap()).toBeNull();
  });

  it("is silent about errors and malformed answers", async () => {
    const bad = await load(() => new Response("nope", { status: 500 }));
    expect(await bad.api.fetchLatestRecap()).toBeNull();
    vi.resetModules();
    const junk = await load(
      () => new Response(JSON.stringify({ season: "x" }), { status: 200 }),
    );
    expect(await junk.api.fetchLatestRecap()).toBeNull();
    vi.resetModules();
    const boom = await load(() => {
      throw new Error("offline");
    });
    expect(await boom.api.fetchLatestRecap()).toBeNull();
    expect(await boom.api.fetchRecapList()).toEqual([]);
  });

  it("marks a season seen with a POST", async () => {
    const { api, fetchMock } = await load(
      () => new Response(null, { status: 204 }),
    );
    await api.markRecapSeen(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain("/season-recap/2/seen");
    expect(init.method).toBe("POST");
  });
});
