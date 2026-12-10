import newsItemsFallback from "resources/news.json";
import streamsFallback from "resources/streams.json";
import { z } from "zod";
import type { NewsItem, StreamsFeed } from "../core/ApiSchemas";
import {
  ChallengesResponse,
  ChallengesResponseSchema,
  ClaimAllRewardsResponse,
  ClaimAllRewardsResponseSchema,
  ClaimRewardResponse,
  ClaimRewardResponseSchema,
  CreatorDashboard,
  CreatorDashboardSchema,
  CreatorPayoutMethod,
  GetMyTribeNamesResponse,
  GetMyTribeNamesResponseSchema,
  GlobalLeaderboardResponse,
  GlobalLeaderboardResponseSchema,
  HiddenNameResponseSchema,
  NationsLeaderboardResponse,
  NationsLeaderboardResponseSchema,
  NewsItemSchema,
  PaymentsCheckoutResponse,
  PaymentsCheckoutResponseSchema,
  PaymentsHandoff,
  PaymentsKind,
  PaymentsKindSchema,
  PaymentsProvider,
  PlayerGameModeFilter,
  PlayerGameTypeFilter,
  PlayerProfile,
  PlayerProfileSchema,
  PostTribeBoostResponse,
  PostTribeBoostResponseSchema,
  PostTribeNameResponse,
  PostTribeNameResponseSchema,
  PublicCreatorSchema,
  PublicPlayerGamesResponse,
  PublicPlayerGamesResponseSchema,
  PurchasePackResponse,
  PurchasePackResponseSchema,
  PutCreatorResponseSchema,
  PutUsernameResponse,
  PutUsernameResponseSchema,
  RankedFfaLeaderboardResponse,
  RankedFfaLeaderboardResponseSchema,
  RankedLeaderboardResponse,
  RankedLeaderboardResponseSchema,
  RankedMapVote,
  RankedMapVoteSchema,
  RankedQueueState,
  RankedQueueStateSchema,
  RankedSeason,
  RankedSeasonSchema,
  RankedStatus,
  RankedStatusSchema,
  RivalSchema,
  SoloLeaderboardResponse,
  SoloLeaderboardResponseSchema,
  SteamFinalizeResponseSchema,
  SteamOrderResolution,
  StreamsFeedSchema,
  TournamentDetail,
  TournamentDetailSchema,
  TournamentMatch,
  TournamentMatchSchema,
  TournamentSummary,
  TournamentSummarySchema,
  TribeStatsResponse,
  TribeStatsResponseSchema,
  UserMeResponse,
  UserMeResponseSchema,
} from "../core/ApiSchemas";
import {
  AnalyticsRecord,
  ArchivedAnalyticsRecordSchema,
  GameConfig,
  GameInfo,
} from "../core/Schemas";
import { UserSettings } from "../core/game/UserSettings";
import { getApiBase, getAudience } from "./ApiBase";
import {
  getAuthHeader,
  getPlayToken,
  isSessionActive,
  logOut,
  userAuth,
} from "./Auth";
import { ClientEnv } from "./ClientEnv";
import { offlineCopy, rememberForOffline } from "./DesktopOffline";
import { ensureServerList } from "./ServerList";
import { playerLanguage } from "./Utils";

export async function fetchPlayerById(
  playerId: string,
): Promise<PlayerProfile | false> {
  try {
    const userAuthResult = await userAuth();
    if (!userAuthResult) return false;
    const { jwt } = userAuthResult;

    const url = `${getApiBase()}/player/${encodeURIComponent(playerId)}`;

    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${jwt}`,
      },
    });

    if (res.status !== 200) {
      console.warn(
        "fetchPlayerById: unexpected status",
        res.status,
        res.statusText,
      );
      return false;
    }

    const json = await res.json();
    const parsed = PlayerProfileSchema.safeParse(json);
    if (!parsed.success) {
      console.warn("fetchPlayerById: Zod validation failed", parsed.error);
      return false;
    }

    return parsed.data;
  } catch (err) {
    console.warn("fetchPlayerById: request failed", err);
    return false;
  }
}

// GET /public/player/:publicId — public player profile (stats tree). No auth,
// so logged-out visitors can view shared profiles.
export async function fetchPublicPlayerProfile(
  publicId: string,
): Promise<PlayerProfile | false> {
  try {
    const url = `${getApiBase()}/public/player/${encodeURIComponent(publicId)}`;

    const res = await fetch(url, {
      headers: { Accept: "application/json" },
    });

    if (res.status !== 200) {
      console.warn(
        "fetchPublicPlayerProfile: unexpected status",
        res.status,
        res.statusText,
      );
      return false;
    }

    const json = await res.json();
    const parsed = PlayerProfileSchema.safeParse(json);
    if (!parsed.success) {
      console.warn(
        "fetchPublicPlayerProfile: Zod validation failed",
        parsed.error,
      );
      return false;
    }

    return parsed.data;
  } catch (err) {
    console.warn("fetchPublicPlayerProfile: request failed", err);
    return false;
  }
}

const MyGameResultSchema = z.object({
  gameId: z.string(),
  won: z.boolean(),
  // Medals the game paid; 0 when it paid nothing (too short, too few
  // signed-in players, daily cap reached).
  soft: z.number().int().min(0),
});
export type MyGameResult = z.infer<typeof MyGameResultSchema>;
type Rival = z.infer<typeof RivalSchema>;

// GET /users/@me/games/:gameId — what a finished multiplayer game gave the
// signed-in player. The API only knows the game once the game server has
// posted it, a few seconds after the winner is settled: null until then, and
// on any error, so callers poll.
export async function fetchMyGameResult(
  gameId: string,
): Promise<MyGameResult | null> {
  try {
    const userAuthResult = await userAuth();
    if (!userAuthResult) return null;
    const res = await fetch(
      `${getApiBase()}/users/@me/games/${encodeURIComponent(gameId)}`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${userAuthResult.jwt}`,
        },
      },
    );
    if (res.status !== 200) return null;
    const parsed = MyGameResultSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// GET /users/@me/rival — the registered player the signed-in player meets most
