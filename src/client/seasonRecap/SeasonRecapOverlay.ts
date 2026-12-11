import { html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { assetUrl } from "../../core/AssetUrls";
import { NationsCountry } from "../../core/game/NationsMode";
import { highContrastEnabled, reduceMotionEnabled } from "../Accessibility";
import { getUserMe } from "../Api";
import {
  countryFlag,
  loadNationsCountries,
} from "../components/NationsCountries";
import { tierEmblem, tierLabel } from "../components/ranked/RankedTier";
import { currentLanguage, getMapName, translateText } from "../Utils";
import { drawBurst, drawHexGrid, makeBurst } from "./RecapArt";
import {
  bestWinText,
  buildImageContent,
  buildShareText,
  clanText,
  modeLabel,
  rankDetail,
  rivalText,
  seasonLabel,
  type RecapTextDeps,
} from "./RecapContent";
import { hoursOf, makeFormatter } from "./RecapFormat";
import {
  advance,
  beatProgress,
  beatsFor,
  countUp,
  createSequence,
  currentBeat,
  isFinal,
  skip,
  startedBy,
  tick,
  type BeatId,
  type SequenceState,
} from "./RecapSequencer";
import {
  copyImageToClipboard,
  copyTextToClipboard,
  downloadBlob,
  recapImageFileName,
  renderRecapImage,
  type RecapImageFormat,
} from "./RecapShareImage";
import { playRecapSting } from "./RecapSound";
import { markRecapSeen } from "./SeasonRecapApi";
import type { SeasonRecap } from "./SeasonRecapData";

/** One figure of the numbers beat appears this long after the one before. */
export const NUMBERS_STAGGER_MS = 900;
/** The rating of the rank beat starts counting after the badge landed. */
export const RANK_COUNT_DELAY_MS = 1100;
const BURST_MS = 2200;
const FOCUSABLE =
  "button:not([disabled]), input:not([disabled]), [href], [tabindex='0']";

const K = (key: string) => translateText(`season_recap.${key}`);

/**
 * The full-screen "Your season" recap: one idea per beat, played on its own
 * or stepped through with a click, Space, Enter, the arrow keys or the pad's
 * A button; Escape, B or the Skip button jump to the final card.
 */
@customElement("season-recap")
export class SeasonRecapOverlay extends LitElement {
  @property({ attribute: false }) recap!: SeasonRecap;
  /** First viewing: tells the API once the player reached the final card. */
  @property({ type: Boolean }) markSeen = false;

  @state() private seq: SequenceState = createSequence(["final"], true);
  @state() private format: RecapImageFormat = "square";
  @state() private showName = true;
  @state() private status = "";
  @state() private busy = false;
  @state() private playerName: string | null = null;
  @state() private countries: NationsCountry[] | null = null;

  private reduced = false;
  private hc = false;
  private raf = 0;
  private lastTs = 0;
  private seenSent = false;
  private returnFocus: HTMLElement | null = null;
  private gridCanvas: HTMLCanvasElement | null = null;
  private burstCanvas: HTMLCanvasElement | null = null;
  private burst = makeBurst();

  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    const active = document.activeElement;
    this.returnFocus = active instanceof HTMLElement ? active : null;
    this.reduced = reduceMotionEnabled();
    this.hc = highContrastEnabled();
    this.seq = createSequence(beatsFor(this.recap), this.reduced);
    document.addEventListener("keydown", this.onDocKeydown, true);
    window.addEventListener("resize", this.drawGrid);
    void getUserMe()
      .then((me) => {
        if (me !== false) this.playerName = me.player.username ?? null;
      })
      .catch(() => undefined);
    if (this.recap.favouriteCountry) {
      void loadNationsCountries()
        .then((c) => (this.countries = c))
        .catch(() => undefined);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    cancelAnimationFrame(this.raf);
    document.removeEventListener("keydown", this.onDocKeydown, true);
    window.removeEventListener("resize", this.drawGrid);
    this.returnFocus?.focus();
  }

  firstUpdated() {
    this.gridCanvas = this.querySelector<HTMLCanvasElement>("[data-sr-grid]");
    this.burstCanvas = this.querySelector<HTMLCanvasElement>("[data-sr-burst]");
    this.drawGrid();
    this.focusPrimary();
    if (!this.reduced) {
      this.lastTs = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
    this.afterBeatChange();
  }

  updated(changed: Map<string, unknown>) {
    if (changed.has("seq")) {
      const prev = changed.get("seq") as SequenceState | undefined;
      if (prev === undefined || prev.index !== this.seq.index) {
        this.afterBeatChange();
        this.focusPrimary();
      }
    }
  }

  // ---------------------------------------------------------------- timing

  private frame = (ts: number) => {
    const dt = Math.min(100, ts - this.lastTs);
    this.lastTs = ts;
    if (isFinal(this.seq)) {
      this.clearBurst();
      return;
    }
    this.seq = tick(this.seq, dt);
    this.drawBurstFrame();
    this.raf = requestAnimationFrame(this.frame);
  };

  private drawGrid = () => {
    const c = this.gridCanvas;
    if (!c || this.hc) return;
    const w = (c.width = c.clientWidth || window.innerWidth);
    const h = (c.height = c.clientHeight || window.innerHeight);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    drawHexGrid(ctx, w, h, 64, "rgba(52, 211, 153, 0.07)");
  };

  private drawBurstFrame() {
    const c = this.burstCanvas;
    if (!c || this.hc || this.reduced) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const w = (c.width = c.clientWidth || window.innerWidth);
    const h = (c.height = c.clientHeight || window.innerHeight);
    ctx.clearRect(0, 0, w, h);
    if (currentBeat(this.seq) !== "intro") return;
    drawBurst(
      ctx,
      w,
      h,
      this.burst,
      Math.min(1, this.seq.elapsedMs / BURST_MS),
    );
  }

  private clearBurst() {
    const c = this.burstCanvas;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
  }

  private afterBeatChange() {
    const beat = currentBeat(this.seq);
    if (beat === "intro") return;
    playRecapSting(
      beat === "rank" ? "tier" : beat === "final" ? "final" : "reveal",
    );
    if (beat === "final" && !this.seenSent) {
      this.seenSent = true;
      this.clearBurst();
      if (this.markSeen) void markRecapSeen(this.recap.season);
      this.dispatchEvent(
        new CustomEvent("season-recap-seen", {
          detail: { season: this.recap.season },
          bubbles: true,
          composed: true,
        }),
      );
      document.dispatchEvent(
        new CustomEvent("season-recap-seen", {
          detail: { season: this.recap.season },
        }),
      );
    }
  }

  // --------------------------------------------------------------- controls

  private close() {
    this.remove();
  }

  private next() {
    this.seq = advance(this.seq);
  }

  private skipToEnd() {
    this.seq = skip(this.seq);
  }

  private focusPrimary() {
    void this.updateComplete.then(() => {
      const target = this.querySelector<HTMLElement>("[data-sr-primary]");
      (
        target ?? this.querySelector<HTMLElement>("[data-season-recap]")
      )?.focus();
    });
  }

  private onDocKeydown = (e: KeyboardEvent) => {
    if (!this.isConnected) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (isFinal(this.seq)) this.close();
      else this.skipToEnd();
      return;
    }
    if (e.key === "Tab") {
      this.trapFocus(e);
      return;
    }
    const target = e.target instanceof Element ? e.target : null;
    const onControl = Boolean(target?.closest("button, input, a, label"));
    if (
      !onControl &&
      !isFinal(this.seq) &&
      (e.key === " " || e.key === "Enter" || e.key === "ArrowRight")
    ) {
      e.preventDefault();
      this.next();
    }
  };

  private trapFocus(e: KeyboardEvent) {
    const root = this.querySelector<HTMLElement>("[data-season-recap]");
    const focusable = [
      ...(root?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []),
    ];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      e.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === root)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    } else if (!root?.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  private onStageClick(e: MouseEvent) {
    if ((e.target as HTMLElement).closest("button, input, a, label")) return;
    this.next();
  }

  // ----------------------------------------------------------------- sharing

  private deps(): RecapTextDeps {
    const fmt = makeFormatter(currentLanguage());
    return {
      tr: translateText,
      fmt,
      tierLabel,
      mapName: (name) => getMapName(name) ?? name,
      countryName: (n) => this.countries?.[n]?.name ?? null,
    };
  }

  private async shareImage() {
    if (this.busy) return;
    this.busy = true;
    this.status = "";
    try {
      const d = this.deps();
      const name = this.showName ? this.playerName : null;
      const blob = await renderRecapImage(
        buildImageContent(d, this.recap, name),
        this.format,
        assetUrl("images/TerritoriumLogo.svg"),
      );
      downloadBlob(blob, recapImageFileName(this.recap.season));
      const copied = await copyImageToClipboard(blob);
      this.status = copied ? `${K("saved")} ${K("image_copied")}` : K("saved");
    } catch {
      this.status = K("share_failed");
    } finally {
      this.busy = false;
    }
  }

  private async copyText() {
    const ok = await copyTextToClipboard(
      buildShareText(this.deps(), this.recap),
    );
    this.status = ok ? K("text_copied") : K("share_failed");
  }

  // ---------------------------------------------------------------- beats

  private announcement(d: RecapTextDeps): string {
    const r = this.recap;
    const beat = currentBeat(this.seq);
    switch (beat) {
      case "intro":
        return `${translateText("season_recap.intro_title", { season: d.fmt.number(r.season) })}. ${d.fmt.range(r.start, r.end)}`;
      case "numbers":
        return [
          `${K("stat_games")}: ${d.fmt.number(r.games)}`,
          `${K("stat_wins")}: ${d.fmt.number(r.wins)}`,
          `${K("stat_win_rate")}: ${d.fmt.percent(r.winRate)}`,
          `${K("stat_hours")}: ${d.fmt.number(hoursOf(r), 1)}`,
        ].join(". ");
      case "rank":
        return [
          r.ranked?.tier
            ? translateText("season_recap.rank_reached", {
                tier: tierLabel(r.ranked.tier),
              })
            : K("rank_title"),
          rankDetail(d, r) ?? "",
        ].join(". ");
      case "bestWin":
        return `${K("best_win_title")}. ${bestWinText(d, r) ?? ""}`;
      case "favourites":
        return [
          r.favouriteMap
            ? `${K("fav_map")}: ${d.mapName(r.favouriteMap.name)}`
            : "",
          r.favouriteMode
            ? `${K("fav_mode")}: ${modeLabel(d, r.favouriteMode.name)}`
            : "",
        ]
          .filter(Boolean)
          .join(". ");
      case "rival": {
        const t = rivalText(d, r);
        return t ? `${t.title}. ${t.record}` : "";
      }
      case "clan": {
        const t = clanText(d, r);
        return t ? `${t.rank}${t.champion ? `. ${t.champion}` : ""}` : "";
      }
      case "final":
        return K("title");
    }
  }

  private panel(): string {
    return this.hc
      ? "border-2 border-white bg-[#0a1512]"
      : "border border-emerald-400/30 bg-white/5 backdrop-blur-sm";
  }

  private anim(name: string, delayMs = 0): string {
    return this.reduced
      ? ""
      : `animation: ${name} 700ms ${delayMs}ms both ease-out;`;
  }

  private bigNumber(
    label: string,
    value: number,
    format: (n: number) => string,
    index: number,
    decimals = 0,
  ): TemplateResult {
    const delay = index * NUMBERS_STAGGER_MS;
    const shown = startedBy(this.seq.elapsedMs, delay, this.reduced);
    const n = countUp(value, this.seq.elapsedMs, {
      delayMs: delay,
      durationMs: 1500,
      decimals,
      reducedMotion: this.reduced,
    });
    return html`<div
      class="rounded-2xl ${this.panel()} p-5 text-center"
      style=${shown ? this.anim("sr-rise") : "opacity: 0;"}
    >
      <div
        class="text-5xl font-extrabold tabular-nums text-capital sm:text-6xl"
        aria-hidden="true"
      >
        ${format(n)}
      </div>
      <div class="mt-1 text-base font-semibold text-white/80 sm:text-lg">
        ${label}
      </div>
    </div>`;
  }

  private renderBeat(beat: BeatId, d: RecapTextDeps): TemplateResult {
    const r = this.recap;
    const logo = html`<img
      src=${assetUrl("images/TerritoriumLogo.svg")}
      alt=""
      class="mx-auto mb-6 h-10 w-auto sm:h-12"
    />`;
    switch (beat) {
      case "intro":
        return html`<div class="text-center" style=${this.anim("sr-rise")}>
          ${logo}
          <p class="text-sm font-bold uppercase tracking-[0.3em] text-capital">
            ${seasonLabel(d, r)}
          </p>
          <h2 class="mt-3 text-4xl font-extrabold text-white sm:text-6xl">
            ${translateText("season_recap.intro_title", {
              season: d.fmt.number(r.season),
            })}
          </h2>
          <p class="mt-4 text-lg text-emerald-200 sm:text-xl">
            ${d.fmt.range(r.start, r.end)}
          </p>
          <p class="mt-2 text-base text-white/75">${K("intro_sub")}</p>
        </div>`;
      case "numbers":
        return html`<div class="w-full">
          <h2
            class="mb-6 text-center text-2xl font-bold text-white sm:text-3xl"
          >
            ${K("numbers_title")}
          </h2>
          <div class="grid grid-cols-2 gap-4">
            ${this.bigNumber(K("stat_games"), r.games, d.fmt.number, 0)}
            ${this.bigNumber(K("stat_wins"), r.wins, d.fmt.number, 1)}
            ${this.bigNumber(K("stat_win_rate"), r.winRate, d.fmt.percent, 2)}
            ${this.bigNumber(
              K("stat_hours"),
              hoursOf(r),
              (n) => d.fmt.number(n, 1),
              3,
              1,
            )}
          </div>
        </div>`;
      case "rank": {
        const ranked = r.ranked!;
        const rating = countUp(ranked.endElo, this.seq.elapsedMs, {
          from: ranked.startElo,
          delayMs: RANK_COUNT_DELAY_MS,
          durationMs: 1800,
          reducedMotion: this.reduced,
        });
        return html`<div class="text-center">
          <h2 class="mb-4 text-2xl font-bold text-white sm:text-3xl">
            ${K("rank_title")}
          </h2>
          ${ranked.tier
            ? html`<div class="mx-auto w-fit" style=${this.anim("sr-pop", 200)}>
                  ${tierEmblem(ranked.tier, 160)}
                </div>
                <p
                  class="mt-3 text-3xl font-extrabold text-capital sm:text-4xl"
                >
                  ${translateText("season_recap.rank_reached", {
                    tier: tierLabel(ranked.tier),
                  })}
                </p>`
            : html`<p class="mx-auto max-w-md text-lg text-white/85">
                ${translateText("season_recap.rank_placing", {
                  games: d.fmt.number(ranked.games),
                })}
              </p>`}
          <p
            class="mt-4 text-5xl font-extrabold tabular-nums text-white"
            aria-hidden="true"
          >
            ${d.fmt.number(rating)}
          </p>
          ${ranked.gain !== 0
            ? html`<p class="text-lg text-emerald-200">
                ${translateText("season_recap.rank_gain", {
                  gain: d.fmt.signed(ranked.gain),
                })}
              </p>`
            : nothing}
          ${ranked.topPercent !== null
            ? html`<p
                class="mt-3 inline-block rounded-full ${this.panel()} px-4 py-1.5 text-lg font-bold text-capital"
                style=${this.anim("sr-rise", 2600)}
              >
                ${translateText("season_recap.rank_top", {
                  percent: d.fmt.number(ranked.topPercent),
                })}
              </p>`
            : nothing}
          ${ranked.rank !== null
            ? html`<p class="mt-2 text-base text-white/75">
                ${translateText("season_recap.rank_place", {
                  rank: d.fmt.number(ranked.rank),
                  total: d.fmt.number(ranked.of),
                })}
              </p>`
            : nothing}
        </div>`;
      }
      case "bestWin":
        return html`<div class="text-center" style=${this.anim("sr-rise")}>
          <h2 class="text-2xl font-bold text-capital sm:text-3xl">
            ${K("best_win_title")}
          </h2>
          <p
            class="mx-auto mt-5 max-w-xl text-3xl font-extrabold text-white sm:text-4xl"
          >
            ${bestWinText(d, r)}
          </p>
          ${r.bestWin?.mode
            ? html`<p class="mt-4 text-lg text-emerald-200">
                ${modeLabel(d, r.bestWin.mode)}
              </p>`
            : nothing}
        </div>`;
      case "favourites": {
        const rows: { label: string; value: unknown; record: string }[] = [];
        if (r.favouriteMap) {
          rows.push({
            label: K("fav_map"),
            value: d.mapName(r.favouriteMap.name),
            record: translateText("season_recap.fav_record", {
              games: d.fmt.number(r.favouriteMap.games),
              wins: d.fmt.number(r.favouriteMap.wins),
            }),
          });
        }
        if (r.favouriteMode) {
          rows.push({
            label: K("fav_mode"),
            value: modeLabel(d, r.favouriteMode.name),
            record: translateText("season_recap.fav_record", {
              games: d.fmt.number(r.favouriteMode.games),
              wins: d.fmt.number(r.favouriteMode.wins),
            }),
          });
        }
        const country = r.favouriteCountry
          ? this.countries?.[r.favouriteCountry.nation]
          : undefined;
        if (r.favouriteCountry && country) {
          rows.push({
            label: K("fav_country"),
            value: html`<span class="inline-flex items-center gap-2"
              >${countryFlag(country, "h-6")}${country.name}</span
            >`,
            record: translateText("season_recap.fav_record", {
              games: d.fmt.number(r.favouriteCountry.games),
              wins: d.fmt.number(r.favouriteCountry.wins),
            }),
          });
        }
        return html`<div class="w-full">
          <h2
            class="mb-5 text-center text-2xl font-bold text-white sm:text-3xl"
          >
            ${K("fav_title")}
          </h2>
          <ul class="m-0 flex list-none flex-col gap-3 p-0">
            ${rows.map(
              (row, i) =>
                html`<li
                  class="rounded-2xl ${this.panel()} p-4"
                  style=${this.anim("sr-rise", i * 450)}
                >
                  <div
                    class="text-sm font-bold uppercase tracking-wider text-emerald-300"
                  >
                    ${row.label}
                  </div>
                  <div
                    class="mt-1 text-2xl font-extrabold text-white sm:text-3xl"
                  >
                    ${row.value}
                  </div>
                  <div class="text-sm text-white/70">${row.record}</div>
                </li>`,
            )}
          </ul>
        </div>`;
      }
      case "rival": {
        const t = rivalText(d, r)!;
        return html`<div class="text-center" style=${this.anim("sr-rise")}>
          <h2 class="text-2xl font-bold text-white sm:text-3xl">
            ${K("rival_title")}
          </h2>
          <p
            class="mx-auto mt-5 max-w-xl break-words text-3xl font-extrabold text-capital sm:text-5xl"
          >
            ${t.title}
          </p>
          <p class="mt-4 text-xl text-white/85">${t.record}</p>
        </div>`;
      }
      case "clan": {
        const t = clanText(d, r)!;
        return html`<div class="text-center" style=${this.anim("sr-rise")}>
          <h2 class="text-2xl font-bold text-white sm:text-3xl">
            ${K("clan_title")}
          </h2>
          <p
            class="mx-auto mt-5 max-w-xl break-words text-2xl font-extrabold text-emerald-200 sm:text-4xl"
          >
            ${t.rank}
          </p>
          ${t.champion
            ? html`<p class="mt-4 text-xl font-bold text-capital">
                ${t.champion}
              </p>`
            : nothing}
        </div>`;
      }
      case "final":
        return this.renderFinal(d);
    }
  }

  private renderFinal(d: RecapTextDeps): TemplateResult {
    const r = this.recap;
    const content = buildImageContent(
      d,
      r,
      this.showName ? this.playerName : null,
    );
    return html`<div class="w-full" style=${this.anim("sr-rise")}>
      <div class="rounded-3xl ${this.panel()} p-5 sm:p-7">
        <div class="flex items-center justify-between gap-3">
          <img
            src=${assetUrl("images/TerritoriumLogo.svg")}
            alt=""
            class="h-8 w-auto"
          />
          <span class="text-sm font-bold text-capital">
            ${seasonLabel(d, r)}
          </span>
        </div>
        <h2 class="mt-3 text-3xl font-extrabold text-white sm:text-4xl">
          ${content.title}
        </h2>
        ${content.name !== null
          ? html`<p class="truncate text-lg font-semibold text-emerald-200">
              ${content.name}
            </p>`
          : nothing}
        ${content.tier
          ? html`<div class="mt-3 flex items-center gap-3">
              ${tierEmblem(content.tier.key, 56)}
              <div class="min-w-0">
                <div class="text-xl font-extrabold text-white">
                  ${content.tier.label}
                </div>
                <div class="text-sm text-white/75">${content.tier.detail}</div>
              </div>
            </div>`
          : nothing}
        <dl class="m-0 mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          ${content.stats.map(
            (s) =>
              html`<div class="rounded-xl bg-black/25 p-3">
                <dd
                  class="m-0 text-2xl font-extrabold tabular-nums text-capital"
                >
                  ${s.value}
                </dd>
                <dt class="text-xs font-semibold text-white/75">${s.label}</dt>
              </div>`,
          )}
        </dl>
        <ul class="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
          ${content.lines.map(
            (l) =>
              html`<li class="rounded-xl bg-black/25 px-3 py-2">
                <span
                  class="text-xs font-bold uppercase tracking-wider text-emerald-300"
                  >${l.label}</span
                >
                <div class="break-words text-base font-bold text-white">
                  ${l.value}
                </div>
              </li>`,
          )}
        </ul>
      </div>
      <div class="mt-4 flex flex-wrap items-center justify-center gap-3">
        <div
          role="group"
          aria-label=${K("format_label")}
          class="flex overflow-hidden rounded-xl border border-white/25"
        >
          ${(["square", "vertical"] as RecapImageFormat[]).map(
            (f) =>
              html`<button
                type="button"
                aria-pressed=${this.format === f ? "true" : "false"}
                class="px-3 py-2 text-sm font-bold ${this.format === f
                  ? "bg-capital text-capital-ink"
                  : "bg-black/30 text-white hover:bg-white/10"}"
                @click=${() => (this.format = f)}
              >
                ${K(f === "square" ? "format_square" : "format_vertical")}
              </button>`,
          )}
        </div>
        ${this.playerName
          ? html`<label class="flex items-center gap-2 text-sm text-white/90">
              <input
                type="checkbox"
                class="size-5 accent-emerald-400"
                .checked=${this.showName}
                @change=${(e: Event) =>
                  (this.showName = (e.target as HTMLInputElement).checked)}
              />
              ${K("show_name")}
            </label>`
          : nothing}
      </div>
      <div class="mt-3 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          data-sr-primary
          ?disabled=${this.busy}
          class="rounded-xl bg-capital px-5 py-3 text-base font-bold text-capital-ink hover:bg-capital-light disabled:opacity-60"
          @click=${() => void this.shareImage()}
        >
          ${K("share_image")}
        </button>
        <button
          type="button"
          class="rounded-xl border border-white/30 bg-black/30 px-5 py-3 text-base font-bold text-white hover:bg-white/10"
          @click=${() => void this.copyText()}
        >
          ${K("copy_text")}
        </button>
        <button
          type="button"
          class="rounded-xl border border-white/30 bg-black/30 px-5 py-3 text-base font-bold text-white hover:bg-white/10"
          @click=${() => this.close()}
        >
          ${K("close")}
        </button>
      </div>
      <p
        class="mt-2 min-h-6 text-center text-sm text-emerald-200"
        role="status"
      >
        ${this.status}
      </p>
    </div>`;
  }

  render() {
    if (!this.recap) return nothing;
    const d = this.deps();
    const beat = currentBeat(this.seq);
    const total = this.seq.beats.length;
    const final = isFinal(this.seq);
    return html`<style>
        @keyframes sr-rise {
          from {
            opacity: 0;
            transform: translateY(18px);
          }
          to {
            opacity: 1;
            transform: none;
          }
        }
        @keyframes sr-pop {
          from {
            opacity: 0;
            transform: scale(0.4);
          }
          70% {
            opacity: 1;
            transform: scale(1.08);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }
      </style>
      <div
        data-season-recap
        role="dialog"
        aria-modal="true"
        aria-label=${K("dialog_label")}
        tabindex="-1"
        class="fixed inset-0 z-[10060] flex flex-col overflow-y-auto text-white outline-none ${this
          .hc
          ? "bg-[#0a1512]"
          : "bg-[radial-gradient(circle_at_50%_30%,#0f2f25,#06110e_70%)]"}"
      >
        <canvas
          data-sr-grid
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 size-full"
        ></canvas>
        <canvas
          data-sr-burst
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 size-full"
        ></canvas>
        <div class="relative z-10 flex items-center gap-4 px-4 pt-4 sm:px-8">
          <ol
            class="m-0 flex min-w-0 flex-1 list-none gap-1.5 p-0"
            aria-label=${translateText("season_recap.progress", {
              current: this.seq.index + 1,
              total,
            })}
          >
            ${this.seq.beats.map(
              (_, i) =>
                html`<li
                  class="h-1.5 flex-1 overflow-hidden rounded-full bg-white/25"
                  aria-current=${i === this.seq.index ? "step" : "false"}
                >
                  <div
                    class="h-full ${this.hc ? "bg-white" : "bg-capital"}"
                    style=${`width: ${
                      i < this.seq.index
                        ? 100
                        : i === this.seq.index
                          ? this.reduced || final
                            ? 100
                            : Math.round(beatProgress(this.seq) * 100)
                          : 0
                    }%`}
                  ></div>
                </li>`,
            )}
          </ol>
          ${final
            ? nothing
            : html`<button
                type="button"
                class="rounded-lg border border-white/30 bg-black/30 px-3 py-1.5 text-sm font-bold text-white hover:bg-white/10"
                @click=${() => this.skipToEnd()}
              >
                ${K("skip")}
              </button>`}
        </div>
        <div
          class="relative z-10 flex flex-1 items-center justify-center px-4 py-6 sm:px-8"
          @click=${(e: MouseEvent) => this.onStageClick(e)}
        >
          <div class="w-full max-w-2xl">
            ${keyed(beat, this.renderBeat(beat, d))}
          </div>
        </div>
        ${final
          ? nothing
          : html`<div class="relative z-10 flex justify-center px-4 pb-8">
              <button
                type="button"
                data-sr-primary
                class="rounded-xl bg-capital px-8 py-3 text-lg font-bold text-capital-ink hover:bg-capital-light"
                @click=${() => this.next()}
              >
                ${K("next")}
              </button>
            </div>`}
        <div class="sr-only" aria-live="polite" aria-atomic="true">
          ${this.announcement(d)}
        </div>
      </div>`;
  }
}

/** Plays the recap full screen; one at a time. */
export function openSeasonRecap(
  recap: SeasonRecap,
  options: { markSeen?: boolean } = {},
): SeasonRecapOverlay | null {
  if (document.querySelector("season-recap") !== null) return null;
  const el = document.createElement("season-recap") as SeasonRecapOverlay;
  el.recap = recap;
  el.markSeen = options.markSeen ?? false;
  document.body.appendChild(el);
  return el;
}
