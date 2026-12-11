import { z } from "zod";
import { RankedTierSchema, RivalSchema } from "../../core/ApiSchemas";

// The wire shape of the end-of-season recap ("Your season"). Every part that
// depends on data the account may not have is optional: the screen only plays
// the beats it has something to say for.

const count = z.number().int().nonnegative();
const tally = z.object({ name: z.string(), games: count, wins: count });

export const SeasonRecapSchema = z.object({
  season: z.number().int().positive(),
  start: z.string().nullable().optional(),
  end: z.string(),
  games: count,
  wins: count,
  winRate: count,
  secondsPlayed: count,
  bestStreak: count.optional(),
  seen: z.boolean().optional(),
  bestWin: z
    .object({
      map: z.string().nullable().optional(),
      mode: z.string().optional(),
      difficulty: z.string().optional(),
      singleplayer: z.boolean().optional(),
      ranked: z.boolean().optional(),
      players: count,
      durationSeconds: count,
    })
    .nullable()
    .optional(),
  favouriteMap: tally.nullable().optional(),
  favouriteMode: tally.nullable().optional(),
  favouriteCountry: z
    .object({ nation: count, games: count, wins: count })
    .nullable()
    .optional(),
  ranked: z
    .object({
      games: count,
      wins: count,
      startElo: count,
      endElo: count,
      peak: count,
      gain: z.number().int(),
      tier: RankedTierSchema.nullable(),
      rank: count.nullable(),
      of: count,
      topPercent: count.nullable(),
    })
    .nullable()
    .optional(),
  rival: RivalSchema.nullable().optional(),
  clan: z
    .object({
      tag: z.string(),
      name: z.string(),
      rank: count.nullable(),
      of: count.nullable(),
      champion: z.boolean(),
    })
    .nullable()
    .optional(),
});
export type SeasonRecap = z.infer<typeof SeasonRecapSchema>;

export const SeasonListItemSchema = z.object({
  season: z.number().int().positive(),
  start: z.string().nullable().optional(),
  end: z.string(),
  games: count,
  wins: count,
  tier: RankedTierSchema.nullable().optional(),
  seen: z.boolean(),
});
export type SeasonListItem = z.infer<typeof SeasonListItemSchema>;