// in recent games, or null (no rival yet, signed out, any error).
export async function fetchMyRival(): Promise<Rival | null> {
  try {
    const userAuthResult = await userAuth();
    if (!userAuthResult) return null;
    const res = await fetch(`${getApiBase()}/users/@me/rival`, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${userAuthResult.jwt}`,
      },
    });
    if (res.status !== 200) return null;
    const parsed = z
      .object({ rival: RivalSchema.nullable() })
      .safeParse(await res.json());
    return parsed.success ? parsed.data.rival : null;
  } catch {
    return null;
  }
}

// GET /public/player/:publicId/games — keyset-paginated personal game history.
// Public (no auth). `filter` (mode bucket) and `type` (game-type split) are
// orthogonal; `cursor` is the opaque token from the previous response's
// nextCursor — round-trip verbatim, never construct it.
export async function fetchPublicPlayerGames(
  publicId: string,
  opts: {
    filter?: PlayerGameModeFilter;
    type?: PlayerGameTypeFilter;
    cursor?: string;
  } = {},
): Promise<PublicPlayerGamesResponse | { error: "failed" }> {
  try {
    const url = new URL(
      `${getApiBase()}/public/player/${encodeURIComponent(publicId)}/games`,
    );
    if (opts.filter) url.searchParams.set("filter", opts.filter);
    if (opts.type) url.searchParams.set("type", opts.type);
    if (opts.cursor) url.searchParams.set("cursor", opts.cursor);

    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      console.warn(
        "fetchPublicPlayerGames: unexpected status",
        res.status,
        res.statusText,
      );
      return { error: "failed" };
    }

    const json = await res.json();
    const parsed = PublicPlayerGamesResponseSchema.safeParse(json);
    if (!parsed.success) {
      console.warn(
        "fetchPublicPlayerGames: Zod validation failed",
        parsed.error,
      );
      return { error: "failed" };
    }
    return parsed.data;
  } catch (err) {
    console.warn("fetchPublicPlayerGames: request failed", err);
    return { error: "failed" };
  }
}

let __userMe: Promise<UserMeResponse | false> | null = null;

// The profile outlives the session it describes unless this is dropped with
// it: getUserMe answers from the cache before it checks authentication, so a
// consumer calling it after a background logout would read the expired
// account straight back. Handled here rather than in Auth, which cannot
// import this module — the dependency runs the other way.
document.addEventListener("session-cleared", () => invalidateUserMe());
/**
 * True for the rejection AbortSignal.timeout (or an explicit abort) produces.
 * Deliberately narrow: a client-imposed deadline is the one failure that says
 * nothing at all about the account, so it is the one worth retrying.
 */
function isAbortError(e: unknown): boolean {
  const name = (e as { name?: unknown } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
}

/**
 * One /users/@me round trip, with no memoisation of any kind.
 *
 * `aborted` distinguishes the one failure that concluded nothing about the
 * account (a deadline we imposed ourselves) from every other falsy answer,
 * which is a conclusion. Only getUserMe acts on it; see the un-caching rule
 * there.
 */
async function requestUserMe(): Promise<{
  profile: UserMeResponse | false;
  aborted: boolean;
}> {
  try {
    const userAuthResult = await userAuth();
    if (!userAuthResult) return { profile: false, aborted: false };
    const { jwt, claims } = userAuthResult;

    // Get the user object. Bounded like the other auth calls (see
    // Auth.ts doSteamLogin) because getUserMe memoises the promise around
    // this: a response that never settles is not one slow call, it pins
    // __userMe on a forever-pending promise and every later getUserMe() in
    // the session — cosmetics, store, inventory, the multiplayer join path —
    // awaits that same promise. An abort lands in the catch below, which
    // returns false, the same answer a signed-out player already gets.
    const response = await fetch(getApiBase() + "/users/@me", {
      headers: {
        authorization: `Bearer ${jwt}`,
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401) {
      // Only when the session that issued this request is still the current
      // one — the same guard, and the same reason, as the setPlayerId one
      // below. logOut() POSTs /auth/logout with credentials, revoking
      // whatever refresh cookie is live *now*, so a 401 that merely reports
      // the death of a session already replaced (sign-out then sign-in while
      // this was in flight) would end the session that replaced it, signing
      // out the player who just signed in. A 401 for the session that is
      // still current is a genuine conclusion about it and still ends it.
      //
      // Clearing the session announces itself (see clearLocalSession), so
      // consumers holding account state don't mistake this for the
      // transient failure the `false` below also represents.
      if (isSessionActive(claims.sub)) {
        await logOut();
      }
      return { profile: false, aborted: false };
    }
    if (response.status !== 200) return { profile: false, aborted: false };
    const body: unknown = await response.json();
    const result = UserMeResponseSchema.safeParse(body);
    if (!result.success) {
      const error = z.prettifyError(result.error);
      console.error("Invalid response", error);
      return { profile: false, aborted: false };
    }
    // Activate this player's cosmetic selections (and adopt any made while
    // logged out) before the profile is handed to callers — but not if the
    // session changed (logout, account switch) while the request was in
    // flight: a stale response must not reactivate the old player's scope.
    if (isSessionActive(claims.sub)) {
      UserSettings.setPlayerId(result.data.player.publicId);
      rememberForOffline("profile", body);
    }
    return { profile: result.data, aborted: false };
  } catch (e) {
    return { profile: false, aborted: isAbortError(e) };
  }
}

// Offline in the Steam app: the profile the online game last saw
// (DesktopOffline.ts), for the inventory and the chosen cosmetics in solo.
async function offlineProfile(): Promise<UserMeResponse | false> {
  const result = UserMeResponseSchema.safeParse(await offlineCopy("profile"));
  if (!result.success) return false;
  UserSettings.setPlayerId(result.data.player.publicId);
  return result.data;
}

export async function getUserMe(): Promise<UserMeResponse | false> {
  if (__userMe !== null) {
    return __userMe;
  }
  // A holder rather than a plain local so the body below can recognise its
  // own promise as the cached one. Filled in immediately after, which is
  // always before any await inside can resume.
  const attempt: { request?: Promise<UserMeResponse | false> } = {};
  attempt.request = (async () => {
    const { profile: online, aborted } = await requestUserMe();
    const profile = online === false ? await offlineProfile() : online;
    // Un-cache a timeout, and ONLY a timeout. Every other falsy answer is
    // a conclusion about the account — signed out, a 401, a rejected token
    // — and stays remembered; re-deriving those would put an /auth/refresh
    // behind every getUserMe() call for every logged-out player, which is
    // the storm, not the fix. A deadline we imposed ourselves concluded
    // nothing, so leaving it cached would strand a merely-slow connection
    // as "signed out" for the rest of the session: no player-scoped
    // settings, no cosmetics, no verified badge, recoverable only by
    // reloading. Same shape as fetchCosmetics, for the same reason.
    // Remembering an unreachable backend so the retry is not paid at full
    // price is OPE-403.
    //
    // Cleared here rather than from a .then on the request: this runs
    // before the promise resolves, so a caller awaiting it cannot observe
    // the timed-out answer still cached. attempt.request is always set by
    // now — this line can only be reached after an await.
    if (aborted && __userMe === attempt.request) {
      __userMe = null;
    }
    return profile;
  })();
  __userMe = attempt.request;
  return attempt.request;
}

export function invalidateUserMe() {
  __userMe = null;
}

// ------------------------------------------------- identity confirmation
// Important actions (deleting the account, a new username, two-step sign-in
// on or off) are confirmed first when the account is guarded: the API
// answers 403 { code: "step_up" }, the security modal gets the confirmation
// (email code or Steam), and the call is made again with its token.
export type StepUpAction =
  | "delete"
  | "rename"
  | "two_factor_on"
  | "two_factor_off";
// Resolves to the confirmation token, or null when the player cancelled (or
// left for Steam to confirm).
type StepUpHandler = (action: StepUpAction) => Promise<string | null>;
let stepUpHandler: StepUpHandler | null = null;

export function setStepUpHandler(handler: StepUpHandler): void {
  stepUpHandler = handler;
}

// The response, or the response of the call made again once the player
// confirmed. A 403 { code: "step_up" } left means they didn't.
async function withStepUp(
  action: StepUpAction,
  call: (headers: Record<string, string>) => Promise<Response>,
): Promise<Response> {
  const response = await call({});
  if (!stepUpHandler || !(await isStepUpRefusal(response))) return response;
  const token = await stepUpHandler(action);
  if (token === null) return response;
  return call({ "X-Step-Up": token });
}

// Whether the API asked for an identity confirmation (403 step_up). Reads a
// copy of the body, so the caller can still read it.
async function isStepUpRefusal(response: Response): Promise<boolean> {
  if (response.status !== 403 || typeof response.clone !== "function") {
    return false;
  }
  const body = await response
    .clone()
    .json()
    .catch(() => null);
  return body?.code === "step_up";
}

export type StepUpStart =
  | { method: null }
  | { method: "steam" }
  | { method: "email"; challenge: string };

// Asks the API how to confirm `action`, emailing a code when that is how.
export async function startStepUp(
  action: StepUpAction,
): Promise<StepUpStart | null> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/verify/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
        "X-Lang": playerLanguage(),
      },
      body: JSON.stringify({ action }),
    });
    if (!response.ok) return null;
    return (await response.json()) as StepUpStart;
  } catch (e) {
    console.error("startStepUp failed", e);
    return null;
  }
}

export type StepUpFinish =
  | { ok: true; token: string }
  | { ok: false; code: string; attemptsLeft?: number };

// The confirmation: the emailed code, or a Steam ticket from the Steam app.
export async function finishStepUp(
  action: StepUpAction,
  proof: { challenge: string; code: string } | { steamTicket: string },
): Promise<StepUpFinish> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ action, ...proof }),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && typeof body?.token === "string") {
      return { ok: true, token: body.token };
    }
    return {
      ok: false,
      code: typeof body?.code === "string" ? body.code : "invalid",
      attemptsLeft:
        typeof body?.attemptsLeft === "number" ? body.attemptsLeft : undefined,
    };
  } catch (e) {
    console.error("finishStepUp failed", e);
    return { ok: false, code: "network" };
  }
}

// On the website, where a Steam account confirms by signing in to Steam.
export async function steamStepUpUrl(
  action: StepUpAction,
): Promise<string | null> {
  try {
    const redirect = encodeURIComponent(window.location.origin + "/");
    const response = await fetch(
      `${getApiBase()}/auth/stepup/steam?action=${action}&redirect_uri=${redirect}`,
      { headers: { Authorization: await getAuthHeader() } },
    );
    const body = await response.json().catch(() => null);
    return typeof body?.url === "string" ? body.url : null;
  } catch (e) {
    console.error("steamStepUpUrl failed", e);
    return null;
  }
}

export type DeleteAccountResult =
  // 204: deletion queued — the server deletes the account 24 hours later.
  | { ok: true }
  // The player didn't confirm their identity: nothing happened.
  | { ok: false; code: "cancelled" }
  // 401: missing/unknown/expired refresh token — already logged out, and the
  // server cleared the cookie.
  | { ok: false; code: "logged_out" }
  // 403: refused by policy. `message` is the server's player-facing reason
  // (root player / banned account), shown as-is.
  | { ok: false; code: "forbidden"; message?: string }
  // 429: the global deletion rate limit (one per 20 minutes across all
  // players) — nothing was queued, try again later.
  | { ok: false; code: "rate_limited" }
  // Anything else: the client shows a "contact support" failure.
  | { ok: false; code: "failed" };

// DELETE /users/@me — queues the account for deletion; the server performs it
// 24 hours later, and only support can cancel in the meantime (there is no
// self-service cancel endpoint). The HttpOnly refresh cookie is the credential
// (same as /auth/logout), so no Authorization header. On 204 every session on
// every device is invalidated and the cookie is cleared — callers drop local
// auth state themselves and must NOT call /auth/logout afterwards. Signing in
// again during the 24 hours works but does not cancel the deletion.
export async function deleteAccount(): Promise<DeleteAccountResult> {
  try {
    const response = await withStepUp("delete", (headers) =>
      fetch(`${getApiBase()}/users/@me`, {
        method: "DELETE",
        credentials: "include",
        // Only the confirmation: the refresh cookie authenticates deletion.
        headers: Object.keys(headers).length ? headers : undefined,
      }),
    );
    if (response.status === 401) {
      return { ok: false, code: "logged_out" };
    }
    if (await isStepUpRefusal(response)) {
      return { ok: false, code: "cancelled" };
    }
    if (response.status === 403) {
      const body = await response.json().catch(() => null);
      return {
        ok: false,
        code: "forbidden",
        message: typeof body?.message === "string" ? body.message : undefined,
      };
    }
    if (response.status === 429) {
      return { ok: false, code: "rate_limited" };
    }
    if (!response.ok) {
      console.error(
        "deleteAccount: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    return { ok: true };
  } catch (e) {
    console.error("deleteAccount: request failed", e);
    return { ok: false, code: "failed" };
  }
}

// POST /marketing/consent — record the player's marketing-email choice
// (client-driven consent). Called by the consent toast and account settings.
// Invalidates the cached /users/@me so the new decision is reflected on the
// next read. Returns true on success.
// Turns two-step sign-in (an email code on new devices) on or off.
export async function setTwoFactor(
  enabled: boolean,
): Promise<"ok" | "cancelled" | "failed"> {
  try {
    const response = await withStepUp(
      enabled ? "two_factor_on" : "two_factor_off",
      async (headers) =>
        fetch(`${getApiBase()}/users/@me/two-factor`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: await getAuthHeader(),
            ...headers,
          },
          body: JSON.stringify({ enabled }),
        }),
    );
    if (await isStepUpRefusal(response)) return "cancelled";
    if (!response.ok) return "failed";
    invalidateUserMe();
    return "ok";
  } catch (e) {
    console.error("setTwoFactor failed", e);
    return "failed";
  }
}

export async function setMarketingConsent(
  consented: boolean,
): Promise<boolean> {
  try {
    const response = await fetch(`${getApiBase()}/marketing/consent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ consented }),
    });
    if (response.status === 401) {
      await logOut();
      return false;
    }
    if (!response.ok) {
      console.error(
        "setMarketingConsent: request failed",
        response.status,
        response.statusText,
      );
      return false;
    }
    invalidateUserMe();
    return true;
  } catch (e) {
    console.error("setMarketingConsent: request failed", e);
    return false;
  }
}

export type UpdateUsernameResult =
  | { ok: true; data: PutUsernameResponse }
  | { ok: false; code: "invalid"; message?: string }
  | { ok: false; code: "profane" }
  | { ok: false; code: "taken" }
  // A subscriber asked for a bare name another subscriber holds. Nothing was
  // written and no cooldown was spent; resubmit with acceptSuffixed to take
  // the numbered form (spec, 10 Sept 2026).
  | { ok: false; code: "bare_taken"; base: string }
  | { ok: false; code: "cooldown"; retryAfterSeconds: number | null }
  // The player didn't confirm their identity: nothing happened.
  | { ok: false; code: "cancelled" }
  | { ok: false; code: "failed" };

// PUT /users/@me/username — renames the account username. Every failure is
// atomic (no name change, no cooldown consumed). The surviving plain 409
// bodies ("name equals an existing public id" and "suffix space exhausted")
// map to "taken": the user remedy is the same — pick another name. A 409
// carrying code BARE_NAME_TAKEN maps to "bare_taken": the caller offers the
// numbered form and, on yes, calls again with `acceptSuffixed`. Invalidates
// the cached /users/@me on success so the next read reflects the new name.
//
// Against an API that predates the strict rule, a held bare name still comes
// back as a 200 with `bareClaim: "unavailable"` — a real rename that consumed
// the cooldown — so `ok: true` callers must still read `data.bareClaim` and
// say so (see UsernamePanel.warnBareClaimUnavailable).
export async function updateUsername(
  username: string,
  opts: { acceptSuffixed?: boolean } = {},
): Promise<UpdateUsernameResult> {
  try {
    const response = await withStepUp("rename", async (headers) =>
      fetch(`${getApiBase()}/users/@me/username`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: await getAuthHeader(),
          ...headers,
        },
        body: JSON.stringify(
          opts.acceptSuffixed
            ? { username, acceptSuffixed: true }
            : { username },
        ),
      }),
    );
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (await isStepUpRefusal(response)) {
      return { ok: false, code: "cancelled" };
    }
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      if (body?.code === "USERNAME_PROFANE") {
        return { ok: false, code: "profane" };
      }
      return {
        ok: false,
        code: "invalid",
        message: typeof body?.reason === "string" ? body.reason : undefined,
      };
    }
    if (response.status === 409) {
      const body = await response.json().catch(() => null);
      if (body?.code === "BARE_NAME_TAKEN") {
        return {
          ok: false,
          code: "bare_taken",
          base: typeof body.base === "string" ? body.base : username,
        };
      }
      return { ok: false, code: "taken" };
    }
    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After");
      const seconds = retryAfter === null ? NaN : Number(retryAfter);
      return {
        ok: false,
        code: "cooldown",
        retryAfterSeconds: Number.isFinite(seconds) ? seconds : null,
      };
    }
    if (!response.ok) {
      console.error(
        "updateUsername: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    const parsed = PutUsernameResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error("updateUsername: Zod validation failed", parsed.error);
      return { ok: false, code: "failed" };
    }
    invalidateUserMe();
    return { ok: true, data: parsed.data };
  } catch (e) {
    console.error("updateUsername: request failed", e);
    return { ok: false, code: "failed" };
  }
}

