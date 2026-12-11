import type { RankedTier } from "../../core/ApiSchemas";
import { tierColors } from "../components/ranked/RankedTier";
import { loadHeaderImage } from "../replayVideo/RenderVideo";
import { drawHexGrid, FONT_FAMILY, hexPath, RECAP_COLORS } from "./RecapArt";

// The shareable "Your season" picture: drawn on a canvas, like the end-of-game
// video, and saved on the player's device. It never goes to a server.

export type RecapImageFormat = "square" | "vertical";

export const RECAP_IMAGE_SIZE: Record<
  RecapImageFormat,
  { width: number; height: number }
> = {
  square: { width: 1080, height: 1080 },
  vertical: { width: 1080, height: 1920 },
};

export const recapImageFileName = (season: number): string =>
  `territorium-season-${season}.png`;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RecapImageLayout {
  width: number;
  height: number;
  margin: number;
  logo: Box;
  title: { x: number; y: number; size: number };
  season: { x: number; y: number; size: number };
  name: { x: number; y: number; size: number };
  emblem: Box;
  tierText: { x: number; y: number; size: number };
  statCells: Box[];
  lineRows: Box[];
  footer: { x: number; y: number; size: number };
  /** Widest a line of text may be. */
  textWidth: number;
}

/** Where everything goes, for one format. Pure. */
export function recapImageLayout(format: RecapImageFormat): RecapImageLayout {
  const { width, height } = RECAP_IMAGE_SIZE[format];
  const vertical = format === "vertical";
  const margin = 72;
  const logoWidth = vertical ? 400 : 300;
  const logo = {
    x: margin,
    y: margin,
    width: logoWidth,
    height: Math.round((logoWidth * 64) / 403),
  };
  const titleY = logo.y + logo.height + (vertical ? 150 : 72);
  const title = { x: margin, y: titleY, size: vertical ? 120 : 80 };
  const season = {
    x: margin,
    y: titleY + (vertical ? 64 : 46),
    size: vertical ? 42 : 32,
  };
  const name = {
    x: margin,
    y: season.y + (vertical ? 70 : 46),
    size: vertical ? 48 : 36,
  };
  const emblemSize = vertical ? 220 : 120;
  const emblemY = name.y + (vertical ? 36 : 26);
  const emblem = {
    x: margin,
    y: emblemY,
    width: emblemSize,
    height: emblemSize,
  };
  const tierText = {
    x: margin + emblemSize + 36,
    y: emblemY + emblemSize / 2,
    size: vertical ? 56 : 44,
  };
  const gridTop = emblemY + emblemSize + (vertical ? 50 : 24);
  const gap = vertical ? 24 : 20;
  const cellWidth = (width - margin * 2 - gap) / 2;
  const cellHeight = vertical ? 170 : 100;
  const statCells: Box[] = [];
  for (let i = 0; i < 4; i++) {
    statCells.push({
      x: margin + (i % 2) * (cellWidth + gap),
      y: gridTop + Math.floor(i / 2) * (cellHeight + gap),
      width: cellWidth,
      height: cellHeight,
    });
  }
  const linesTop = gridTop + 2 * cellHeight + gap + (vertical ? 40 : 28);
  const rowHeight = vertical ? 110 : 64;
  const rowGap = vertical ? 12 : 10;
  const rows = vertical ? 5 : 3;
  const lineRows: Box[] = [];
  for (let i = 0; i < rows; i++) {
    lineRows.push({
      x: margin,
      y: linesTop + i * (rowHeight + rowGap),
      width: width - margin * 2,
      height: rowHeight,
    });
  }
  return {
    width,
    height,
    margin,
    logo,
    title,
    season,
    name,
    emblem,
    tierText,
    statCells,
    lineRows,
    footer: { x: margin, y: height - margin + 20, size: 30 },
    textWidth: width - margin * 2,
  };
}

/** Largest font size from `start` down to `min` whose text fits `maxWidth`. */
export function fitFontSize(
  measureAt: (px: number) => number,
  maxWidth: number,
  start: number,
  min: number,
  step = 2,
): number {
  let size = start;
  while (size > min && measureAt(size) > maxWidth) size -= step;
  return Math.max(min, size);
}

