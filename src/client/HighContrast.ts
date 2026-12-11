/**
 * The key colors of the high-contrast variant. styles.css declares the same
 * values as --hc-* custom properties on body[data-high-contrast]; the tests
 * (tests/client/HighContrast.test.ts) compute their WCAG contrast ratios and
 * check the two copies agree.
 */
export const HIGH_CONTRAST_TOKENS = {
  text: "#f4f7f5",
  mutedText: "#e3eae6",
  disabledText: "#a3b0aa",
  accentText: "#f7c85a",
  brandText: "#6ee7b7",
  panel: "#0a1512",
  panelRaised: "#11221c",
  focus: "#ffd85a",
  borderAlpha: 0.55,
  fillAlpha: 0.14,
  scrimAlpha: 0.88,
} as const;

type Rgb = readonly [number, number, number];

function parseHex(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** `top` at `alpha` over the opaque `bottom`. */
export function composite(top: Rgb, alpha: number, bottom: Rgb): Rgb {
  return [
    Math.round(top[0] * alpha + bottom[0] * (1 - alpha)),
    Math.round(top[1] * alpha + bottom[1] * (1 - alpha)),
    Math.round(top[2] * alpha + bottom[2] * (1 - alpha)),
  ];
}

function relativeLuminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG 2 contrast ratio between two colors, 1 to 21. */
export function contrastRatio(a: Rgb | string, b: Rgb | string): number {
  const la = relativeLuminance(typeof a === "string" ? parseHex(a) : a);
  const lb = relativeLuminance(typeof b === "string" ? parseHex(b) : b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export { parseHex };