// GET /creators/code/:code — public lookup for a creator by their code
// (Creator Code programme), e.g. to preview/prefill an openfront.io/c/CODE
// share link before binding. No auth. 404 means the code doesn't resolve to
// any (active) creator; folds into null along with every other failure —
// callers can't act on the difference.
export async function getCreatorByCode(
  code: string,
): Promise<{ code: string; displayName: string } | null> {
  try {
    const response = await fetch(
      `${getApiBase()}/creators/code/${encodeURIComponent(code)}`,
      { headers: { Accept: "application/json" } },
    );
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      console.error(
        "getCreatorByCode: request failed",
        response.status,
        response.statusText,
      );
      return null;
    }
    const parsed = PublicCreatorSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error("getCreatorByCode: Zod validation failed", parsed.error);
      return null;
    }
    return { code: parsed.data.code, displayName: parsed.data.displayName };
  } catch (e) {
    console.error("getCreatorByCode: request failed", e);
    return null;
  }
}

export type SetCreatorCodeResult =
  | { ok: true; creator: { code: string; displayName: string } }
  | {
      ok: false;
      code:
        | "invalid"
        | "not_found"
        | "self_referral"
        | "failed"
        | "rate_limited";
    }
  | { ok: false; code: "cooldown"; retryAfterSeconds: number | null };

const SET_CREATOR_CODE_ERROR_CODES = [
  "invalid",
  "not_found",
  "self_referral",
] as const;
type SetCreatorCodeErrorCode = (typeof SET_CREATOR_CODE_ERROR_CODES)[number];
function isSetCreatorCodeErrorCode(
  value: unknown,
): value is SetCreatorCodeErrorCode {
  return (
    typeof value === "string" &&
    (SET_CREATOR_CODE_ERROR_CODES as readonly string[]).includes(value)
  );
}

// PUT /users/@me/creator {code} — binds (or switches) the caller's supported
// creator (Creator Code programme). One bind/switch consumes a 7-day change
// cooldown before the next one is allowed; re-confirming the SAME creator is
// a no-op 200 that does not consume it (handled server-side).
//
// This endpoint answers its own failures with a body carrying `code` — a 400
// for invalid/not_found/self_referral, and its own 429 for the cooldown
// (with a Retry-After header). But it also sits behind a SEPARATE, shared
// 10s debounce in front of every mutating endpoint, which can ALSO 429 —
// and that response carries no `ok`/`code` fields at all. Only trust
// `code === "cooldown"` to mean the real 7-day cooldown; any other 429 (the
// debounce, or anything unrecognized) maps to "rate_limited".
//
// Invalidates the cached /users/@me on success so the bound creator (and the
// fresh cooldown) show up on the next read.
export async function setCreatorCode(
  code: string,
): Promise<SetCreatorCodeResult> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/creator`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ code }),
    });
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      const bodyCode: unknown = body?.code;
      return {
        ok: false,
        code: isSetCreatorCodeErrorCode(bodyCode) ? bodyCode : "failed",
      };
    }
    if (response.status === 429) {
      const body = await response.json().catch(() => null);
      if (body?.code === "cooldown") {
        const retryAfter = response.headers.get("Retry-After");
        const seconds = retryAfter === null ? NaN : Number(retryAfter);
        return {
          ok: false,
          code: "cooldown",
          retryAfterSeconds: Number.isFinite(seconds) ? seconds : null,
        };
      }
      return { ok: false, code: "rate_limited" };
    }
    if (!response.ok) {
      console.error(
        "setCreatorCode: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    const parsed = PutCreatorResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error("setCreatorCode: Zod validation failed", parsed.error);
      return { ok: false, code: "failed" };
    }
    invalidateUserMe();
    return { ok: true, creator: parsed.data.creator };
  } catch (e) {
    console.error("setCreatorCode: request failed", e);
    return { ok: false, code: "failed" };
  }
}

export type ClearCreatorCodeResult =
  | { ok: true }
  | { ok: false; code: "rate_limited" | "failed" };

// DELETE /users/@me/creator — unbinds the caller's supported creator, if any
// (Creator Code programme). Always safe: unbinding is never gated by the
// 7-day change cooldown (that cooldown only governs the NEXT bind, whose
// anchor moves to "now" on unbind) — so unlike setCreatorCode's 429, a 429
// here can only ever be the shared 10s mutation debounce, never a real
// cooldown, and maps straight to "rate_limited". Invalidates the cached
// /users/@me on success so the cleared binding shows up on the next read.
export async function clearCreatorCode(): Promise<ClearCreatorCodeResult> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/creator`, {
      method: "DELETE",
      headers: {
        Authorization: await getAuthHeader(),
      },
    });
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (response.status === 429) {
      return { ok: false, code: "rate_limited" };
    }
    if (!response.ok) {
      console.error(
        "clearCreatorCode: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    invalidateUserMe();
    return { ok: true };
  } catch (e) {
    console.error("clearCreatorCode: request failed", e);
    return { ok: false, code: "failed" };
  }
}

// GET /users/@me/creator/dashboard — the caller's creator page, or null when
// they aren't a partnered creator (404) or the request failed.
export async function getCreatorDashboard(): Promise<CreatorDashboard | null> {
  try {
    const response = await fetch(
      `${getApiBase()}/users/@me/creator/dashboard`,
      { headers: { Authorization: await getAuthHeader() } },
    );
    if (response.status === 401) {
      await logOut();
      return null;
    }
    if (!response.ok) return null;
    const parsed = CreatorDashboardSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error("getCreatorDashboard: Zod validation failed", parsed.error);
      return null;
    }
    return parsed.data;
  } catch (e) {
    console.error("getCreatorDashboard: request failed", e);
    return null;
  }
}

export type CreatorPayoutResult =
  | { ok: true; dashboard: CreatorDashboard }
  | {
      ok: false;
      code:
        | "below_minimum"
        | "already_requested"
        | "terminated"
        | "no_payout_details"
        | "rate_limited"
        | "failed";
    };

// POST /users/@me/creator/payouts {currency} — asks for everything available
// in that currency. Paid by hand by an admin, so it only files a request.
export async function requestCreatorPayout(
  currency: string,
): Promise<CreatorPayoutResult> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/creator/payouts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ currency }),
    });
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (response.status === 429) return { ok: false, code: "rate_limited" };
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const reason: unknown = body?.reason;
      if (
        reason === "below_minimum" ||
        reason === "already_requested" ||
        reason === "terminated" ||
        reason === "no_payout_details"
      ) {
        return { ok: false, code: reason };
      }
      return { ok: false, code: "failed" };
    }
    const parsed = CreatorDashboardSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error(
        "requestCreatorPayout: Zod validation failed",
        parsed.error,
      );
      return { ok: false, code: "failed" };
    }
    return { ok: true, dashboard: parsed.data };
  } catch (e) {
    console.error("requestCreatorPayout: request failed", e);
    return { ok: false, code: "failed" };
  }
}

const PAYOUT_DETAILS_ERROR_CODES = [
  "invalid_method",
  "invalid_holder",
  "invalid_iban",
  "invalid_email",
] as const;
type PayoutDetailsErrorCode = (typeof PAYOUT_DETAILS_ERROR_CODES)[number];
function isPayoutDetailsErrorCode(
  value: unknown,
): value is PayoutDetailsErrorCode {
  return (
    typeof value === "string" &&
    (PAYOUT_DETAILS_ERROR_CODES as readonly string[]).includes(value)
  );
}

export type CreatorPayoutDetailsResult =
  | { ok: true; dashboard: CreatorDashboard }
  | { ok: false; code: PayoutDetailsErrorCode | "rate_limited" | "failed" };

// PUT /users/@me/creator/payout-details {method, holder, account} — where the
// creator's withdrawals are sent (an IBAN or a PayPal address).
export async function saveCreatorPayoutDetails(details: {
  method: CreatorPayoutMethod;
  holder: string;
  account: string;
}): Promise<CreatorPayoutDetailsResult> {
  try {
    const response = await fetch(
      `${getApiBase()}/users/@me/creator/payout-details`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: await getAuthHeader(),
        },
        body: JSON.stringify(details),
      },
    );
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (response.status === 429) return { ok: false, code: "rate_limited" };
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const reason: unknown = body?.reason;
      return {
        ok: false,
        code: isPayoutDetailsErrorCode(reason) ? reason : "failed",
      };
    }
    const parsed = CreatorDashboardSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error(
        "saveCreatorPayoutDetails: Zod validation failed",
        parsed.error,
      );
      return { ok: false, code: "failed" };
    }
    return { ok: true, dashboard: parsed.data };
  } catch (e) {
    console.error("saveCreatorPayoutDetails: request failed", e);
    return { ok: false, code: "failed" };
  }
}

// POST /users/@me/hidden-name draws a new random fake name; DELETE turns it
// off. Returns the new name (null when off), or undefined on failure.
// Invalidates the cached /users/@me so the next join uses it.
export async function setHiddenName(
  enabled: boolean,
): Promise<string | null | undefined> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/hidden-name`, {
      method: enabled ? "POST" : "DELETE",
      headers: { Authorization: await getAuthHeader() },
    });
    if (response.status === 401) {
      await logOut();
      return undefined;
    }
    if (!response.ok) return undefined;
    const parsed = HiddenNameResponseSchema.safeParse(await response.json());
    if (!parsed.success) return undefined;
    invalidateUserMe();
    return parsed.data.name;
  } catch (e) {
    console.error("setHiddenName: request failed", e);
    return undefined;
  }
}

// POST /users/@me/warnings/:id/ack: the player read a moderation warning.
// True when the server recorded it; on failure the notice comes back at the
// next visit.
// POST /users/@me/appeals: the player contests a sanction (ContestModal).
export async function submitAppeal(
  kind: "ban" | "ranked_ban" | "warning" | "tgs_cancel",
  text: string,
  ref?: string,
): Promise<"ok" | "rate_limited" | "failed"> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/appeals`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ kind, text, ...(ref ? { ref } : {}) }),
    });
    if (response.status === 429) return "rate_limited";
    return response.ok ? "ok" : "failed";
  } catch (e) {
    console.error("submitAppeal: request failed", e);
    return "failed";
  }
}

export async function acknowledgeWarning(id: number): Promise<boolean> {
  try {
    const response = await fetch(
      `${getApiBase()}/users/@me/warnings/${encodeURIComponent(id)}/ack`,
      { method: "POST", headers: { Authorization: await getAuthHeader() } },
    );
    if (response.ok) invalidateUserMe();
    return response.ok;
  } catch (e) {
    console.error("acknowledgeWarning: request failed", e);
    return false;
  }
}

// PUT /users/@me/badge: the badge the player picked to show (or "none"),
// so the leaderboards show it too. Best effort.
export async function saveBadgeChoice(badge: string): Promise<void> {
  try {
    await fetch(`${getApiBase()}/users/@me/badge`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ badge }),
    });
  } catch (e) {
    console.error("saveBadgeChoice: request failed", e);
  }
}

// POST /users/@me/deluxe/seen: the Deluxe edition's reward screen was shown.
// On failure it shows again at the next visit.
export async function markDeluxeSeen(): Promise<boolean> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/deluxe/seen`, {
      method: "POST",
      headers: { Authorization: await getAuthHeader() },
    });
    if (response.ok) invalidateUserMe();
    return response.ok;
  } catch (e) {
    console.error("markDeluxeSeen: request failed", e);
    return false;
  }
}

// POST /users/@me/pioneer/seen: the "Pionnier" reward screen was shown.
// On failure it shows again at the next visit.
export async function markPioneerSeen(): Promise<boolean> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/pioneer/seen`, {
      method: "POST",
      headers: { Authorization: await getAuthHeader() },
    });
    if (response.ok) invalidateUserMe();
    return response.ok;
  } catch (e) {
    console.error("markPioneerSeen: request failed", e);
    return false;
  }
}

