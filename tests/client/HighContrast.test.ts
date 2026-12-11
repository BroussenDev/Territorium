import { readFileSync } from "fs";
import { join } from "path";
import {
  composite,
  contrastRatio,
  parseHex,
  HIGH_CONTRAST_TOKENS as T,
} from "../../src/client/HighContrast";

const AA = 4.5;
const WHITE = [255, 255, 255] as const;
const BLACK = [0, 0, 0] as const;

describe("high contrast tokens", () => {
  it("computes known WCAG ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 1);
  });

  const raised = composite(
    WHITE,
    T.fillAlpha,
    parseHex(T.panel),
  ) as readonly number[];
  const darkestScrim = composite(BLACK, T.scrimAlpha, WHITE);

  const textPairs: Array<[string, string, string | readonly number[]]> = [
    ["text on panel", T.text, T.panel],
    ["text on raised panel", T.text, T.panelRaised],
    ["text on translucent fill", T.text, raised as never],
    ["muted text on panel", T.mutedText, T.panel],
    ["muted text on raised panel", T.mutedText, T.panelRaised],
    ["muted text on translucent fill", T.mutedText, raised as never],
    ["accent text on panel", T.accentText, T.panel],
    ["brand text on panel", T.brandText, T.panel],
    ["disabled text on panel", T.disabledText, T.panel],
    ["text on the lightest possible scrim", T.text, darkestScrim as never],
  ];

  it.each(textPairs)("%s reaches WCAG AA (4.5:1)", (_name, fg, bg) => {
    const ratio = contrastRatio(
      fg,
      typeof bg === "string" ? bg : (bg as [number, number, number]),
    );
    expect(ratio).toBeGreaterThanOrEqual(AA);
  });

  it("borders and the focus ring reach 3:1 against the panel", () => {
    const border = composite(WHITE, T.borderAlpha, parseHex(T.panel));
    expect(contrastRatio(border, T.panel)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(T.focus, T.panel)).toBeGreaterThanOrEqual(3);
  });

  it("keeps disabled text apart from normal text", () => {
    expect(contrastRatio(T.disabledText, T.text)).toBeGreaterThan(1.5);
  });

  it("styles.css declares the same values as the constant", () => {
    const css = readFileSync(
      join(__dirname, "../../src/client/styles.css"),
      "utf8",
    );
    const block = css.match(/body\[data-high-contrast\] \{([^}]*)\}/)?.[1];
    expect(block).toBeDefined();
    const prop = (name: string) =>
      block!.match(new RegExp(`--hc-${name}:\\s*([^;]+);`))?.[1].trim();
    expect(prop("text")).toBe(T.text);
    expect(prop("muted-text")).toBe(T.mutedText);
    expect(prop("disabled-text")).toBe(T.disabledText);
    expect(prop("accent-text")).toBe(T.accentText);
    expect(prop("brand-text")).toBe(T.brandText);
    expect(prop("panel")).toBe(T.panel);
    expect(prop("panel-raised")).toBe(T.panelRaised);
    expect(prop("focus")).toBe(T.focus);
    expect(Number(prop("border-alpha"))).toBe(T.borderAlpha);
    expect(Number(prop("fill-alpha"))).toBe(T.fillAlpha);
    expect(Number(prop("scrim-alpha"))).toBe(T.scrimAlpha);
  });

  it("styles.css has the reduce-motion rule", () => {
    const css = readFileSync(
      join(__dirname, "../../src/client/styles.css"),
      "utf8",
    );
    expect(css).toMatch(/\[data-reduce-motion\] \*/);
    expect(css).toMatch(/animation-duration:\s*0\.01ms !important/);
    expect(css).toMatch(/animation-iteration-count:\s*1 !important/);
    expect(css).toMatch(/transition-duration:\s*0\.01ms !important/);
  });
});
