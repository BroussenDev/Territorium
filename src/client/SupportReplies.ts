import { html, LitElement, svg } from "lit";
import { customElement, property } from "lit/decorators.js";
import { getApiBase } from "./ApiBase";
import { userAuth } from "./Auth";
import { SUPPORT_REQUESTS_URL } from "./BugReport";
import { openExternalLink } from "./Links";
import { translateText } from "./Utils";

/** The team's reply to one of the player's support requests. */
export interface SupportReply {
  ref: string;
  subject: string;
  text: string;
  at?: string | number;
}

/** How often the menu looks for new replies while the tab is visible. */
export const SUPPORT_REPLIES_INTERVAL_MS = 5 * 60 * 1000;
/** Characters of a reply shown on the card. */
export const SUPPORT_REPLY_PREVIEW_CHARS = 160;

/** Shortens a reply to its beginning, on a word boundary when possible. */
export function replyPreview(
  text: string,
  max = SUPPORT_REPLY_PREVIEW_CHARS,
): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  if (chars.length <= max) return flat;
  const cut = chars.slice(0, max).join("");
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut) + "…";
}

const isInGame = (): boolean => document.body.classList.contains("in-game");

/** Refs already shown (or marked read) in this page, so a card shows once. */
const handled = new Set<string>();

/** Unseen staff replies, or [] when signed out, offline or unavailable. */
export async function fetchSupportReplies(): Promise<SupportReply[]> {
  try {
    const auth = await userAuth(false).catch(() => false as const);
    if (!auth) return [];
    const res = await fetch(`${getApiBase()}/support/replies`, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${auth.jwt}`,
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { replies?: unknown };
    if (!Array.isArray(data.replies)) return [];
    return data.replies.filter(
      (r): r is SupportReply =>
        typeof r === "object" &&
        r !== null &&
        typeof (r as SupportReply).ref === "string" &&
        typeof (r as SupportReply).text === "string",
    );
  } catch {
    return [];
  }
}

async function markSeen(refs: string[]): Promise<void> {
  try {
    const auth = await userAuth(false).catch(() => false as const);
    if (!auth) return;
    await fetch(`${getApiBase()}/support/replies/seen`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${auth.jwt}`,
      },
      body: JSON.stringify({ refs }),
    });
  } catch {
    // Silent: the replies simply show again at the next check.
  }
}

/**
 * Looks for unseen replies and shows the card. Does nothing in a game, while
 * a card is already up, or for replies the player already dismissed here.
 */
export async function checkSupportReplies(): Promise<void> {
  if (isInGame() || document.querySelector("support-replies") !== null) return;
  const replies = (await fetchSupportReplies()).filter(
    (r) => !handled.has(r.ref),
  );
  // A game may have started during the request.
  if (replies.length === 0 || isInGame()) return;
  if (document.querySelector("support-replies") !== null) return;
  const card = document.createElement("support-replies") as SupportReplies;
  card.replies = replies;
  document.body.appendChild(card);
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Checks now, then every few minutes while the tab is visible (menu only). */
export function startSupportRepliesWatch(): void {
  if (timer !== null) return;
  void checkSupportReplies();
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void checkSupportReplies();
  }, SUPPORT_REPLIES_INTERVAL_MS);
}

/** Test hook: forgets shown replies and stops the timer. */
export function resetSupportRepliesForTests(): void {
  handled.clear();
  if (timer !== null) clearInterval(timer);
  timer = null;
}

@customElement("support-replies")
export class SupportReplies extends LitElement {
  @property({ attribute: false }) replies: SupportReply[] = [];

  createRenderRoot() {
    return this;
  }

  private dismiss() {
    const refs = this.replies.map((r) => r.ref);
    refs.forEach((ref) => handled.add(ref));
    void markSeen(refs);
    this.remove();
  }

  private openRequests() {
    openExternalLink(SUPPORT_REQUESTS_URL);
    this.dismiss();
  }

  render() {
    const first = this.replies[0];
    if (first === undefined) return null;
    const many = this.replies.length > 1;
    return html`<div
      data-support-replies
      role="status"
      aria-live="polite"
      class="fixed bottom-4 right-4 z-[10040] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 rounded-2xl border border-emerald-400/40 bg-plate-800 p-4 text-white shadow-2xl"
    >
      <div class="flex items-center gap-2">
        <svg
          viewBox="0 0 24 24"
          class="size-6 shrink-0 text-emerald-300"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          ${svg`<path d="M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
          <path d="m8.5 11 2.2 2.2 4.8-4.6" />`}
        </svg>
        <h2 class="m-0 text-base font-bold">
          ${many
            ? translateText("support_replies.title_many", {
                count: this.replies.length,
              })
            : translateText("support_replies.title", { ref: first.ref })}
        </h2>
      </div>
      ${this.replies.slice(0, 3).map(
        (r) =>
          html`<div class="rounded-xl border border-white/10 bg-black/25 p-2.5">
            <div class="flex items-baseline justify-between gap-2">
              <b class="truncate text-sm">${r.subject ?? ""}</b>
              ${many
                ? html`<span class="text-xs text-white/55">${r.ref}</span>`
                : null}
            </div>
            <p class="m-0 mt-1 text-sm text-white/80">
              ${replyPreview(r.text)}
            </p>
          </div>`,
      )}
      <div class="flex gap-2">
        <button
          type="button"
          class="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold transition-colors hover:bg-emerald-500"
          @click=${() => this.openRequests()}
        >
          ${translateText("support_replies.open")}
        </button>
        <button
          type="button"
          class="rounded-xl bg-white/10 px-3 py-2 text-sm font-bold transition-colors hover:bg-white/20"
          @click=${() => this.dismiss()}
        >
          ${translateText("support_replies.mark_read")}
        </button>
      </div>
    </div>`;
  }
}