/** `text` cut with an ellipsis until `measure` says it fits `maxWidth`. */
export function ellipsize(
  text: string,
  maxWidth: number,
  measure: (t: string) => number,
): string {
  if (measure(text) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1) {
    chars.pop();
    const candidate = chars.join("").trimEnd() + "…";
    if (measure(candidate) <= maxWidth) return candidate;
  }
  return "…";
}

export interface RecapImageContent {
  title: string;
  season: string;
  /** The player's name, or null when they chose to hide it. */
  name: string | null;
  tier: { key: RankedTier; label: string; detail: string | null } | null;
  /** Four label/value cells. */
  stats: { label: string; value: string }[];
  /** Highlight rows: best win, favourites, rival, clan. */
  lines: { label: string; value: string }[];
  footer: string;
}

interface Painter {
  ctx: CanvasRenderingContext2D;
}

function fitText(
  { ctx }: Painter,
  text: string,
  maxWidth: number,
  size: number,
  min: number,
  weight: number,
): string {
  const px = fitFontSize(
    (s) => {
      ctx.font = `${weight} ${s}px ${FONT_FAMILY}`;
      return ctx.measureText(text).width;
    },
    maxWidth,
    size,
    min,
  );
  ctx.font = `${weight} ${px}px ${FONT_FAMILY}`;
  return ellipsize(text, maxWidth, (t) => ctx.measureText(t).width);
}

function roundRect(ctx: CanvasRenderingContext2D, b: Box, r: number): void {
  ctx.beginPath();
  ctx.moveTo(b.x + r, b.y);
  ctx.arcTo(b.x + b.width, b.y, b.x + b.width, b.y + b.height, r);
  ctx.arcTo(b.x + b.width, b.y + b.height, b.x, b.y + b.height, r);
  ctx.arcTo(b.x, b.y + b.height, b.x, b.y, r);
  ctx.arcTo(b.x, b.y, b.x + b.width, b.y, r);
  ctx.closePath();
}

/** The tier shield, as drawn in the ranked hub, on a canvas. */
export function drawTierShield(
  ctx: CanvasRenderingContext2D,
  tier: RankedTier,
  b: Box,
): void {
  const { fill, edge } = tierColors(tier);
  const s = b.width / 40;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(s, s);
  const outer = new Path2D(
    "M20 3 L35 9 V20 C35 29 28 35 20 38 C12 35 5 29 5 20 V9 Z",
  );
  ctx.fillStyle = fill;
  ctx.fill(outer);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  ctx.stroke(outer);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.5;
  ctx.stroke(
    new Path2D("M20 9 L29 13 V20 C29 26 25 30 20 32 C15 30 11 26 11 20 V13 Z"),
  );
  ctx.globalAlpha = 1;
  if (tier === "legend") {
    ctx.fillStyle = edge;
    ctx.fill(new Path2D("M12 17 L15 22 L20 15 L25 22 L28 17 L27 26 H13 Z"));
  }
  ctx.restore();
}