// GET /users/@me/tribe_names — the player's purchased custom tribe names plus
// the current purchase price. Auth required; returns false when logged out or
// on any error (callers show a login/empty state rather than a hard failure).
export async function getMyTribeNames(): Promise<
  GetMyTribeNamesResponse | false
> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/tribe_names`, {
      headers: {
        Authorization: await getAuthHeader(),
      },
    });
    if (response.status === 401) {
      await logOut();
      return false;
    }
    if (!response.ok) {
      console.error(
        "getMyTribeNames: request failed",
        response.status,
        response.statusText,
      );
      return false;
    }
    const parsed = GetMyTribeNamesResponseSchema.safeParse(
      await response.json(),
    );
    if (!parsed.success) {
      console.error("getMyTribeNames: Zod validation failed", parsed.error);
      return false;
    }
    return parsed.data;
  } catch (e) {
    console.error("getMyTribeNames: request failed", e);
    return false;
  }
}

// The branch key the shared spend helper returns when a refund or chargeback
// has left the wallet negative. A machine key, never prose: it must not reach
// the player, which is what happened before the debt paths were handled.
//
// Since OPE-389 the API sends it as `code`; before that the same token was
// the `reason`, which is exactly why it used to be rendered. One constant
// because the token is the same either way.
const DEBT_REFUSAL_CODE = "insufficient_balance_debt";

// Stands in for a `code` key that is present but is not a usable machine key
// (42, "", null). That is not the same as absent: the server did mean to send
// a code, so falling back to matching its English would be reading a body we
// have already established we do not understand. Nothing maps this, so every
// caller lands on its generic failure. Not a valid identifier, so no code the
// API could ever add collides with it.
const UNUSABLE_REFUSAL_CODE = " unusable";

// The stable machine key the API puts beside the prose `reason` in a 400
// (OPE-389). `undefined` means the key is absent — an older server that
// predates the codes, or a body that is not a refusal at all — and only that
// leaves the caller on its pre-OPE-389 string matching. Nothing but the
// presence and identity of this key is trusted: it is never rendered or
// logged.
function refusalCode(body: unknown): string | undefined {
  if (body === null || typeof body !== "object" || !("code" in body)) {
    return undefined;
  }
  const code = (body as { code?: unknown }).code;
  return typeof code === "string" && code !== "" ? code : UNUSABLE_REFUSAL_CODE;
}

// Reads the debt refusal off a 400 body for every spend path. Returns
// undefined when this is not that refusal, so the caller carries on matching
// its own reasons; otherwise it returns the result the caller should return.
//
// The amount IS the message ("your balance is X in debt"), so a debt we
// cannot state is worse than a generic failure — it would render a blank, or
// "[object Object]", at the player. A string of digits only: the API sends a
// stringified positive bigint, so everything else (missing, empty, negative,
// an object) fails closed.
//
// Type-checked before the pattern rather than stringified into it, because
// String() launders things that are not amounts into ones that look like
// amounts: String(300) and String([300]) are both "300". Whatever the API
// starts sending, it has to be the string it promises.
//
// `context` is the calling function's name as a literal at each call site.
// Nothing from the body reaches the warn: an amount we rejected is by
// definition one we do not understand.
function parseDebtRefusal(
  body: unknown,
  context: string,
):
  | { ok: false; code: "debt"; debt: string }
  | { ok: false; code: "failed" }
  | undefined {
  const code = refusalCode(body);
  // `code` when the server sends one, the old prose token only when it does
  // not: production can lag the API, so the string match stays as a fallback
  // and never as an override.
  const isDebt =
    code !== undefined
      ? code === DEBT_REFUSAL_CODE
      : (body as { reason?: unknown } | null | undefined)?.reason ===
        DEBT_REFUSAL_CODE;
  if (!isDebt) return undefined;
  const debt = (body as { debt?: unknown } | null | undefined)?.debt;
  if (typeof debt !== "string" || !/^\d+$/.test(debt)) {
    console.warn(`${context}: debt refusal with no usable amount`);
    return { ok: false, code: "failed" };
  }
  return { ok: false, code: "debt", debt };
}

export type PurchaseTribeNameResult =
  | { ok: true; data: PostTribeNameResponse }
  // 400 "Insufficient balance": the balance moved since the client's
  // pre-check. Nothing charged.
  | { ok: false; code: "insufficient_balance" }
  // 400 insufficient_balance_debt: a refund/chargeback left the wallet
  // negative; `debt` (bigint string) must be settled before anything is
  // spendable. Nothing charged.
  | { ok: false; code: "debt"; debt: string }
  // 400: the name itself was refused. Each of the server's refusal codes
  // maps to a code the caller translates — none of them reach the player as
  // the server's English. See TRIBE_NAME_REFUSAL_CODES for why the set is an
  // allowlist.
  | { ok: false; code: "invalid_charset" }
  | { ok: false; code: "invalid_no_letter" }
  | { ok: false; code: "not_allowed" }
  // The length rule carries its bounds, so the caller interpolates them.
  | { ok: false; code: "length"; min: number; max: number }
  // 409: the name is already taken (names are globally unique).
  | { ok: false; code: "duplicate" }
  // 429: buying names too fast. `retryAfterSeconds` from the Retry-After
  // header (null when absent/unparseable).
  | { ok: false; code: "rate_limited"; retryAfterSeconds: number | null }
  | { ok: false; code: "failed" };

// The endpoint's refusal codes, mapped to the codes the caller translates
// (OPE-389). The server's `code` is the branch key; its `reason` is English
// documentation and is never read for meaning and never rendered.
//
// An allowlist rather than a denylist, because the failure mode is
// asymmetric. Anything unrecognised becomes a generic failure — mildly
// unhelpful. Echoing anything unrecognised puts the next machine branch key
// the API adds straight on the player's screen, which is how
// "insufficient_balance_debt" came to be displayed as an error message.
//
// `no_letter` is renamed on the way in: the caller's `invalid_no_letter` is
// pre-existing public API of this module, so the two vocabularies are mapped
// here rather than one being churned to match the other.
//
// A Map rather than an object literal because the key comes off the wire:
// a plain lookup of "constructor" or "toString" returns something from
// Object.prototype instead of undefined, and that is not a refusal code.
const TRIBE_NAME_REFUSAL_CODES = new Map<
  string,
  "invalid_charset" | "invalid_no_letter" | "not_allowed"
>([
  ["invalid_charset", "invalid_charset"],
  ["no_letter", "invalid_no_letter"],
  ["not_allowed", "not_allowed"],
]);

// The same refusals keyed on the server's exact English, for a server that
// predates OPE-389 and sends no `code`. Production can lag the API, so this
// stays — but only as the fallback. If the API rewords one of these on an
// older deployment the player gets the generic failure, which is the safe
// direction.
const LEGACY_TRIBE_NAME_REFUSAL_REASONS = new Map<
  string,
  "invalid_charset" | "invalid_no_letter" | "not_allowed"
>([
  [
    "Name may only contain letters, numbers, spaces, and ' - . _ ! ?",
    "invalid_charset",
  ],
  ["Name must contain a letter", "invalid_no_letter"],
  ["This name is not allowed", "not_allowed"],
]);
// The length rule interpolates its bounds ("Name must be 3-24 characters"),
// so on a pre-OPE-389 server — where the numbers are only in the prose — it
// is matched by shape rather than listed. Anchored and digit-specific: a
// bare "Name must be " prefix would pass through anything the API ever chose
// to start that way, which is the denylist failure this is meant to avoid.
// The bounds are captured so the caller can translate the message instead of
// rendering the server's English.
const TRIBE_NAME_LENGTH_REASON_RE = /^Name must be (\d+)-(\d+) characters$/;

function legacyTribeNameInvalidResult(
  reason: string,
): PurchaseTribeNameResult | undefined {
  const bounds = proseBounds(reason);
  if (bounds !== undefined) return { ok: false, code: "length", ...bounds };
  const code = LEGACY_TRIBE_NAME_REFUSAL_REASONS.get(reason);
  return code === undefined ? undefined : { ok: false, code };
}

// A single `length` bound. The bounds are what the message says, so an
// unusable one is not usable at all: a positive safe integer or nothing.
function isUsableBound(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

// The `length` bounds as a range, or nothing. Validated as a pair rather than
// one at a time: `{min: 24, max: 3}` is two individually plausible numbers
// and one impossible range, and it would render as "24-3" at the player.
//
// Every source of bounds goes through here, including the ones scraped out of
// the prose. Digits in a sentence are not more trustworthy than numbers in a
// field — "Name must be 24-3 characters" and a 30-digit bound both parse.
function usableBounds(
  min: unknown,
  max: unknown,
): { min: number; max: number } | undefined {
  if (!isUsableBound(min) || !isUsableBound(max) || min > max) return undefined;
  return { min, max };
}

// The bounds the API sends as fields (OPE-389).
function bodyBounds(body: unknown): { min: number; max: number } | undefined {
  const record = body as Record<string, unknown> | null | undefined;
  return usableBounds(record?.min, record?.max);
}

// The bounds a pre-OPE-389 server only puts in the sentence.
function proseBounds(reason: string): { min: number; max: number } | undefined {
  const parsed = TRIBE_NAME_LENGTH_REASON_RE.exec(reason);
  return parsed === null
    ? undefined
    : usableBounds(Number(parsed[1]), Number(parsed[2]));
}

// Why the name was refused, keyed on the server's machine `code` (OPE-389).
// Returns undefined for a code this client does not know, which the caller
// turns into a generic failure — the code is never rendered.
function tribeNameInvalidResult(
  code: string,
  body: unknown,
): PurchaseTribeNameResult | undefined {
  if (code === "length") {
    const fromBody = bodyBounds(body);
    if (fromBody !== undefined) {
      return { ok: false, code: "length", ...fromBody };
    }
    // The bounds ARE the message, so there is nothing to render without
    // them. The prose still carries them on every server that sends this
    // code, so read them out of it rather than showing a blank range — and
    // hold them to the same standard, since a sentence can carry an
    // impossible range as easily as a field can. Only the length pattern is
    // tried here: a `length` code sitting next to some other refusal's prose
    // is a body we do not understand. Nothing usable either way is the
    // caller's generic failure.
    const reason = (body as { reason?: unknown } | null | undefined)?.reason;
    if (typeof reason !== "string") return undefined;
    const fromProse = proseBounds(reason);
    return fromProse === undefined
      ? undefined
      : { ok: false, code: "length", ...fromProse };
  }
  const mapped = TRIBE_NAME_REFUSAL_CODES.get(code);
  return mapped === undefined ? undefined : { ok: false, code: mapped };
}

// POST /users/@me/tribe_names — buy a custom tribe name (200 plutonium). The
// name is screened, charged, and goes live right away as `pending`; review is
// post-hoc and only takes bad names down. Spends hard currency, so callers
// should invalidate the cached /users/@me afterwards.
export async function purchaseTribeName(
  name: string,
): Promise<PurchaseTribeNameResult> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/tribe_names`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ name }),
    });
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      const reason = typeof body?.reason === "string" ? body.reason : "";
      const code = refusalCode(body);
      // Balance refusals first: both are branch keys the shared spend helper
      // emits, not prose to echo at the player.
      const debt = parseDebtRefusal(body, "purchaseTribeName");
      if (debt !== undefined) return debt;
      if (
        code === undefined
          ? reason === "Insufficient balance"
          : code === "insufficient_balance"
      ) {
        return { ok: false, code: "insufficient_balance" };
      }
      // `code` when the server sends one (OPE-389), the English only when it
      // does not — production can lag the API.
      const invalid =
        code === undefined
          ? legacyTribeNameInvalidResult(reason)
          : tribeNameInvalidResult(code, body);
      if (invalid !== undefined) return invalid;
      // Not logging the body: an unrecognised refusal is exactly the case
      // where we don't know what it contains.
      console.warn("purchaseTribeName: unrecognised 400 reason");
      return { ok: false, code: "failed" };
    }
    if (response.status === 409) {
      return { ok: false, code: "duplicate" };
    }
    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After");
      const seconds = retryAfter === null ? NaN : Number(retryAfter);
      return {
        ok: false,
        code: "rate_limited",
        retryAfterSeconds: Number.isFinite(seconds) ? seconds : null,
      };
    }
    if (!response.ok) {
      console.error(
        "purchaseTribeName: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    const parsed = PostTribeNameResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error("purchaseTribeName: Zod validation failed", parsed.error);
      return { ok: false, code: "failed" };
    }
    return { ok: true, data: parsed.data };
  } catch (e) {
    console.error("purchaseTribeName: request failed", e);
    return { ok: false, code: "failed" };
  }
}

