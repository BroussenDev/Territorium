import { z } from "zod";
import { getApiBase } from "../ApiBase";
import { userAuth } from "../Auth";
import {
  SeasonListItem,
  SeasonListItemSchema,
  SeasonRecap,
  SeasonRecapSchema,
} from "./SeasonRecapData";

// The account API's end-of-season recap routes. Every call is silent on
// failure: a recap is a treat, never worth an error on the home menu.

async function authedFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response | null> {
  try {
    const auth = await userAuth(false).catch(() => false as const);
    if (!auth) return null;
    return await fetch(`${getApiBase()}${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.headers as Record<string, string> | undefined),
        Authorization: `Bearer ${auth.jwt}`,
      },
    });
  } catch {
    return null;
  }
}

async function readRecap(res: Response | null): Promise<SeasonRecap | null> {
  if (res === null || res.status !== 200) return null;
  try {
    const parsed = SeasonRecapSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The latest ended season's recap, not seen yet; null on 204 or any error. */
export async function fetchLatestRecap(): Promise<SeasonRecap | null> {
  return readRecap(await authedFetch("/season-recap/latest"));
}

/** Any stored recap of the player, for "Watch again". */
export async function fetchRecap(season: number): Promise<SeasonRecap | null> {
  return readRecap(await authedFetch(`/season-recap/${season}`));
}

/** The seasons the player has a recap for, newest first ([] on any error). */
export async function fetchRecapList(): Promise<SeasonListItem[]> {
  const res = await authedFetch("/season-recap");
  if (res === null || res.status !== 200) return [];
  try {
    const body = z
      .object({ seasons: z.array(SeasonListItemSchema) })
      .safeParse(await res.json());
    return body.success ? body.data.seasons : [];
  } catch {
    return [];
  }
}

/** Tells the API the player watched the recap; failures are ignored. */
export async function markRecapSeen(season: number): Promise<void> {
  await authedFetch(`/season-recap/${season}/seen`, { method: "POST" });
}
