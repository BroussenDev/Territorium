import type { RankedTier } from "../../core/ApiSchemas";
import { hoursOf, minutesOf, type RecapFormatter } from "./RecapFormat";
import type { RecapImageContent } from "./RecapShareImage";
import type { SeasonRecap } from "./SeasonRecapData";

// The words of the recap, built once from the data and shared by the screen,
// the share picture and the copied text. Everything the player reads goes
// through `tr` (translateText) and the formatter (Intl).

export interface RecapTextDeps {
  tr: (key: string, params?: Record<string, string | number>) => string;
  fmt: RecapFormatter;
  tierLabel: (tier: RankedTier) => string;
  /** A map's name in the player's language. */
  mapName: (name: string) => string;
  /** A Nations country's name, or null while the list is not loaded. */
  countryName: (nation: number) => string | null;
}

const K = (key: string) => `season_recap.${key}`;

const MODE_KEYS: Record<string, string> = {
  "Free For All": "game_mode.ffa",
  Team: "game_mode.teams",
  "Humans Vs Nations": "game_mode.hvn",
};

export function modeLabel(d: RecapTextDeps, mode: string): string {
  const key = MODE_KEYS[mode];
  return key ? d.tr(key) : mode;
}

export function bestWinText(
  d: RecapTextDeps,
  recap: SeasonRecap,
): string | null {
  const w = recap.bestWin;
  if (!w) return null;
  const map = w.map ? d.mapName(w.map) : w.mode ? modeLabel(d, w.mode) : "";
  const parts: string[] = [];
  if (w.singleplayer) {
    parts.push(d.tr(K("best_win_solo"), { map }));
  } else {
    parts.push(
      d.tr(K("best_win_players"), {
        players: d.fmt.number(w.players),
        map,
      }),
    );
  }
  if (w.durationSeconds > 0) {
    parts.push(
      d.tr(K("best_win_length"), {
        minutes: d.fmt.number(minutesOf(w.durationSeconds)),
      }),
    );
  }
  return parts.join(" ");
}

export function rivalText(d: RecapTextDeps, recap: SeasonRecap) {
  const r = recap.rival;
  if (!r) return null;
  return {
    title: d.tr(K("rival_line"), { name: r.name }),
    record: d.tr(K("rival_record"), {
      games: d.fmt.number(r.gamesTogether),
      wins: d.fmt.number(r.yourWins),
    }),
  };
}

export function clanText(d: RecapTextDeps, recap: SeasonRecap) {
  const c = recap.clan;
  if (!c) return null;
  const label = `[${c.tag}] ${c.name}`;
  return {
    label,
    rank:
      c.rank !== null && c.of !== null
        ? d.tr(K("clan_rank"), {
            clan: label,
            rank: d.fmt.number(c.rank),
            total: d.fmt.number(c.of),
          })
        : label,
    champion: c.champion ? d.tr(K("clan_champion")) : null,
  };
}

/** The line under the tier: rating and where it ranks. */
export function rankDetail(
  d: RecapTextDeps,
  recap: SeasonRecap,
): string | null {
  const r = recap.ranked;
  if (!r) return null;
  const parts = [d.fmt.number(r.endElo)];
  if (r.gain !== 0) parts.push(d.fmt.signed(r.gain));
  if (r.topPercent !== null) {
    parts.push(d.tr(K("rank_top"), { percent: d.fmt.number(r.topPercent) }));
  }
  return parts.join(" · ");
}

export function seasonLabel(d: RecapTextDeps, recap: SeasonRecap): string {
  return d.tr(K("season_label"), { season: d.fmt.number(recap.season) });
}

/** The picture's words. `name` null hides the player's name. */
export function buildImageContent(
  d: RecapTextDeps,
  recap: SeasonRecap,
  name: string | null,
): RecapImageContent {
  const r = recap.ranked;
  const lines: { label: string; value: string }[] = [];
  const win = bestWinText(d, recap);
  if (win) lines.push({ label: d.tr(K("best_win_title")), value: win });
  if (recap.favouriteMap) {
    lines.push({
      label: d.tr(K("fav_map")),
      value: d.mapName(recap.favouriteMap.name),
    });
  }
  if (recap.favouriteCountry) {
    const country = d.countryName(recap.favouriteCountry.nation);
    if (country) lines.push({ label: d.tr(K("fav_country")), value: country });
  }
  const rival = rivalText(d, recap);
  if (rival) lines.push({ label: d.tr(K("rival_title")), value: rival.title });
  const clan = clanText(d, recap);
  if (clan) lines.push({ label: d.tr(K("clan_title")), value: clan.rank });
  return {
    title: d.tr(K("title")),
    season: `${seasonLabel(d, recap)} · ${d.fmt.range(recap.start, recap.end)}`,
    name,
    tier:
      r && r.tier
        ? {
            key: r.tier,
            label: d.tierLabel(r.tier),
            detail: rankDetail(d, recap),
          }
        : null,
    stats: [
      { label: d.tr(K("stat_games")), value: d.fmt.number(recap.games) },
      { label: d.tr(K("stat_wins")), value: d.fmt.number(recap.wins) },
      { label: d.tr(K("stat_win_rate")), value: d.fmt.percent(recap.winRate) },
      { label: d.tr(K("stat_hours")), value: d.fmt.number(hoursOf(recap), 1) },
    ],
    lines,
    footer: "territorium.gg",
  };
}

/** The text copied for chat apps and Discord. */
export function buildShareText(d: RecapTextDeps, recap: SeasonRecap): string {
  const r = recap.ranked;
  const base = d.tr(K("share_text"), {
    season: d.fmt.number(recap.season),
    games: d.fmt.number(recap.games),
    wins: d.fmt.number(recap.wins),
    rate: d.fmt.number(recap.winRate),
    hours: d.fmt.number(hoursOf(recap), 1),
  });
  if (r && r.tier)
    return `${base} ${d.tierLabel(r.tier)} ${d.fmt.number(r.endElo)}`;
  return base;
}