export type BoostTribeNameResult =
  | { ok: true; data: PostTribeBoostResponse }
  // 400 "Insufficient balance": the balance moved since the client's
  // pre-check. Nothing charged.
  | { ok: false; code: "insufficient_balance" }
  // 400 insufficient_balance_debt: a refund/chargeback left the wallet
  // negative; `debt` (bigint string) must be settled before anything is
  // spendable. Distinct from the above because topping up is not the remedy.
  | { ok: false; code: "debt"; debt: string }
  // 404: not the caller's name, or it's no longer active (rejected/revoked).
  // Deliberately indistinguishable server-side — refresh the list.
  | { ok: false; code: "not_found" }
  | { ok: false; code: "failed" };

// POST /users/@me/tribe_names/:id/boosts — buy a 30-day boost for an active
// tribe name. Boosts stack without limit and the endpoint has no rate limit,
// so the Idempotency-Key is what stops a double-submit from charging twice:
// callers generate a fresh UUID per user-initiated click. Nothing is charged
// on any error. Spends hard currency — callers refresh /users/@me and the
// name list afterwards (boost state is only served by the list endpoint).
export async function boostTribeName(
  id: string,
  idempotencyKey: string,
): Promise<BoostTribeNameResult> {
  try {
    const response = await fetch(
      `${getApiBase()}/users/@me/tribe_names/${encodeURIComponent(id)}/boosts`,
      {
        method: "POST",
        headers: {
          Authorization: await getAuthHeader(),
          "Idempotency-Key": idempotencyKey,
        },
      },
    );
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      // Debt first, ahead of the catch-all below: collapsing it into
      // insufficient_balance sends a player with a negative wallet to the
      // top-up dialog, which cannot clear it. Safe above the string-reason
      // check — a body without a string reason is never the debt refusal.
      const debt = parseDebtRefusal(body, "boostTribeName");
      if (debt !== undefined) return debt;
      const code = refusalCode(body);
      if (code !== undefined) {
        // OPE-389: the only other refusal this endpoint has is the plain
        // shortfall. Anything else is a code this client has never heard of,
        // and guessing it is a shortfall would send the player to a top-up
        // that cannot help — the bug the debt branch was added to fix.
        if (code === "insufficient_balance") {
          return { ok: false, code: "insufficient_balance" };
        }
        console.warn("boostTribeName: unrecognised 400 code");
        return { ok: false, code: "failed" };
      }
      // Pre-OPE-389 server: any {"reason": "..."} is the player-facing 400
      // (a shortfall); {"resource": "id"} means a malformed id — a client
      // bug, not a player error, so it falls through to the generic failure.
      if (typeof body?.reason === "string") {
        return { ok: false, code: "insufficient_balance" };
      }
      // Body-free on purpose: an unrecognised 400 is exactly the case where we
      // do not know what the body contains, so it must not reach a log line.
      console.warn("boostTribeName: unrecognised 400 response");
      return { ok: false, code: "failed" };
    }
    if (response.status === 404) {
      return { ok: false, code: "not_found" };
    }
    if (!response.ok) {
      console.error(
        "boostTribeName: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    const parsed = PostTribeBoostResponseSchema.safeParse(
      await response.json(),
    );
    if (!parsed.success) {
      console.error("boostTribeName: Zod validation failed", parsed.error);
      return { ok: false, code: "failed" };
    }
    return { ok: true, data: parsed.data };
  } catch (e) {
    console.error("boostTribeName: request failed", e);
    return { ok: false, code: "failed" };
  }
}

// GET /public/tribe/:name — live stats for one custom tribe name. Public
// (no auth), so it works for any name, but 404s for names that are unknown,
// rejected/revoked, or whose owner is banned — that folds into false along
// with every other failure, since callers can't act on the difference.
export async function fetchTribeStats(
  name: string,
): Promise<TribeStatsResponse | false> {
  try {
    const res = await fetch(
      `${getApiBase()}/public/tribe/${encodeURIComponent(name)}`,
      { headers: { Accept: "application/json" } },
    );
    if (res.status !== 200) {
      console.warn(
        "fetchTribeStats: unexpected status",
        res.status,
        res.statusText,
      );
      return false;
    }
    const parsed = TribeStatsResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn("fetchTribeStats: Zod validation failed", parsed.error);
      return false;
    }
    return parsed.data;
  } catch (err) {
    console.warn("fetchTribeStats: request failed", err);
    return false;
  }
}

export type PurchaseWithCurrencyResult =
  // `convertedDays`: days of the previous subscription tier carried over into
  // the new one (absent when nothing was converted).
  | { ok: true; convertedDays?: number }
  // 400 "Insufficient balance": the balance moved since the client's
  // pre-check. Nothing charged.
  | { ok: false; code: "insufficient_balance" }
  // 400 insufficient_balance_debt: a refund/chargeback left the wallet
  // negative; `debt` (bigint string) must be settled before anything is
  // spendable. Nothing charged. Distinct from the above because buying more
  // currency is not the remedy.
  | { ok: false; code: "debt"; debt: string }
  // 409 "Already owned": the player already holds this cosmetic. Also what a
  // retry after a timed-out success returns — treat it as "already bought"
  // and refetch. Nothing charged. No payload: unlike the pack's 409 the body
  // carries no item list, only {error, message}.
  | { ok: false; code: "already_owned" }
  | { ok: false; code: "failed" };

// POST /shop/purchase — buy a single cosmetic for hard or soft currency. The
// only spend path that takes soft currency. Also buys currency packs ("pack")
// and 30-day subscription periods ("subscription"). Any error means no debit
// and no grant. Callers invalidate the cached /users/@me on success.
export async function purchaseWithCurrency(
  cosmeticType:
    | "pattern"
    | "skin"
    | "flag"
    | "crown"
    | "effect"
    | "pack"
    | "subscription",
  cosmeticName: string,
  currencyType: "hard" | "soft",
  colorPaletteName?: string,
): Promise<PurchaseWithCurrencyResult> {
  try {
    const response = await fetch(`${getApiBase()}/shop/purchase`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({
        cosmeticType,
        cosmeticName,
        currencyType,
        colorPaletteName,
      }),
    });
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      const reason = typeof body?.reason === "string" ? body.reason : "";
      const debt = parseDebtRefusal(body, "purchaseWithCurrency");
      if (debt !== undefined) return debt;
      if (reason === "Insufficient balance") {
        return { ok: false, code: "insufficient_balance" };
      }
      // Not logging the body: an unrecognised reason is exactly the case
      // where we don't know what it contains.
      console.warn("purchaseWithCurrency: unrecognised 400 reason");
      return { ok: false, code: "failed" };
    }
    if (response.status === 409) {
      // The body is deliberately not read: it carries no item list, so there
      // is nothing to extract, and not touching it is the cheapest way to
      // keep a server body away from a log line.
      return { ok: false, code: "already_owned" };
    }
    if (!response.ok) {
      console.error(
        "purchaseWithCurrency: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    let convertedDays: number | undefined;
    try {
      const body = (await response.json()) as { convertedDays?: unknown };
      if (typeof body?.convertedDays === "number" && body.convertedDays > 0) {
        convertedDays = Math.floor(body.convertedDays);
      }
    } catch {
      // No body, or not JSON: nothing was converted.
    }
    return convertedDays === undefined
      ? { ok: true }
      : { ok: true, convertedDays };
  } catch (e) {
    console.error("purchaseWithCurrency: request failed", e);
    return { ok: false, code: "failed" };
  }
}

export type PurchaseCosmeticPackResult =
  | { ok: true; data: PurchasePackResponse }
  // 400 "Insufficient balance": the balance moved since the client's
  // pre-check. Nothing charged.
  | { ok: false; code: "insufficient_balance" }
  // 400 insufficient_balance_debt: a refund/chargeback left the wallet
  // negative; `debt` (bigint string) must be settled before anything is
  // spendable. Nothing charged.
  | { ok: false; code: "debt"; debt: string }
  // 400 for a stale listing: pack not found / not for sale / zero price /
  // all items deleted.
  | { ok: false; code: "unavailable" }
  // 409: the player already owns one or more items (`ownedFlareNames` says
  // which). Also what a retry after a timed-out success returns — treat it as
  // "already bought" and refetch /users/@me. Nothing charged.
  | { ok: false; code: "already_owned"; ownedFlareNames: string[] }
  | { ok: false; code: "failed" };

const PACK_UNAVAILABLE_REASONS = [
  "Pack not found",
  "Pack is not for sale",
  "Pack not available for hard currency",
  "Pack has no items",
  // A pattern item predating pack colours; an admin has to pick one.
  "Pack item is missing its color palette",
];

// POST /shop/purchase/pack — buy a cosmetic pack (see CosmeticPackSchema) for
// its hard-currency price, granting every item's flare in one transaction.
// Any error means no debit and no grants.
export async function purchaseCosmeticPack(
  packName: string,
): Promise<PurchaseCosmeticPackResult> {
  try {
    const response = await fetch(`${getApiBase()}/shop/purchase/pack`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ packName }),
    });
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "failed" };
    }
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      const reason = typeof body?.reason === "string" ? body.reason : "";
      // Hoisted above the shortfall match: the two reasons are distinct exact
      // strings, so the order between them makes no difference.
      const debt = parseDebtRefusal(body, "purchaseCosmeticPack");
      if (debt !== undefined) return debt;
      if (reason === "Insufficient balance") {
        return { ok: false, code: "insufficient_balance" };
      }
      if (PACK_UNAVAILABLE_REASONS.includes(reason)) {
        return { ok: false, code: "unavailable" };
      }
      // Body-free on purpose: an unrecognised 400 is exactly the case where we
      // do not know what the body contains, so it must not reach a log line.
      console.warn("purchaseCosmeticPack: unrecognised 400 response");
      return { ok: false, code: "failed" };
    }
    if (response.status === 409) {
      const body = await response.json().catch(() => null);
      const owned: unknown = body?.ownedFlareNames;
      return {
        ok: false,
        code: "already_owned",
        ownedFlareNames: Array.isArray(owned)
          ? owned.filter((f): f is string => typeof f === "string")
          : [],
      };
    }
    if (!response.ok) {
      console.error(
        "purchaseCosmeticPack: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    const parsed = PurchasePackResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error(
        "purchaseCosmeticPack: Zod validation failed",
        parsed.error,
      );
      return { ok: false, code: "failed" };
    }
    return { ok: true, data: parsed.data };
  } catch (e) {
    console.error("purchaseCosmeticPack: request failed", e);
    return { ok: false, code: "failed" };
  }
}

