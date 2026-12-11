import { html, LitElement, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { tierLabel } from "../components/ranked/RankedTier";
import { currentLanguage, translateText } from "../Utils";
import { makeFormatter } from "./RecapFormat";
import { fetchRecap, fetchRecapList } from "./SeasonRecapApi";
import type { SeasonListItem } from "./SeasonRecapData";

/**
 * "My seasons": the seasons the player has a recap for, each with a "Watch
 * again" button. Hidden until there is at least one; silent on any error.
 */
@customElement("season-recap-list")
export class SeasonRecapList extends LitElement {
  @state() private seasons: SeasonListItem[] = [];
  @state() private opening = 0;

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    void fetchRecapList().then((list) => (this.seasons = list));
  }

  private async watch(season: number) {
    if (this.opening !== 0) return;
    this.opening = season;
    try {
      const recap = await fetchRecap(season);
      if (recap === null) return;
      const { openSeasonRecap } = await import("./SeasonRecapOverlay");
      openSeasonRecap(recap, { markSeen: !recap.seen });
    } finally {
      this.opening = 0;
    }
  }

  render() {
    if (this.seasons.length === 0) return nothing;
    const fmt = makeFormatter(currentLanguage());
    return html`<section
      class="flex flex-col gap-2"
      aria-labelledby="sr-list-title"
    >
      <h3 id="sr-list-title" class="m-0 text-lg font-bold text-white">
        ${translateText("season_recap.my_seasons")}
      </h3>
      <ul class="m-0 flex list-none flex-col gap-2 p-0">
        ${this.seasons.map(
          (s) =>
            html`<li
              class="flex items-center gap-3 rounded-xl bg-black/20 px-3 py-2"
            >
              <span class="min-w-0 flex-1 text-white">
                ${translateText("season_recap.list_summary", {
                  season: fmt.number(s.season),
                  games: fmt.number(s.games),
                  wins: fmt.number(s.wins),
                })}
                ${s.tier
                  ? html`<span class="ml-1 text-sm text-capital"
                      >${tierLabel(s.tier)}</span
                    >`
                  : nothing}
              </span>
              <button
                type="button"
                class="rounded-lg bg-capital px-3 py-1.5 text-sm font-bold text-capital-ink hover:bg-capital-light disabled:opacity-60"
                ?disabled=${this.opening !== 0}
                @click=${() => void this.watch(s.season)}
              >
                ${translateText("season_recap.watch_again")}
              </button>
            </li>`,
        )}
      </ul>
    </section>`;
  }
}
