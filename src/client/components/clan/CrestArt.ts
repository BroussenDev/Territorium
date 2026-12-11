import {
  type ClanCrest,
  CREST_COLORS,
  type CrestShape,
  type CrestSymbol,
} from "../../../core/ClanCrest";
import { reduceMotionEnabled } from "../../Accessibility";

// A clan crest as plain SVG markup, so it can be drawn by the <clan-crest>
// badge and baked into images such as the Nation pack's standard and crown.

/** The crest's view box: the 100×110 outline plus room for its border. */
export const CREST_VIEW_BOX = { x: -8, y: -8, w: 116, h: 126 };

// Outlines in a 100×110 box, with where the symbol sits and how big it is.
const SHAPES: Record<
  CrestShape,
  { outline: string; cy: number; size: number }
> = {
  shield: {
    outline: `<path d="M10 8 Q10 4 14 4 H86 Q90 4 90 8 V60 C90 84 70 98 50 106 C30 98 10 84 10 60 Z"/>`,
    cy: 50,
    size: 50,
  },
  heater: {
    outline: `<path d="M6 10 Q50 -2 94 10 V44 C94 74 74 96 50 106 C26 96 6 74 6 44 Z"/>`,
    cy: 48,
    size: 50,
  },
  round: {
    outline: `<circle cx="50" cy="55" r="47"/>`,
    cy: 55,
    size: 52,
  },
  banner: {
    outline: `<path d="M14 4 H86 V104 L50 84 L14 104 Z"/>`,
    cy: 44,
    size: 48,
  },
  diamond: {
    outline: `<path d="M50 3 L97 55 L50 107 L3 55 Z"/>`,
    cy: 55,
    size: 40,
  },
};

// Symbols drawn in a 24×24 box with currentColor.
const SYMBOLS: Record<Exclude<CrestSymbol, "letter">, string> = {
  crown: `<path d="M3 18 L5 7 L9.5 11.5 L12 5 L14.5 11.5 L19 7 L21 18 Z M3 19.5 H21 V21.5 H3 Z"/>`,
  star: `<path d="M12 2 L14.9 8.6 L22 9.3 L16.6 14 L18.2 21 L12 17.3 L5.8 21 L7.4 14 L2 9.3 L9.1 8.6 Z"/>`,
  swords: `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 4 L15 15 M20 4 L9 15 M13 17 L17 13 M7 13 L11 17 M15 15 L19.5 19.5 M9 15 L4.5 19.5"/></g>`,
  tower: `<path fill-rule="evenodd" d="M5 3 H8 V5 H10.5 V3 H13.5 V5 H16 V3 H19 V9 L17 11 V21 H7 V11 L5 9 Z M10.5 21 V16.5 A1.5 1.5 0 0 1 13.5 16.5 V21 Z"/>`,
  flame: `<path d="M12 2 C13 6 18 8.5 18 14 A6 6 0 0 1 6 14 C6 10.5 8.5 9 9 6 C10.5 8 11 9.5 11 11 C12.5 9.5 12.8 5.5 12 2 Z"/>`,
  anchor: `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="4.5" r="2"/><path d="M12 6.5 V21 M8 10 H16 M4 13 Q4 21 12 21 Q20 21 20 13"/></g>`,
  bolt: `<path d="M13 2 L4 14 H11 L10 22 L20 9 H13 Z"/>`,
  moon: `<path d="M20 15.5 A8.5 8.5 0 1 1 10.5 3 A7 7 0 0 0 20 15.5 Z"/>`,
  mountain: `<path d="M2 20 L9 8 L12.5 13 L15.5 9 L22 20 Z"/>`,
  sun: `<circle cx="12" cy="12" r="4.5"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2 V4.5 M12 19.5 V22 M2 12 H4.5 M19.5 12 H22 M4.9 4.9 L6.7 6.7 M17.3 17.3 L19.1 19.1 M4.9 19.1 L6.7 17.3 M17.3 6.7 L19.1 4.9"/></g>`,
  tree: `<path d="M12 2 L18 10 H15 L20 16 H13.5 V21 H10.5 V16 H4 L9 10 H6 Z"/>`,
  cross: `<path d="M9.5 2 H14.5 V9.5 H22 V14.5 H14.5 V22 H9.5 V14.5 H2 V9.5 H9.5 Z"/>`,
  laurel: `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 21 C5 19 3 12 5 4 M12 21 C19 19 21 12 19 4 M5 8 L9 9 M4.5 12 L8.5 12.5 M6 16 L9.5 15 M19 8 L15 9 M19.5 12 L15.5 12.5 M18 16 L14.5 15"/></g>`,
  gem: `<path fill-rule="evenodd" d="M6 3 H18 L22 9 L12 22 L2 9 Z M6.2 9 H17.8 L12 18 Z"/>`,
  column: `<path d="M5 3 H19 V6 H17 V8 H7 V6 H5 Z M8 8 H10 V18 H8 Z M11 8 H13 V18 H11 Z M14 8 H16 V18 H14 Z M5 18 H19 V21 H5 Z"/>`,
  helm: `<path fill-rule="evenodd" d="M12 2 C7 2 4 6.5 4 12 V20 H8 V16 H10 V20 H14 V16 H16 V20 H20 V12 C20 6.5 17 2 12 2 Z M9.5 8.5 H14.5 V13 H9.5 Z"/>`,
  scroll: `<path fill-rule="evenodd" d="M7 4 H18 A2 2 0 0 1 20 6 V18 A2 2 0 0 1 18 20 H8 A2 2 0 0 1 6 18 V6 A2 2 0 0 0 4 4 Z M9 8 H17 V9.5 H9 Z M9 12 H17 V13.5 H9 Z M9 16 H14 V17.5 H9 Z"/>`,
  wave: `<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M2 8 Q5 4 8 8 T14 8 T20 8 M2 14 Q5 10 8 14 T14 14 T20 14 M2 20 Q5 16 8 20 T14 20 T20 20"/></g>`,
};

