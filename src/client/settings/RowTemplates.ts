import { html, nothing, type TemplateResult } from "lit";
import { translateText } from "../Utils";

/** Same box as the setting-* components, for rows that hold a button. */
export const ROW_CLASS =
  "flex flex-col sm:flex-row sm:items-center sm:justify-between w-full min-h-[72px] p-4 gap-3 sm:gap-4 " +
  "bg-white/5 border border-white/10 rounded-xl transition-all hover:bg-white/10";

const BUTTON_CLASS =
  "shrink-0 rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white " +
  "transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bright/80";

export const PRIMARY_BUTTON_CLASS =
  "shrink-0 rounded-md bg-emerald-500 px-4 py-2 text-sm font-bold text-emerald-950 transition-colors " +
  "hover:bg-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80";

/** A row's label and one-line description, shaped like the setting-* rows. */
export function rowText(label: string, description?: string): TemplateResult {
  return html`<div class="flex flex-col flex-1 min-w-0 sm:mr-4">
    <div class="text-white font-bold text-base block mb-1">${label}</div>
    ${description
      ? html`<div class="text-white/50 text-sm leading-snug">
          ${description}
        </div>`
      : nothing}
  </div>`;
}

/** A row whose value control is a single button. */
export function actionRow(args: {
  id: string;
  label: string;
  description?: string;
  buttonLabel: string;
  onClick: () => void;
  primary?: boolean;
}): TemplateResult {
  return html`<div class=${ROW_CLASS} data-settings-row=${args.id}>
    ${rowText(args.label, args.description)}
    <button
      type="button"
      id=${args.id}
      class=${args.primary ? PRIMARY_BUTTON_CLASS : BUTTON_CLASS}
      @click=${args.onClick}
    >
      ${args.buttonLabel}
    </button>
  </div>`;
}

/** A row whose value is plain content (version, links). */
export function infoRow(
  label: string,
  description: string,
  value: TemplateResult,
): TemplateResult {
  return html`<div class=${ROW_CLASS}>
    ${rowText(label, description)}
    <div
      class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:justify-end"
    >
      ${value}
    </div>
  </div>`;
}

export const t = (key: string, params?: Record<string, string | number>) =>
  translateText(key, params);