// POST /rewards/:rewardId/claim — claims a single unclaimed reward and
// credits the balance atomically. "not_found" covers unknown, already-claimed
// and other players' rewards (indistinguishable by design); the usual cause is
// a double-click or a second device claiming first, so callers should re-fetch
// /users/@me and re-render rather than surface an error.
export async function claimReward(
  rewardId: string,
): Promise<ClaimRewardResponse | "not_found" | false> {
  try {
    const response = await fetch(
      `${getApiBase()}/rewards/${encodeURIComponent(rewardId)}/claim`,
      {
        method: "POST",
        headers: {
          Authorization: await getAuthHeader(),
        },
      },
    );
    if (response.status === 401) {
      await logOut();
      return false;
    }
    if (response.status === 404) return "not_found";
    if (!response.ok) {
      console.error(
        "claimReward: request failed",
        response.status,
        response.statusText,
      );
      return false;
    }
    const parsed = ClaimRewardResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      console.error("claimReward: Zod validation failed", parsed.error);
      return false;
    }
    return parsed.data;
  } catch (e) {
    console.error("claimReward: request failed", e);
    return false;
  }
}

// POST /rewards/claim-all — claims all pending rewards in one transaction.
// Succeeds (with an empty `claimed`) even when nothing is pending.
export async function claimAllRewards(): Promise<
  ClaimAllRewardsResponse | false
> {
  try {
    const response = await fetch(`${getApiBase()}/rewards/claim-all`, {
      method: "POST",
      headers: {
        Authorization: await getAuthHeader(),
      },
    });
    if (response.status === 401) {
      await logOut();
      return false;
    }
    if (!response.ok) {
      console.error(
        "claimAllRewards: request failed",
        response.status,
        response.statusText,
      );
      return false;
    }
    const parsed = ClaimAllRewardsResponseSchema.safeParse(
      await response.json(),
    );
    if (!parsed.success) {
      console.error("claimAllRewards: Zod validation failed", parsed.error);
      return false;
    }
    return parsed.data;
  } catch (e) {
    console.error("claimAllRewards: request failed", e);
    return false;
  }
}

export async function createCustomCurrencyCheckout(
  hardAmount: number,
): Promise<string | false> {
  try {
    const response = await fetch(
      `${getApiBase()}/stripe/create-custom-currency-checkout`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: await getAuthHeader(),
        },
        body: JSON.stringify({
          hardAmount: hardAmount,
          hostname: window.location.origin,
        }),
      },
    );
    if (!response.ok) {
      console.error(
        "createCustomCurrencyCheckout: request failed",
        response.status,
        response.statusText,
      );
      return false;
    }
    const json = await response.json();
    return json.url;
  } catch (e) {
    console.error("createCustomCurrencyCheckout: request failed", e);
    return false;
  }
}

// What the caller wants to buy. `provider` is chosen explicitly by the client
// (see paymentsProvider() in Payments.ts) — the server never infers the rail.
// Exactly one identifier travels with each kind, and it is always a NAME: the
// endpoint has no priceId, because a Steam-only listing has no Stripe price.
//
// `handoffs` lists the handoffs this client can perform, so the server may
// answer with any of them. Omitted means the pre-inline set ("redirect" /
// "client_overlay") — and a server that predates the field ignores it and
// answers "redirect", which every caller must still handle. That is the
// upgrade path: the inline flow degrades to the redirect flow, never to a
// dead button.
export type PaymentsCheckoutRequest = (
  | {
      kind: "currency_pack";
      packName: string;
      // Money-priced packs (priceCents): as for custom_currency below.
      currency?: "eur" | "usd";
      withdrawalWaiver?: boolean;
    }
  | {
      kind: "custom_currency";
      hardAmount: number;
      currency?: "eur" | "usd";
      // The buyer asked for immediate delivery and waived the withdrawal
      // right (required by French consumer law for digital content).
      withdrawalWaiver?: boolean;
    }
  | { kind: "subscription_tier"; tierName: string }
) & { provider: PaymentsProvider; handoffs?: PaymentsHandoff[] };

export type PaymentsCheckoutResult =
  | { ok: true; data: PaymentsCheckoutResponse }
  // A request this client should never have sent (400 "Bad request",
  // "Invalid hostname", soft_pack_not_purchasable) or a 200 body we could not
  // read. Not actionable by the player; log it and show a generic failure.
  | { ok: false; code: "client_bug" }
  // 400 "Pack not available" / "Tier not available": the catalog this client
  // rendered from is stale. Refetch cosmetics.json before showing the store
  // again.
  | { ok: false; code: "listing_stale" }
  // 400 listing_not_synced: the listing exists but the rail has not ingested
  // it yet. Transient — "try again later".
  | { ok: false; code: "retry_later" }
  // 400 kind_unavailable_on_provider: this rail does not sell this kind.
  // Today that is only a subscription on the Steam rail (Phase 9 not built);
  // custom_currency is sold on both rails since OPE-337. Reaching this from
  // the store means the UI and the server disagree.
  | {
      ok: false;
      code: "kind_unavailable_on_provider";
      provider: PaymentsProvider;
      kind: PaymentsKind;
    }
  // 400 provider_account_required: the account is not linked to that rail.
  // The remedy is to re-authenticate against it.
  | {
      ok: false;
      code: "provider_account_required";
      provider: PaymentsProvider;
    }
  | { ok: false; code: "unauthorized" }
  // 409 subscription_exclusivity: a subscription already exists on the OTHER
  // rail. `message` is the server's player-facing text and names the rail, so
  // show it as-is. `existingProvider` is always non-null here — a subscription
  // GRANTED by Steam ownership does not trigger this.
  | {
      ok: false;
      code: "subscription_exclusivity";
      message: string;
      existingProvider: PaymentsProvider;
      existingTier: string;
    }
  // 409 pending_provider_transaction: an earlier order on this rail is still
  // open. The player must finish or cancel it first.
  | {
      ok: false;
      code: "pending_provider_transaction";
      provider: PaymentsProvider;
    }
  // 409 already_subscribed: the player already holds THIS tier on THIS rail
  // (a double click, or the store offered a tier they have). Nothing was
  // charged.
  | { ok: false; code: "already_subscribed"; existingTier: string }
  // 409 tier_change_unavailable_on_provider: a Steam subscriber tried to
  // change tier and Steam refused a second agreement while one is live, or
  // tier changes are switched off on that rail. `message` is the server's
  // player-facing text and says what to do (cancel in the Steam account,
  // subscribe again after it ends).
  | {
      ok: false;
      code: "tier_change_unavailable_on_provider";
      provider: PaymentsProvider;
      message: string;
    }
  // 429: one checkout per 60s per player. No order was minted.
  | { ok: false; code: "rate_limited"; retryAfterSeconds: number | null }
  // 501 provider_unavailable: the rail is switched off. Deliberately not a
  // 500 — nothing is broken, so don't report it as an error.
  | { ok: false; code: "provider_unavailable"; provider: PaymentsProvider }
  // 502 provider_error: the rail itself failed. Honour `retryable`; a retry
  // mints a FRESH order rather than resuming this one.
  | {
      ok: false;
      code: "provider_error";
      provider: PaymentsProvider;
      providerCode: string | null;
      retryable: boolean;
    }
  | { ok: false; code: "failed" };

// 400 reasons that mean this client sent something it never should have.
const CHECKOUT_CLIENT_BUG_REASONS = [
  "Bad request",
  "Invalid hostname",
  "soft_pack_not_purchasable",
];

// 400 reasons that mean the rendered catalog is stale.
const CHECKOUT_STALE_LISTING_REASONS = [
  "Pack not available",
  "Tier not available",
];

function readProvider(value: unknown): PaymentsProvider | null {
  return value === "steam" || value === "stripe" ? value : null;
}

function readRetryAfterSeconds(response: Response): number | null {
  const header = response.headers.get("Retry-After");
  const seconds = header === null ? NaN : Number(header);
  return Number.isFinite(seconds) ? seconds : null;
}

// POST /payments/checkout — mints an order on the chosen rail and says how to
// hand the player over to it. Replaces both legacy Stripe endpoints for packs,
// custom currency and subscription tiers.
//
// Unlike the legacy checkout helpers it replaced, failures are NOT collapsed
// to `false`:
// callers have to tell "the rail is off" from "you already have a pending
// Steam purchase" from "try again later", and each of those is a different
// thing to say to the player.
export async function createPaymentsCheckout(
  request: PaymentsCheckoutRequest,
): Promise<PaymentsCheckoutResult> {
  try {
    const response = await fetch(`${getApiBase()}/payments/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({
        ...request,
        hostname: window.location.origin,
      }),
    });

    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "unauthorized" };
    }
    if (response.status === 429) {
      return {
        ok: false,
        code: "rate_limited",
        retryAfterSeconds: readRetryAfterSeconds(response),
      };
    }

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const reason = typeof body?.reason === "string" ? body.reason : "";
      const provider = readProvider(body?.provider);

      if (response.status === 400) {
        if (CHECKOUT_CLIENT_BUG_REASONS.includes(reason)) {
          // Body-free, like the other refusal logs. Kept at error (rather
          // than the warn the two unrecognised-400 paths use) because the
          // reason here is one we recognise and it means this client sent
          // something it never should have -- a real bug, not a refusal we
          // simply cannot classify.
          console.error("createPaymentsCheckout: client-bug 400 response");
          return { ok: false, code: "client_bug" };
        }
        if (CHECKOUT_STALE_LISTING_REASONS.includes(reason)) {
          return { ok: false, code: "listing_stale" };
        }
        if (reason === "listing_not_synced") {
          return { ok: false, code: "retry_later" };
        }
        if (reason === "kind_unavailable_on_provider") {
          const kind = PaymentsKindSchema.safeParse(body?.kind);
          if (provider !== null && kind.success) {
            return {
              ok: false,
              code: "kind_unavailable_on_provider",
              provider,
              kind: kind.data,
            };
          }
        }
        if (reason === "provider_account_required" && provider !== null) {
          return { ok: false, code: "provider_account_required", provider };
        }
      }

      if (response.status === 409) {
        if (reason === "subscription_exclusivity") {
          const existingProvider = readProvider(body?.existingProvider);
          // The 409 body always carries a non-null existingProvider; a body
          // without one is malformed, not the "granted subscription" case
          // (which does not 409 at all).
          if (existingProvider !== null) {
            return {
              ok: false,
              code: "subscription_exclusivity",
              message: typeof body?.message === "string" ? body.message : "",
              existingProvider,
              existingTier:
                typeof body?.existingTier === "string" ? body.existingTier : "",
            };
          }
        }
        if (reason === "pending_provider_transaction" && provider !== null) {
          return { ok: false, code: "pending_provider_transaction", provider };
        }
        if (reason === "already_subscribed") {
          return {
            ok: false,
            code: "already_subscribed",
            existingTier:
              typeof body?.existingTier === "string" ? body.existingTier : "",
          };
        }
        if (
          reason === "tier_change_unavailable_on_provider" &&
          provider !== null
        ) {
          return {
            ok: false,
            code: "tier_change_unavailable_on_provider",
            provider,
            message: typeof body?.message === "string" ? body.message : "",
          };
        }
      }

      if (response.status === 501 && provider !== null) {
        return { ok: false, code: "provider_unavailable", provider };
      }

      if (response.status === 502 && provider !== null) {
        return {
          ok: false,
          code: "provider_error",
          provider,
          providerCode: typeof body?.code === "string" ? body.code : null,
          // Absent means "don't retry": a retry mints a new order, so the
          // safe default is not to spend one.
          retryable: body?.retryable === true,
        };
      }

      console.error(
        "createPaymentsCheckout: request failed",
        response.status,
        reason,
      );
      return { ok: false, code: "failed" };
    }

    const parsed = PaymentsCheckoutResponseSchema.safeParse(
      await response.json(),
    );
    if (!parsed.success) {
      console.error(
        "createPaymentsCheckout: Zod validation failed",
        z.prettifyError(parsed.error),
      );
      return { ok: false, code: "failed" };
    }
    return { ok: true, data: parsed.data };
  } catch (e) {
    console.error("createPaymentsCheckout: request failed", e);
    return { ok: false, code: "failed" };
  }
}

export type FinalizeSteamOrderResult =
  // The server answered with one of four resolutions; `resolution` is passed
  // through untouched. Only "settled" means the credit landed, and only
  // "expired" means it definitively will not -- see SteamOrderResolutionSchema.
  | { ok: true; resolution: SteamOrderResolution }
  // 404: the order is unknown or belongs to someone else.
  | { ok: false; code: "not_found" }
  | { ok: false; code: "unauthorized" }
  | { ok: false; code: "failed" };

// POST /payments/steam/finalize — settles a Steam overlay purchase.
//
// `orderId` is the INTERNAL purchases id from the checkout response, not any
// id Steam reports over the microtransaction bridge.
//
// SAFETY: only call this once Steam has reported the dialog was AUTHORIZED. A
// client-channel order skips the server's abandon rule and finalizes
// unconditionally, so finalizing a dialog the player cancelled charges someone
// who walked away. On a cancelled or declined dialog, do nothing and let the
// server-side sweeper resolve the order.
export async function finalizeSteamOrder(
  orderId: string,
): Promise<FinalizeSteamOrderResult> {
  try {
    const response = await fetch(`${getApiBase()}/payments/steam/finalize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ orderId }),
    });
    if (response.status === 401) {
      await logOut();
      return { ok: false, code: "unauthorized" };
    }
    if (response.status === 404) {
      return { ok: false, code: "not_found" };
    }
    if (!response.ok) {
      console.error(
        "finalizeSteamOrder: request failed",
        response.status,
        response.statusText,
      );
      return { ok: false, code: "failed" };
    }
    const parsed = SteamFinalizeResponseSchema.safeParse(await response.json());
    if (!parsed.success) {
      // We cannot tell which of the four resolutions this was, so we must not
      // guess one. Callers treat this the same as an unreachable server.
      console.error(
        "finalizeSteamOrder: Zod validation failed",
        z.prettifyError(parsed.error),
      );
      return { ok: false, code: "failed" };
    }
    return { ok: true, resolution: parsed.data.resolution };
  } catch (e) {
    console.error("finalizeSteamOrder: request failed", e);
    return { ok: false, code: "failed" };
  }
}