// Tags are letters and digits, but the letter lands in markup: keep it inert.
function initial(tag: string): string {
  const ch = (tag[0] ?? "?").toUpperCase();
  return /^[A-Z0-9]$/.test(ch) ? ch : "?";
}

function symbolMarkup(crest: ClanCrest, tag: string): string {
  const { cy, size } = SHAPES[crest.shape];
  if (crest.symbol === "letter") {
    return `<text x="50" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="${size * 1.05}" font-weight="800" font-family="system-ui, sans-serif" fill="currentColor">${initial(tag)}</text>`;
  }
  return `<g fill="currentColor" transform="translate(${50 - size / 2} ${cy - size / 2}) scale(${size / 24})">${SYMBOLS[crest.symbol]}</g>`;
}

// Whether a frame may shimmer; false where the settings are unreadable too.
function motionAllowed(): boolean {
  try {
    return !reduceMotionEnabled();
  } catch {
    return false;
  }
}

/**
 * The frame drawn under the crest's border, outlined in dark so it reads in
 * high contrast, plus its shine clipped to the outline. "gilded" is a gold
 * rim with a still highlight; "aurora" a teal-to-violet rim whose light band
 * sweeps across unless motion is reduced.
 */
export function frameMarkup(
  frame: NonNullable<ClanCrest["frame"]>,
  outline: string,
  id: string,
): string {
  const rim =
    frame === "gilded"
      ? `<g fill="none" stroke="#1c1c1c" stroke-width="13" stroke-linejoin="round">${outline}</g><g fill="none" stroke="#f1c40f" stroke-width="10" stroke-linejoin="round">${outline}</g><g fill="none" stroke="#a8741a" stroke-width="1.2" stroke-linejoin="round">${outline}</g>`
      : `<g fill="none" stroke="#1c1c1c" stroke-width="13" stroke-linejoin="round">${outline}</g><g fill="none" stroke="url(#${id}-rim)" stroke-width="10" stroke-linejoin="round">${outline}</g>`;
  const defs =
    frame === "aurora"
      ? `<linearGradient id="${id}-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1abc9c"/><stop offset="0.5" stop-color="#9b59b6"/><stop offset="1" stop-color="#3498db"/></linearGradient>`
      : "";
  const band = `<path d="M-30 -10 L-12 -10 L12 130 L-6 130 Z" fill="#fff" fill-opacity="0.35"/>`;
  const moving =
    frame === "aurora" && motionAllowed()
      ? `<g><animateTransform attributeName="transform" type="translate" values="0 0;130 0;130 0" keyTimes="0;0.6;1" dur="6s" repeatCount="indefinite"/>${band}</g>`
      : `<g transform="translate(${frame === "aurora" ? 40 : 52} 0)">${band}</g>`;
  return `<defs>${defs}<clipPath id="${id}-clip">${outline}</clipPath></defs>${rim}<g clip-path="url(#${id}-clip)">${moving}</g>`;
}

/**
 * The crest's layers in its view box: field, symbol, sheen and border.
 * `sheenId` names the sheen gradient, which must be unique in its document.
 */
export function crestMarkup(
  crest: ClanCrest,
  tag: string,
  sheenId = "sheen",
): string {
  const field = CREST_COLORS[crest.field];
  const charge = CREST_COLORS[crest.charge];
  const outline = SHAPES[crest.shape].outline;
  return `<defs><linearGradient id="${sheenId}" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.25"/></linearGradient></defs><g color="${charge}"><g fill="${field}">${outline}</g>${symbolMarkup(crest, tag)}<g fill="url(#${sheenId})">${outline}</g>${crest.frame ? frameMarkup(crest.frame, outline, `${sheenId}-f`) : ""}<g fill="none" stroke="${charge}" stroke-width="5" stroke-linejoin="round">${outline}</g></g>`;
}
