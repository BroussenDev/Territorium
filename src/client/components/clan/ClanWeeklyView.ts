import { html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { type ClanCrest, crestOf } from "../../../core/ClanCrest";
import { reduceMotionEnabled } from "../../Accessibility";
import {
  ackClanWeekly,
  buyClanSealItem,
  type ClanInfo,
  type ClanWeekly,
  fetchClanWeekly,
} from "../../ClanApi";
import { showToast, translateText } from "../../Utils";
import "../ConfirmDialog";
import "./ClanCrestBadge";
import {
  type ClanRole,
  formatClanDate,
  renderLoadingSpinner,
} from "./ClanShared";
import "./ClanWeeklyBadge";

// Completion notices already shown (or being acknowledged) in this session,
// so two views asking at once cannot toast twice.
const announced = new Set<string>();

/**
 * Shows the "your clan completed the weekly challenge" toast once per member:
 * the API says whether this member still has to see it, and is told once the
 * toast is up. Resolves to the weekly view it fetched (false when unavailable).
 */
export async function announceWeeklyCompletion(
  tag: string,
  known?: ClanWeekly | false,
): Promise<ClanWeekly | false> {
  const weekly = known ?? (await fetchClanWeekly(tag));
  if (weekly === false || !weekly.notify) return weekly;
  const key = `${tag}:${weekly.notify.week}`;
  if (announced.has(key)) return weekly;
  announced.add(key);
  showToast(
    translateText("clan_weekly.toast_completed", {
      seals: weekly.notify.seals,
    }),
    "green",
    6000,
  );
  await ackClanWeekly(tag, weekly.notify.week);
  return weekly;
}

// Shelf items with a description line.
const DESCRIBED = new Set(["frame:gilded", "pack:ancient", "frame:aurora"]);

/** The sealed crest item "color:bronze" as a translation key part. */
const itemKey = (item: string) => item.replace(":", "_");

/** How long is left, in plain words ("2d 4h", "5h 10m", "12m"). */
export function formatTimeLeft(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return translateText("clan_weekly.time_days", { days, hours });
  if (hours > 0) {
    return translateText("clan_weekly.time_hours", {
      hours,
      minutes: minutes % 60,
    });
  }
  return translateText("clan_weekly.time_minutes", { minutes });
}

/**
 * The clan's "Weekly challenge" tab: this week's goal for every clan, the
 * clan's progress, the member's own part and the top contributors, the streak
 * and last weeks' badges, the clan seals and the shelf where the leader and
 * officers spend them on crest parts. Raises `clan-seals-changed` with the
 * clan's fresh seal balance and crest unlocks after a purchase.
 */
@customElement("clan-weekly-view")
export class ClanWeeklyView extends LitElement {
  createRenderRoot() {
    return this;
  }

  @property({ attribute: false }) clan: ClanInfo | null = null;
  @property({ attribute: false }) myRole: ClanRole | null = null;

  @state() private weekly: ClanWeekly | null = null;
  @state() private loadFailed = false;
  @state() private now = Date.now();
  @state() private confirming: string | null = null;
  @state() private buying = false;
  @state() private message: { key: string; ok: boolean } | null = null;

  private timer: ReturnType<typeof setInterval> | null = null;
  private loadedTag = "";

  connectedCallback() {
    super.connectedCallback();
    // The countdown is minutes at best: a slow tick is enough.
    this.timer = setInterval(() => this.tick(), 30_000);
    void this.load();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private tick() {
    this.now = Date.now();
    const weekly = this.weekly;
    // The week turned over: fetch the new one.
    if (weekly && this.now >= Date.parse(weekly.endsAt)) void this.load();
  }

  protected willUpdate(changed: Map<string, unknown>) {
    if (changed.has("clan") && this.clan && this.clan.tag !== this.loadedTag) {
      void this.load();
    }
  }

  private async load() {
    const tag = this.clan?.tag;
    if (!tag || this.myRole === null) return;
    this.loadedTag = tag;
    this.loadFailed = false;
    const weekly = await fetchClanWeekly(tag);
    if (weekly === false) {
      this.loadFailed = true;
      return;
    }
    this.weekly = weekly;
    this.now = Date.now();
    await announceWeeklyCompletion(tag, weekly);
  }

  private get canSpend(): boolean {
    return this.myRole === "leader" || this.myRole === "officer";
  }

  private async buy(item: string) {
    const clan = this.clan;
    if (!clan || this.buying) return;
    this.confirming = null;
    this.buying = true;
    const res = await buyClanSealItem(clan.tag, item);
    this.buying = false;
    if ("error" in res) {
      this.message = { key: res.error, ok: false };
      return;
    }
    this.weekly = res;
    this.message = { key: "clan_weekly.shelf_bought", ok: true };
    this.dispatchEvent(
      new CustomEvent("clan-seals-changed", {
        detail: {
          sealBalance: String(res.seals),
          crestUnlocks: res.shelf.filter((s) => s.owned).map((s) => s.item),
          hardBalance: String(res.treasury),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private scrollToShelf() {
    this.querySelector("[data-weekly-shelf]")?.scrollIntoView({
      behavior: reduceMotionEnabled() ? "auto" : "smooth",
      block: "start",
    });
  }

  private panel(content: TemplateResult | string) {
    return html`<div
      class="bg-white/5 rounded-xl border border-white/10 p-8 text-center"
    >
      <p class="text-white/70 text-sm" data-weekly-state>${content}</p>
    </div>`;
  }

  render() {
    if (!this.clan || this.myRole === null) {
      return this.panel(translateText("clan_weekly.no_clan"));
    }
    if (this.loadFailed) {
      return this.panel(translateText("clan_weekly.unavailable"));
    }
    const weekly = this.weekly;
    if (weekly === null) return renderLoadingSpinner();
    if (weekly.status === "paused") {
      return this.panel(translateText("clan_weekly.paused"));
    }
    return html`<div class="space-y-4" data-weekly-view=${weekly.status}>
      ${weekly.status === "tooFew"
        ? this.panel(
            translateText("clan_weekly.too_few", {
              min: weekly.minMembers,
              count: weekly.memberCount,
            }),
          )
        : this.renderChallenge(weekly)}
      ${this.renderSeals(weekly)} ${this.renderHistory(weekly)}
      ${this.renderShelf(weekly)}
      ${this.confirming ? this.renderConfirm(weekly) : nothing}
    </div>`;
  }

  private renderChallenge(weekly: ClanWeekly): TemplateResult {
    const id = weekly.challenge.id;
    const done = weekly.status === "completed";
    const pct = Math.min(
      100,
      Math.floor((weekly.progress / Math.max(1, weekly.target)) * 100),
    );
    const left = Date.parse(weekly.endsAt) - this.now;
    const animated = !reduceMotionEnabled();
    return html`<section
      class="rounded-xl border p-5 space-y-4 ${done
        ? "bg-emerald-500/10 border-emerald-400/40"
        : "bg-white/5 border-white/10"}"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 class="text-white font-bold text-lg" data-weekly-title>
            ${translateText(`clan_weekly.challenge_${id}_title`)}
          </h3>
          <p class="text-white/70 text-sm">
            ${translateText(`clan_weekly.challenge_${id}_desc`, {
              target: weekly.target,
            })}
          </p>
        </div>
        <span class="text-white/60 text-xs shrink-0" data-weekly-time>
          ${left > 0
            ? translateText("clan_weekly.ends_in", {
                time: formatTimeLeft(left),
              })
            : translateText("clan_weekly.ended")}
        </span>
      </div>
      <div>
        <div
          class="h-4 rounded-full bg-black/40 border border-white/20 overflow-hidden"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax=${weekly.target}
          aria-valuenow=${Math.min(weekly.progress, weekly.target)}
          aria-label=${translateText("clan_weekly.progress_label", {
            progress: weekly.progress,
            target: weekly.target,
          })}
        >
          <div
            class="h-full ${done ? "bg-emerald-400" : "bg-amber-300"} ${animated
              ? "transition-[width] duration-700"
              : ""}"
            style="width:${pct}%"
          ></div>
        </div>
        <p class="text-white text-sm font-bold mt-1" data-weekly-progress>
          ${translateText("clan_weekly.progress_label", {
            progress: weekly.progress,
            target: weekly.target,
          })}
        </p>
      </div>
      ${done
        ? html`<p class="text-emerald-300 text-sm font-bold">
            ${translateText("clan_weekly.completed_title")}
            <span class="font-normal text-white/70">
              ${translateText("clan_weekly.completed_text", {
                seals: weekly.award?.seals ?? weekly.reward.seals,
              })}
            </span>
          </p>`
        : html`<p class="text-white/60 text-xs">
            ${translateText("clan_weekly.reward", {
              seals: weekly.reward.seals,
            })}
          </p>`}
      <p class="text-white/80 text-sm" data-weekly-mine>
        ${translateText("clan_weekly.my_contribution", {
          amount: weekly.myContribution,
          limit: weekly.myLimit,
        })}
      </p>
      <div>
        <h4 class="text-white/50 text-xs font-bold mb-2">
          ${translateText("clan_weekly.top_contributors")}
        </h4>
        ${weekly.topContributors.length === 0
          ? html`<p class="text-white/40 text-sm">
              ${translateText("clan_weekly.no_contributors")}
            </p>`
          : html`<ol class="space-y-1">
              ${weekly.topContributors.map(
                (c, i) =>
                  html`<li
                    class="flex items-center justify-between text-sm ${c.isMe
                      ? "text-amber-300 font-bold"
                      : "text-white/80"}"
                  >
                    <span class="truncate">
                      ${i + 1}. ${c.username ?? "?"}
                      ${c.isMe
                        ? html`(${translateText("clan_weekly.you")})`
                        : nothing}
                    </span>
                    <span>${c.amount}</span>
                  </li>`,
              )}
            </ol>`}
      </div>
    </section>`;
  }

  private renderSeals(weekly: ClanWeekly): TemplateResult {
    return html`<section
      class="bg-white/5 rounded-xl border border-white/10 p-4 flex flex-wrap items-center gap-4 justify-between"
    >
      <div class="space-y-1">
        <p class="text-white font-bold" data-weekly-seals>
          ${translateText("clan_weekly.seals_balance", { seals: weekly.seals })}
        </p>
        <p class="text-white/50 text-xs">
          ${translateText("clan_weekly.seals_hint")}
        </p>
      </div>
      <div class="flex items-center gap-3">
        ${weekly.streak > 0
          ? html`<span
              class="flex items-center gap-2 text-white/80 text-sm"
              data-weekly-streak
            >
              <clan-weekly-badge
                .streak=${weekly.streak}
                .size=${28}
              ></clan-weekly-badge>
              ${translateText("clan_weekly.streak", { count: weekly.streak })}
            </span>`
          : nothing}
        <button
          type="button"
          @click=${() => this.scrollToShelf()}
          class="px-3 py-2 rounded-lg text-sm font-bold bg-white/10 hover:bg-white/20 text-white transition-colors"
        >
          ${translateText("clan_weekly.go_shelf")}
        </button>
      </div>
    </section>`;
  }

  private renderHistory(weekly: ClanWeekly): TemplateResult {
    return html`<section
      class="bg-white/5 rounded-xl border border-white/10 p-4"
    >
      <h4 class="text-white/50 text-xs font-bold mb-2">
        ${translateText("clan_weekly.history_title")}
      </h4>
      ${weekly.history.length === 0
        ? html`<p class="text-white/40 text-sm">
            ${translateText("clan_weekly.history_none")}
          </p>`
        : html`<ul class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            ${weekly.history.map(
              (h) =>
                html`<li
                  class="rounded-lg border p-2 text-center text-xs ${h.completed
                    ? "border-amber-300/50 bg-amber-300/10 text-white"
                    : "border-white/10 bg-black/20 text-white/50"}"
                >
                  ${h.completed
                    ? html`<clan-weekly-badge
                        .streak=${h.streak}
                        .size=${26}
                      ></clan-weekly-badge>`
                    : html`<span aria-hidden="true">-</span>`}
                  <div>${formatClanDate(h.week.slice(1))}</div>
                  <div>${h.progress} / ${h.target}</div>
                </li>`,
            )}
          </ul>`}
    </section>`;
  }

  private itemPreview(item: string): ClanCrest {
    const base = crestOf(this.clan?.crest, this.clan?.tag ?? "");
    const [kind, name] = item.split(":");
    if (kind === "color") {
      return {
        ...base,
        field: name as ClanCrest["field"],
        charge: base.charge === name ? "white" : base.charge,
      };
    }
    if (kind === "frame") {
      return { ...base, frame: name as ClanCrest["frame"] };
    }
    if (kind === "pack") return { ...base, symbol: "column" };
    return { ...base, symbol: name as ClanCrest["symbol"] };
  }

  private renderShelf(weekly: ClanWeekly): TemplateResult {
    return html`<section
      data-weekly-shelf
      class="bg-white/5 rounded-xl border border-white/10 p-4 space-y-3"
    >
      <div>
        <h3 class="text-white font-bold">
          ${translateText("clan_weekly.shelf_title")}
        </h3>
        <p class="text-white/60 text-sm">
          ${translateText("clan_weekly.shelf_intro")}
        </p>
      </div>
      ${this.message
        ? html`<p
            class="text-sm ${this.message.ok
              ? "text-emerald-300"
              : "text-red-300"}"
            role="status"
          >
            ${translateText(this.message.key)}
          </p>`
        : nothing}
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        ${weekly.shelf.map((s) => {
          const hard = s.currency === "hard";
          const missing = Math.max(
            0,
            s.price - (hard ? weekly.treasury : weekly.seals),
          );
          return html`<div
            data-shelf-item=${s.item}
            class="rounded-lg border p-3 text-center space-y-2 ${s.owned
              ? "border-emerald-400/40 bg-emerald-500/10"
              : "border-white/10 bg-black/20"}"
          >
            <clan-crest
              .parts=${this.itemPreview(s.item)}
              .tag=${this.clan?.tag ?? ""}
              .size=${48}
            ></clan-crest>
            <p class="text-white text-sm font-bold">
              ${translateText(`clan_weekly.item_${itemKey(s.item)}`)}
            </p>
            ${DESCRIBED.has(s.item)
              ? html`<p class="text-white/50 text-xs">
                  ${translateText(`clan_weekly.item_desc_${itemKey(s.item)}`)}
                </p>`
              : nothing}
            ${s.owned
              ? html`<p class="text-emerald-300 text-xs font-bold">
                  ${translateText("clan_weekly.shelf_owned")}
                </p>`
              : this.canSpend
                ? html`<button
                      type="button"
                      ?disabled=${missing > 0 || this.buying}
                      @click=${() => {
                        this.message = null;
                        this.confirming = s.item;
                      }}
                      class="px-3 py-1.5 rounded-lg text-sm font-bold bg-brand/80 hover:bg-brand text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      ${translateText(
                        hard
                          ? "clan_weekly.shelf_buy_hard"
                          : "clan_weekly.shelf_buy",
                        { price: s.price },
                      )}
                    </button>
                    ${missing > 0
                      ? html`<p class="text-white/50 text-xs">
                          ${translateText(
                            hard
                              ? "clan_modal.shop_missing"
                              : "clan_weekly.shelf_missing",
                            { missing },
                          )}
                        </p>`
                      : nothing}`
                : html`<p class="text-white/50 text-xs">
                    ${translateText("clan_weekly.shelf_officers")}
                  </p>`}
          </div>`;
        })}
      </div>
    </section>`;
  }

  private renderConfirm(weekly: ClanWeekly): TemplateResult {
    const item = this.confirming!;
    const entry = weekly.shelf.find((s) => s.item === item);
    const price = entry?.price ?? 0;
    return html`<confirm-dialog
      variant="warning"
      .heading=${translateText(`clan_weekly.item_${itemKey(item)}`)}
      .message=${translateText(
        entry?.currency === "hard"
          ? "clan_weekly.shelf_confirm_hard"
          : "clan_weekly.shelf_confirm",
        { price },
      )}
      @confirm=${() => this.confirming && this.buy(this.confirming)}
      @cancel=${() => (this.confirming = null)}
    ></confirm-dialog>`;
  }
}