/** Draws the whole picture on `ctx`. The logo may be missing. */
export function drawRecapImage(
  ctx: CanvasRenderingContext2D,
  content: RecapImageContent,
  format: RecapImageFormat,
  logo: CanvasImageSource | null,
): void {
  const L = recapImageLayout(format);
  const p = { ctx };
  const bg = ctx.createLinearGradient(0, 0, L.width, L.height);
  bg.addColorStop(0, RECAP_COLORS.background);
  bg.addColorStop(1, RECAP_COLORS.backgroundEnd);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, L.width, L.height);
  drawHexGrid(ctx, L.width, L.height, 60, "rgba(52, 211, 153, 0.07)");
  const glow = ctx.createRadialGradient(
    L.width * 0.8,
    L.height * 0.15,
    10,
    L.width * 0.8,
    L.height * 0.15,
    L.width * 0.75,
  );
  glow.addColorStop(0, "rgba(52, 211, 153, 0.22)");
  glow.addColorStop(1, "rgba(52, 211, 153, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, L.width, L.height);

  if (logo !== null) {
    ctx.drawImage(logo, L.logo.x, L.logo.y, L.logo.width, L.logo.height);
  }
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  ctx.fillStyle = RECAP_COLORS.text;
  ctx.fillText(
    fitText(p, content.title, L.textWidth, L.title.size, 40, 800),
    L.title.x,
    L.title.y,
  );
  ctx.fillStyle = RECAP_COLORS.gold;
  ctx.fillText(
    fitText(p, content.season, L.textWidth, L.season.size, 22, 700),
    L.season.x,
    L.season.y,
  );
  if (content.name !== null) {
    ctx.fillStyle = RECAP_COLORS.text;
    ctx.fillText(
      fitText(p, content.name, L.textWidth, L.name.size, 22, 700),
      L.name.x,
      L.name.y,
    );
  }

  if (content.tier !== null) {
    drawTierShield(ctx, content.tier.key, L.emblem);
    const textWidth = L.textWidth - L.emblem.width - 36;
    ctx.fillStyle = RECAP_COLORS.text;
    ctx.fillText(
      fitText(p, content.tier.label, textWidth, L.tierText.size, 24, 800),
      L.tierText.x,
      L.tierText.y,
    );
    if (content.tier.detail !== null) {
      ctx.fillStyle = RECAP_COLORS.muted;
      ctx.fillText(
        fitText(p, content.tier.detail, textWidth, 32, 18, 500),
        L.tierText.x,
        L.tierText.y + 48,
      );
    }
  } else {
    // No tier: the emblem slot holds a plain hexagon in the season's colours.
    ctx.strokeStyle = RECAP_COLORS.gold;
    ctx.lineWidth = 6;
    hexPath(
      ctx,
      L.emblem.x + L.emblem.width / 2,
      L.emblem.y + L.emblem.height / 2,
      L.emblem.width * 0.46,
    );
    ctx.stroke();
  }

  content.stats.slice(0, 4).forEach((stat, i) => {
    const cell = L.statCells[i];
    roundRect(ctx, cell, 22);
    ctx.fillStyle = RECAP_COLORS.panel;
    ctx.fill();
    ctx.strokeStyle = RECAP_COLORS.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = RECAP_COLORS.gold;
    ctx.fillText(
      fitText(p, stat.value, cell.width - 48, cell.height * 0.5, 24, 800),
      cell.x + 24,
      cell.y + cell.height * 0.58,
    );
    ctx.fillStyle = RECAP_COLORS.muted;
    ctx.fillText(
      fitText(p, stat.label, cell.width - 48, 28, 16, 500),
      cell.x + 24,
      cell.y + cell.height - 24,
    );
  });

  content.lines.slice(0, L.lineRows.length).forEach((line, i) => {
    const row = L.lineRows[i];
    roundRect(ctx, row, 18);
    ctx.fillStyle = RECAP_COLORS.panel;
    ctx.fill();
    ctx.fillStyle = RECAP_COLORS.emerald;
    ctx.fillText(
      fitText(p, line.label, row.width - 48, 24, 14, 600),
      row.x + 24,
      row.y + 32,
    );
    ctx.fillStyle = RECAP_COLORS.text;
    ctx.fillText(
      fitText(p, line.value, row.width - 48, row.height * 0.4, 18, 700),
      row.x + 24,
      row.y + row.height - 22,
    );
  });

  ctx.fillStyle = RECAP_COLORS.muted;
  ctx.textAlign = "right";
  ctx.font = `500 ${L.footer.size}px ${FONT_FAMILY}`;
  ctx.fillText(content.footer, L.width - L.margin, L.footer.y);
  ctx.textAlign = "left";
}

/** Renders the picture to a PNG. Rejects when the canvas cannot make one. */
export async function renderRecapImage(
  content: RecapImageContent,
  format: RecapImageFormat,
  logoUrl: string,
): Promise<Blob> {
  const { width, height } = RECAP_IMAGE_SIZE[format];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("2D canvas is unavailable");
  const logo = await loadHeaderImage(logoUrl);
  try {
    await document.fonts?.load?.(`800 40px ${FONT_FAMILY}`);
  } catch {
    // The fallback fonts draw the picture just as well.
  }
  drawRecapImage(ctx, content, format, logo);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob === null) reject(new Error("PNG encoding failed"));
      else resolve(blob);
    }, "image/png");
  });
}

/** Saves a blob as a file on the player's device. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Puts the PNG on the clipboard where the browser allows it. */
export async function copyImageToClipboard(blob: Blob): Promise<boolean> {
  try {
    const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem })
      .ClipboardItem;
    if (!Item || !navigator.clipboard?.write) return false;
    await navigator.clipboard.write([new Item({ "image/png": blob })]);
    return true;
  } catch {
    return false;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