export async function cancelSubscription(): Promise<boolean> {
  try {
    const response = await fetch(`${getApiBase()}/subscriptions/@me/cancel`, {
      method: "POST",
      headers: {
        Authorization: await getAuthHeader(),
      },
    });
    if (response.status === 401) {
      await logOut();
      return false;
    }
    if (!response.ok) {
      console.error(
        "cancelSubscription: request failed",
        response.status,
        response.statusText,
      );
      return false;
    }
    return true;
  } catch (e) {
    console.error("cancelSubscription: request failed", e);
    return false;
  }
}

export async function changeSubscriptionTier(
  tierName: string,
): Promise<boolean | "rate_limited"> {
  try {
    const response = await fetch(
      `${getApiBase()}/subscriptions/@me/change-tier`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: await getAuthHeader(),
        },
        body: JSON.stringify({ tierName }),
      },
    );
    if (response.status === 401) {
      await logOut();
      return false;
    }
    // The API allows one tier change per minute per player.
    if (response.status === 429) {
      return "rate_limited";
    }
    if (!response.ok) {
      console.error(
        "changeSubscriptionTier: request failed",
        response.status,
        response.statusText,
      );
      return false;
    }
    return true;
  } catch (e) {
    console.error("changeSubscriptionTier: request failed", e);
    return false;
  }
}

export async function openSubscriptionPortal(): Promise<string | false> {
  try {
    const response = await fetch(`${getApiBase()}/subscriptions/@me/portal`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({
        returnUrl: window.location.origin,
      }),
    });
    if (response.status === 401) {
      await logOut();
      return false;
    }
    if (!response.ok) {
      console.error(
        "openSubscriptionPortal: request failed",
        response.status,
        response.statusText,
      );
      return false;
    }
    const json = await response.json();
    return json.url;
  } catch (e) {
    console.error("openSubscriptionPortal: request failed", e);
    return false;
  }
}

// GET /api/game/:id on the game server (worker) — whether the game is a
// publicly listed lobby. False on any failure: callers use this to hide
// host powers that the server blocks in listed games anyway, so the safe
// default is to change nothing.
export async function fetchLobbyListed(gameID: string): Promise<boolean> {
  try {
    await ensureServerList();
    const res = await fetch(
      `${ClientEnv.gameHttpBase(gameID)}/${ClientEnv.gameWorkerPath(gameID)}/api/game/${gameID}`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return false;
    const json = await res.json();
    return json?.listed === true;
  } catch (e) {
    console.warn("fetchLobbyListed: request failed", e);
    return false;
  }
}

// POST /api/game/:id/listing on the game server (worker) — toggles whether a
// private lobby appears in the public lobby browser. Creator-only and
// server-authoritative (subscription, whitelist/cheat and quota checks).
// On failure, `error` is the server's rejection code when available (e.g.
// "subscription_required", "listing_limit_reached", "listing_full").
export async function setLobbyListed(
  gameID: string,
  listed: boolean,
): Promise<{ ok: true; listed: boolean } | { ok: false; error?: string }> {
  try {
    await ensureServerList();
    const token = await getPlayToken();
    const response = await fetch(
      `${ClientEnv.gameHttpBase(gameID)}/${ClientEnv.gameWorkerPath(gameID)}/api/game/${gameID}/listing`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ listed }),
      },
    );
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      return { ok: false, error: body?.error };
    }
    return {
      ok: true,
      listed: typeof body?.listed === "boolean" ? body.listed : listed,
    };
  } catch (e) {
    console.error("setLobbyListed: request failed", e);
    return { ok: false };
  }
}

// POST /api/create_game on the game server — mints a fresh private lobby with
// the caller as creator. Deliberately has no worker prefix and no id: the edge
// (nginx in prod, the vite dev proxy locally) picks a worker, which mints a
// self-owned id and returns it.
// `config` fixes the new lobby's rules from the start (versus lobbies);
// without it the server uses the default private lobby settings.
// The lobby, and the play token it was created under: the host must join with
// that same token. A guest without a refresh cookie (blocked third-party
// cookies, some iframes) gets a new identity on each JWT refresh, and a
// refresh between create and join left the host in their own lobby as someone
// who is not its creator, unable to start it or change its settings.
export type CreatedLobby = GameInfo & { creatorToken: string };

