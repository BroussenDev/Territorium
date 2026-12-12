import { getApiBase } from "./ApiBase";
import { getAuthHeader } from "./Auth";

// "Announce my private games on Discord": the API keeps the choice, and the
// host's private lobby is reported to it (then its end), which posts the
// lobby with a join link in the community Discord for players who opted in.
// The lobby is also what the bot's /inviter command invites into.

// GET /users/@me/discord-share. null when signed out or on any error.
export async function getDiscordShare(): Promise<boolean | null> {
  try {
    const auth = await getAuthHeader();
    if (!auth) return null;
    const response = await fetch(`${getApiBase()}/users/@me/discord-share`, {
      headers: { Authorization: auth },
    });
    if (!response.ok) return null;
    const body = await response.json();
    return body?.enabled === true;
  } catch (e) {
    console.error("getDiscordShare: request failed", e);
    return null;
  }
}

// PUT /users/@me/discord-share. True when saved.
export async function setDiscordShare(enabled: boolean): Promise<boolean> {
  try {
    const response = await fetch(`${getApiBase()}/users/@me/discord-share`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: await getAuthHeader(),
      },
      body: JSON.stringify({ enabled }),
    });
    return response.ok;
  } catch (e) {
    console.error("setDiscordShare: request failed", e);
    return false;
  }
}

export type UnlinkDiscordResult =
  | "ok"
  // Discord is the only way into the account: unlinking would lock it out.
  | "only_login"
  | "not_linked"
  | "banned"
  | "rate_limited"
  | "logged_out"
  | "failed";

// DELETE /users/@me/discord. The API refuses when Discord is the account's
// only sign-in, so the player can never lock themselves out.
export async function unlinkDiscord(): Promise<UnlinkDiscordResult> {
  try {
    const auth = await getAuthHeader();
    if (!auth) return "logged_out";
    const response = await fetch(`${getApiBase()}/users/@me/discord`, {
      method: "DELETE",
      headers: { Authorization: auth },
    });
    if (response.ok) return "ok";
    if (response.status === 401) return "logged_out";
    if (response.status === 429) return "rate_limited";
    const body = await response.json().catch(() => null);
    const reason = typeof body?.reason === "string" ? body.reason : "";
    if (reason === "discord_only_login") return "only_login";
    if (reason === "discord_not_linked") return "not_linked";
    if (reason === "account_banned") return "banned";
    return "failed";
  } catch (e) {
    console.error("unlinkDiscord: request failed", e);
    return "failed";
  }
}

export interface PrivateGameInfo {
  map: string;
  mode: string;
}

// Settings change in bursts (sliders, map picker): one report once they
// settle.
const REPORT_DELAY_MS = 3000;
const pending = new Map<string, ReturnType<typeof setTimeout>>();
const reported = new Set<string>();

// The host's private lobby or its settings changed.
export function privateGameChanged(gameID: string, info: PrivateGameInfo) {
  const timer = pending.get(gameID);
  if (timer !== undefined) clearTimeout(timer);
  pending.set(
    gameID,
    setTimeout(() => {
      pending.delete(gameID);
      void reportPrivateGame(gameID, info);
    }, REPORT_DELAY_MS),
  );
}

async function reportPrivateGame(gameID: string, info: PrivateGameInfo) {
  try {
    const auth = await getAuthHeader();
    if (!auth) return;
    reported.add(gameID);
    await fetch(`${getApiBase()}/users/@me/private-game`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: auth },
      body: JSON.stringify({ gameID, map: info.map, mode: info.mode }),
    });
  } catch (e) {
    console.error("reportPrivateGame: request failed", e);
  }
}

// The lobby started or its host left: its announcement goes.
export function privateGameEnded(gameID: string) {
  const timer = pending.get(gameID);
  if (timer !== undefined) clearTimeout(timer);
  pending.delete(gameID);
  if (!reported.delete(gameID)) return;
  void (async () => {
    try {
      await fetch(
        `${getApiBase()}/users/@me/private-game/${encodeURIComponent(gameID)}`,
        { method: "DELETE", headers: { Authorization: await getAuthHeader() } },
      );
    } catch (e) {
      console.error("privateGameEnded: request failed", e);
    }
  })();
}
