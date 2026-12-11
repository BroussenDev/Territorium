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
  featured: svg`<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8-4.3-4.1 5.9-.9z" />
    <path d="M12 8.6v3" class="text-capital" />`,
  bundles: svg`<rect x="3.5" y="9" width="17" height="11.5" rx="2.5" />
    <path d="M3.5 13h17M12 9v11.5" />
    <path d="M12 9c-1-3.5-5-4-5-1.7C7 9 9.5 9 12 9Zm0 0c1-3.5 5-4 5-1.7C17 9 14.5 9 12 9Z" class="text-capital" />`,
  editions: svg`<rect x="4" y="3.5" width="16" height="17" rx="3" />
    <circle cx="12" cy="11" r="3.5" />
    <path d="M8 17.5h8" class="text-capital" />`,
  subscriptions: svg`<rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
    <path d="m9.5 15 1.8 1.8 3.2-3.4" class="text-capital" />`,
  emeralds: svg`<path d="M8 3.5h8L20.5 8v8L16 20.5H8L3.5 16V8z" />
    <path d="M9 9h6v6H9z" class="text-capital" />`,
  medal: svg`<circle cx="12" cy="14.5" r="5.5" />
    <path d="m8.5 3.5 2 6M15.5 3.5l-2 6" />
    <path d="m12 12.2.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z" class="text-capital" />`,
  tribes: svg`<path d="M12 3.5 19.5 6v5.5c0 4.4-3 7.7-7.5 9-4.5-1.3-7.5-4.6-7.5-9V6z" />
    <path d="M12 8.5v6M9 11.5h6" class="text-capital" />`,
  heart: svg`<path d="M12 20.5s-7.5-4.4-9-9.3C2 7.8 4.1 4.8 7.2 4.8c2 0 3.6 1 4.8 2.8 1.2-1.8 2.8-2.8 4.8-2.8 3.1 0 5.2 3 4.2 6.4-1.5 4.9-9 9.3-9 9.3z" />`,
  eye: svg`<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="2.8" class="text-capital" />`,
  arrow: svg`<path d="M5 12h12" />
    <path d="m12.5 6.5 5.5 5.5-5.5 5.5" class="text-capital" />`,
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
