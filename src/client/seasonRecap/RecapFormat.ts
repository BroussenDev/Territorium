import type { SeasonRecap } from "./SeasonRecapData";

// Numbers and dates of the recap, in the player's language (Intl).

export interface RecapFormatter {
  number(n: number, maxFractionDigits?: number): string;
  signed(n: number): string;
  percent(n: number): string;
  date(iso: string): string;
  range(start: string | null | undefined, end: string): string;
}

function safeLocale(lang: string): string {
  try {
    return Intl.NumberFormat.supportedLocalesOf([lang]).length > 0
      ? lang
      : "en";
  } catch {
    return "en";
  }
}

export function makeFormatter(lang: string): RecapFormatter {
  const locale = safeLocale(lang);
  const date = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat(locale, {
      timeZone: "Europe/Paris",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(d);
  };
  return {
    number: (n, maxFractionDigits = 0) =>
      new Intl.NumberFormat(locale, {
        maximumFractionDigits: maxFractionDigits,
      }).format(n),
    signed: (n) =>
      new Intl.NumberFormat(locale, { signDisplay: "exceptZero" }).format(n),
    percent: (n) => new Intl.NumberFormat(locale).format(n) + "%",
    date,
    range: (start, end) => {
      // The season's last instant belongs to the next one: show the day before.
      const last = new Date(new Date(end).getTime() - 1).toISOString();
      return start ? `${date(start)} - ${date(last)}` : date(last);
    },
  };
}

/** Hours played, to one decimal. */
export const hoursOf = (recap: Pick<SeasonRecap, "secondsPlayed">): number =>
  Math.round(recap.secondsPlayed / 360) / 10;

/** Minutes a game lasted, at least one. */
export const minutesOf = (seconds: number): number =>
  Math.max(1, Math.round(seconds / 60));
