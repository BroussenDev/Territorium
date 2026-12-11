import { svg, SVGTemplateResult } from "lit";

/**
 * Icons of the collection and store screens, drawn in the menu icon language
 * of ui/UiIcons.ts: 24px grid, 1.8 stroke, round caps and joins, one small
 * gold accent (`text-capital`) per icon.
 */
const PATHS = {
  skins: svg`<rect x="3.5" y="3.5" width="17" height="17" rx="3" />
    <path d="M3.5 12h17M12 3.5v17" />
    <rect x="12" y="12" width="8.5" height="8.5" rx="2" class="text-capital" />`,
  flags: svg`<path d="M5 21V4" />
    <path d="M5 4h11l-2 4 2 4H5" />
    <path d="M9 7.6h.01" class="text-capital" />`,
  crowns: svg`<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z" />
    <path d="M8 22h8" class="text-capital" />`,
  effects: svg`<path d="M12 3 13.9 9 20 11l-6.1 2L12 19l-1.9-6L4 11l6.1-2z" />
    <path d="M19 3v3M17.5 4.5h3" class="text-capital" />`,
  sets: svg`<rect x="3" y="9" width="12" height="12" rx="2.5" />
    <path d="M7 9V6.5A2.5 2.5 0 0 1 9.5 4H18a3 3 0 0 1 3 3v8.5a2.5 2.5 0 0 1-2.5 2.5H15" />
    <path d="m6.5 15 2 2 3.5-3.6" class="text-capital" />`,
  check: svg`<path d="m5 12.5 4.5 4.5L19 7.5" />`,
  gem: svg`<path d="M6 4h12l3 5-9 11L3 9z" />
    <path d="M3 9h18M9 4l-1.5 5L12 20l4.5-11L15 4" class="text-capital" />`,
  lock: svg`<rect x="5" y="10.5" width="14" height="10" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    <path d="M12 15v1.5" class="text-capital" />`,
  search: svg`<circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" class="text-capital" />`,
  sort: svg`<path d="M4 7h10M4 12h7M4 17h4" />
    <path d="m17 8 3 3m0 0-3 3m3-3H14" class="text-capital" transform="rotate(90 17 11)" />`,
  outfits: svg`<path d="M12 6.5a2.2 2.2 0 1 1 2.2 2.2c-1.2 0-2.2.9-2.2 2v.8" />
    <path d="M12 11.5 3.5 17.2a1.3 1.3 0 0 0 .75 2.3h15.5a1.3 1.3 0 0 0 .75-2.3z" />
    <path d="M9 16h6" class="text-capital" />`,
  plus: svg`<path d="M5 12h14" /><path d="M12 5v14" class="text-capital" />`,
  trash: svg`<path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7" />
    <path d="M10 11v5M14 11v5" class="text-capital" />`,
  pencil: svg`<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
    <path d="m13.5 6.5 4 4" class="text-capital" />`,
  store: svg`<path d="M6 3 3.5 7v11.5A2.5 2.5 0 0 0 6 21h12a2.5 2.5 0 0 0 2.5-2.5V7L18 3z" />
    <path d="M3.5 7h17" />
    <path d="M15.5 11a3.5 3.5 0 0 1-7 0" class="text-capital" />`,
  creator: svg`<path d="M12 20.5s-7.5-4.4-9-9.3C2 7.8 4.1 4.8 7.2 4.8c2 0 3.6 1 4.8 2.8 1.2-1.8 2.8-2.8 4.8-2.8 3.1 0 5.2 3 4.2 6.4-1.5 4.9-9 9.3-9 9.3z" />
    <path d="M12 9.8v3.4M10.3 11.5h3.4" class="text-capital" />`,
  close: svg`<path d="m6 6 12 12M18 6 6 18" />`,
  spark: svg`<path d="M12 3v4M12 17v4M3 12h4M17 12h4" class="text-capital" />
    <path d="m6.3 6.3 2.4 2.4M15.3 15.3l2.4 2.4M17.7 6.3l-2.4 2.4M8.7 15.3l-2.4 2.4" />`,
} satisfies Record<string, SVGTemplateResult>;

export type ShopIconId = keyof typeof PATHS;

export function shopIcon(
  id: ShopIconId,
  classes = "size-5",
): SVGTemplateResult {
  return svg`<svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    class=${classes}
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >${PATHS[id]}</svg>`;
}