export async function createLobby(config?: GameConfig): Promise<CreatedLobby> {
  // A new game needs a server that takes new games on this build: ask the
  // API (multi-server v2), falling back to the page's own server. When the
  // list says nothing runs this build any more, creating against the page's
  // own (by then stale) host would at best mint a lobby on a server that is
  // going away, so stop here instead. By the time Create is clicked the
  // lobby socket has almost always raised the "update available" prompt
  // already; a Create that gets there first fails like any other failed
  // request, and the caller's own failure path (re-enabling the button,
  // clearing the share link) runs as usual.
  //
  // "outdated" is by construction a page that names no server of its own
  // (docs/MultiServer.md, OPE-430): there the list is the only thing that
  // knows where a server is, and it says there is none for this build. A
  // page a game server rendered answers "fallback" whatever the list says
  // about its own host, and creating against that host is right — it is
  // running this build, because it served this page, and it is where this
  // tab's lobby list and its session already live. That is how Create
  // behaved before the list existed, and the signal that moves such a tab
  // off a deployment on its way out is the lobby feed's commit compare and
  // drain flag, not this.
  if ((await ensureServerList()) === "outdated") {
    throw new Error(
      "createLobby: this build has no server; a newer version is available",
    );
  }
  // Send JWT token for creator identification - server extracts persistentID from it
  // persistentID should never be exposed to other clients
  const token = await getPlayToken();
  try {
    const response = await fetch(
      `${ClientEnv.serverHttpBase()}/api/create_game`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: config ? JSON.stringify(config) : undefined,
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Server error response:", errorText);
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    console.log("Success:", data);

    return { ...(data as GameInfo), creatorToken: token };
  } catch (error) {
    console.error("Error creating lobby:", error);
    throw error;
  }
}

// POST /wX/api/create_game?previous=<gameID>, targeted at the worker that owns
// the finished game — mints a successor private lobby (same creator, default
// settings) and has the old game broadcast the new id to everyone still
// connected. Returns the successor's info; the caller navigates the host there.
// Idempotent server-side: repeat calls return the same successor.
export async function createNextLobby(
  previousGameID: string,
): Promise<GameInfo> {
  // Nothing is caught here: a NoServerError from gameWorkerPath below
  // propagates to the only caller (GameRightSidebar's successor-lobby
  // button), which already catches, logs and re-enables the button — the
  // right answer for "there is no server to create it on". No "outdated"
  // check either, unlike createLobby: this continues an existing game on
  // the server that game already lives on, rather than starting something
  // new somewhere.
  await ensureServerList();
  const token = await getPlayToken();
  const response = await fetch(
    `${ClientEnv.gameHttpBase(previousGameID)}/${ClientEnv.gameWorkerPath(previousGameID)}/api/create_game?previous=${previousGameID}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    },
  );
  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    console.error("createNextLobby: server error response:", errorText);
    throw new Error(`create next lobby failed: HTTP ${response.status}`);
  }
  return (await response.json()) as GameInfo;
}

// getApiBase/getAudience moved to ApiBase.ts so ServerList.ts (which this
// module imports) can use them without a cycle; re-exported here for every
// existing importer.
export { getApiBase, getAudience };

export async function fetchGameById(
  gameId: string,
): Promise<AnalyticsRecord | false> {
  try {
    const url = `${getApiBase()}/game/${encodeURIComponent(gameId)}`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/json",
      },
    });

    if (res.status !== 200) {
      console.warn(
        "fetchGameById: unexpected status",
        res.status,
        res.statusText,
      );
      return false;
    }

    const json = await res.json();
    // Lenient schema: archives written by older builds predate several
    // schema changes (see ArchivedAnalyticsRecordSchema).
    const parsed = ArchivedAnalyticsRecordSchema.safeParse(json);
    if (!parsed.success) {
      console.warn("fetchGameById: Zod validation failed", parsed.error);
      return false;
    }

    return parsed.data;
  } catch (err) {
    console.warn("fetchGameById: request failed", err);
    return false;
  }
}

// The API answers a page past the end of the ranked leaderboard with a 400
// instead of an empty list, so the end is only detectable from the error body.
// Its wording is part of the contract; the bounds vary with the page cap.
const PAGE_BOUNDS_MESSAGE = /^Page must be between \d+ and \d+$/;

export function isPageBoundsMessage(body: unknown): boolean {
  return (
    typeof body === "object" &&
    body !== null &&
    "message" in body &&
    typeof body.message === "string" &&
    PAGE_BOUNDS_MESSAGE.test(body.message)
  );
}

export async function fetchPlayerLeaderboard(
  page: number,
): Promise<RankedLeaderboardResponse | "reached_limit" | false> {
  try {
    const url = new URL(`${getApiBase()}/leaderboard/ranked`);
    url.searchParams.set("page", String(page));
    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
    });

    if (!res.ok) {
      if (res.status === 400) {
        const body = await res.json().catch(() => null);
        if (isPageBoundsMessage(body)) {
          return "reached_limit";
        }
      }
      console.warn(
        "fetchPlayerLeaderboard: unexpected status",
        res.status,
        res.statusText,
      );
      return false;
    }

    const parsed = RankedLeaderboardResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn(
        "fetchPlayerLeaderboard: Zod validation failed",
        parsed.error.toString(),
      );
      return false;
    }

    return parsed.data;
  } catch (err) {
    console.error("fetchPlayerLeaderboard: request failed", err);
    return false;
  }
}

// The tournaments (TournamentsModal): the list, one in full, entering and
// leaving. Each answers false when the request fails; entering and leaving
// answer the API's reason on a refusal.
export async function fetchTournaments(): Promise<TournamentSummary[] | false> {
  try {
    const res = await fetch(`${getApiBase()}/tournaments`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return false;
    const parsed = z
      .object({ tournaments: TournamentSummarySchema.array() })
      .safeParse(await res.json());
    return parsed.success ? parsed.data.tournaments : false;
  } catch {
    return false;
  }
}

export async function fetchTournament(
  id: string,
): Promise<TournamentDetail | false> {
  try {
    const auth = await getAuthHeader().catch(() => "");
    const res = await fetch(
      `${getApiBase()}/tournaments/${encodeURIComponent(id)}`,
      { headers: auth ? { Authorization: auth } : {} },
    );
    if (!res.ok) return false;
    const parsed = TournamentDetailSchema.safeParse(await res.json());
    if (!parsed.success) console.warn(parsed.error.toString());
    return parsed.success ? parsed.data : false;
  } catch {
    return false;
  }
}

export async function changeTournamentEntry(
  id: string,
  method: "POST" | "DELETE",
  body: Record<string, unknown> = {},
): Promise<TournamentDetail | { error: string }> {
  try {
    const res = await fetch(
      `${getApiBase()}/tournaments/${encodeURIComponent(id)}/entry`,
      {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: await getAuthHeader(),
        },
        body: method === "POST" ? JSON.stringify(body) : undefined,
      },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { error: String(data.message ?? res.status) };
    const parsed = TournamentDetailSchema.safeParse(data);
    return parsed.success ? parsed.data : { error: "invalid" };
  } catch (e) {
    return { error: String(e) };
  }
}

// The signed-in player's tournament match waiting for them, if any.
export async function fetchMyTournamentMatch(): Promise<{
  tournamentId: string;
  name: string;
  match: TournamentMatch;
} | null> {
  try {
    const res = await fetch(`${getApiBase()}/tournaments/me`, {
      headers: { Authorization: await getAuthHeader() },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { match: unknown };
    const parsed = z
      .object({
        tournamentId: z.string(),
        name: z.string(),
        match: TournamentMatchSchema,
      })
      .nullable()
      .safeParse(data.match);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function fetchGlobalLeaderboard(): Promise<
  GlobalLeaderboardResponse | false
> {
  try {
    const res = await fetch(`${getApiBase()}/leaderboard/global`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      console.warn("fetchGlobalLeaderboard: unexpected status", res.status);
      return false;
    }
    const parsed = GlobalLeaderboardResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn(
        "fetchGlobalLeaderboard: Zod validation failed",
        parsed.error.toString(),
      );
      return false;
    }
    return parsed.data;
  } catch (err) {
    console.error("fetchGlobalLeaderboard: request failed", err);
    return false;
  }
}

export async function fetchSoloLeaderboard(): Promise<
  SoloLeaderboardResponse | false
> {
  try {
    const res = await fetch(`${getApiBase()}/leaderboard/solo`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      console.warn("fetchSoloLeaderboard: unexpected status", res.status);
      return false;
    }
    const parsed = SoloLeaderboardResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn(
        "fetchSoloLeaderboard: Zod validation failed",
        parsed.error.toString(),
      );
      return false;
    }
    return parsed.data;
  } catch (err) {
    console.error("fetchSoloLeaderboard: request failed", err);
    return false;
  }
}

// GET /leaderboard/nations — public, countries played and won in Nations.
export async function fetchNationsLeaderboard(): Promise<
  NationsLeaderboardResponse | false
> {
  try {
    const res = await fetch(`${getApiBase()}/leaderboard/nations`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      console.warn("fetchNationsLeaderboard: unexpected status", res.status);
      return false;
    }
    const parsed = NationsLeaderboardResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn(
        "fetchNationsLeaderboard: Zod validation failed",
        parsed.error.toString(),
      );
      return false;
    }
    return parsed.data;
  } catch (err) {
    console.error("fetchNationsLeaderboard: request failed", err);
    return false;
  }
}

// GET /leaderboard/ranked-ffa — public, the ranked season's top 100.
export async function fetchRankedFfaLeaderboard(): Promise<
  RankedFfaLeaderboardResponse | false
> {
  try {
    const res = await fetch(`${getApiBase()}/leaderboard/ranked-ffa`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      console.warn("fetchRankedFfaLeaderboard: unexpected status", res.status);
      return false;
    }
    const parsed = RankedFfaLeaderboardResponseSchema.safeParse(
      await res.json(),
    );
    if (!parsed.success) {
      console.warn(
        "fetchRankedFfaLeaderboard: Zod validation failed",
        parsed.error.toString(),
      );
      return false;
    }
    return parsed.data;
  } catch (err) {
    console.error("fetchRankedFfaLeaderboard: request failed", err);
    return false;
  }
}

// GET /ranked/me — the signed-in player's standing this season.
export async function fetchRankedStatus(): Promise<RankedStatus | false> {
  try {
    const res = await fetch(`${getApiBase()}/ranked/me`, {
      headers: { Authorization: await getAuthHeader() },
    });
    if (!res.ok) return false;
    const parsed = RankedStatusSchema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn("fetchRankedStatus: Zod validation failed", parsed.error);
      return false;
    }
    return parsed.data;
  } catch (err) {
    console.error("fetchRankedStatus: request failed", err);
    return false;
  }
}

// GET /ranked/season — the running ranked season, public.
export async function fetchRankedSeason(): Promise<RankedSeason | false> {
  try {
    const res = await fetch(`${getApiBase()}/ranked/season`);
    if (!res.ok) return false;
    const parsed = RankedSeasonSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : false;
  } catch {
    return false;
  }
}

// GET /challenges — the running daily, weekly and monthly challenges, with
// the caller's progress when signed in.
export async function fetchChallenges(): Promise<ChallengesResponse | false> {
  try {
    const auth = await getAuthHeader();
    const res = await fetch(`${getApiBase()}/challenges`, {
      headers: auth === "" ? {} : { Authorization: auth },
    });
    if (!res.ok) {
      console.warn("fetchChallenges: unexpected status", res.status);
      return false;
    }
    const parsed = ChallengesResponseSchema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn("fetchChallenges: Zod validation failed", parsed.error);
      return false;
    }
    return parsed.data;
  } catch (err) {
    console.error("fetchChallenges: request failed", err);
    return false;
  }
}

// POST /matchmaking/ffa — joins the ranked queue or keeps a place in it; a
// player who stops polling for ~10 s drops out. "login_required": guests and
// banned accounts can't play ranked. "needs_normal_game": the player has not
// finished one normal multiplayer game yet (403 ranked_needs_normal_game).
export async function pollRankedQueue(): Promise<
  RankedQueueState | "login_required" | "needs_normal_game" | false
> {
  try {
    const res = await fetch(`${getApiBase()}/matchmaking/ffa`, {
      method: "POST",
      headers: { Authorization: await getAuthHeader() },
    });
    if (res.status === 401) return "login_required";
    if (res.status === 403) {
      const body: unknown = await res.json().catch(() => null);
      return typeof body === "object" &&
        body !== null &&
        "error" in body &&
        body.error === "ranked_needs_normal_game"
        ? "needs_normal_game"
        : "login_required";
    }
    if (!res.ok) return false;
    const parsed = RankedQueueStateSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : false;
  } catch (err) {
    console.error("pollRankedQueue: request failed", err);
    return false;
  }
}

// GET /ranked/match/:id/vote — the state of a ranked match's map vote, or
// false when it could not be read (the caller simply asks again).
export async function fetchRankedMapVote(
  id: string,
): Promise<RankedMapVote | false> {
  try {
    const res = await fetch(
      `${getApiBase()}/ranked/match/${encodeURIComponent(id)}/vote`,
      { headers: { Authorization: await getAuthHeader() } },
    );
    if (!res.ok) return false;
    const parsed = RankedMapVoteSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : false;
  } catch (err) {
    console.error("fetchRankedMapVote: request failed", err);
    return false;
  }
}

// POST /ranked/match/:id/vote — bans (two players) or votes for (more) one
// map. Returns the vote's new state, or false when refused.
export async function postRankedMapVote(
  id: string,
  map: string,
  action: "ban" | "vote",
): Promise<RankedMapVote | false> {
  try {
    const res = await fetch(
      `${getApiBase()}/ranked/match/${encodeURIComponent(id)}/vote`,
      {
        method: "POST",
        headers: {
          Authorization: await getAuthHeader(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ map, action }),
      },
    );
    if (!res.ok) return false;
    const parsed = RankedMapVoteSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : false;
  } catch (err) {
    console.error("postRankedMapVote: request failed", err);
    return false;
  }
}

// DELETE /matchmaking/ffa — leaves the ranked queue.
export async function leaveRankedQueue(): Promise<void> {
  try {
    await fetch(`${getApiBase()}/matchmaking/ffa`, {
      method: "DELETE",
      headers: { Authorization: await getAuthHeader() },
      keepalive: true,
    });
  } catch (err) {
    console.error("leaveRankedQueue: request failed", err);
  }
}

// Served by our own game server (src/server/NewsAdmin.ts, edited from
// /admin.html), same origin as the page.
export async function getNews(): Promise<NewsItem[]> {
  try {
    const res = await fetch("/api/news", {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 200) {
      console.warn("getNews: unexpected status", res.status);
      return newsItemsFallback as NewsItem[];
    }
    const json = await res.json();
    const parsed = z.array(NewsItemSchema).safeParse(json);
    if (!parsed.success) {
      console.warn("getNews: Zod validation failed", parsed.error);
      return newsItemsFallback as NewsItem[];
    }
    return parsed.data;
  } catch (err) {
    console.warn("getNews: request failed, using fallback", err);
    return newsItemsFallback as NewsItem[];
  }
}

// Fetch an API-served JSON config (news.json-style: served file + bundled fallback).
// Any error, non-200, or invalid payload falls back, parsed through the same schema so
// the fallback is validated too. The timeout guards recurring callers (StreamsFeed polls
// every 60s) from a fetch that never settles.
async function getServedConfig<T>(
  name: string,
  schema: z.ZodType<T>,
  fallback: unknown,
): Promise<T> {
  try {
    const res = await fetch(`${getApiBase()}/${name}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 200) {
      console.warn(`${name}: unexpected status`, res.status);
      return schema.parse(fallback);
    }
    const parsed = schema.safeParse(await res.json());
    if (!parsed.success) {
      console.warn(`${name}: Zod validation failed`, parsed.error);
      return schema.parse(fallback);
    }
    return parsed.data;
  } catch (err) {
    console.warn(`${name}: request failed, using fallback`, err);
    return schema.parse(fallback);
  }
}

// The single verified-live feed behind both homepage streaming features (API-hosted JSON
// + bundled fallback). Every entry has already been confirmed live server-side, so
// callers render what this returns without probing Twitch or YouTube themselves.
//
// Fails closed: any error, non-200, or legacy payload lands on the bundled empty feed.
export async function getStreams(): Promise<StreamsFeed> {
  return getServedConfig("streams.json", StreamsFeedSchema, streamsFallback);
}
