// Shared drawing of the recap: the hex grid of the emerald-and-gold identity,
// and the burst of hexagons of the intro.

export const RECAP_COLORS = {
  background: "#06110e",
  backgroundEnd: "#0b1220",
  emerald: "#34d399",
  emeraldDeep: "#10b981",
  gold: "#fbbf24",
  text: "#f4f7f5",
  muted: "rgba(255, 255, 255, 0.68)",
  panel: "rgba(255, 255, 255, 0.06)",
  panelEdge: "rgba(52, 211, 153, 0.35)",
} as const;

export const FONT_FAMILY = '"Territorium Display", Inter, Arial, sans-serif';

/** A hexagon (flat top) as a path on any 2D context. */
export function hexPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** A faint hex grid over the whole canvas. */
export function drawHexGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  r: number,
  color: string,
  lineWidth = 1,
): void {
  const w = r * 1.5;
  const h = Math.sqrt(3) * r;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  for (let col = -1; col * w < width + r; col++) {
    for (let row = -1; row * h < height + h; row++) {
      const cx = col * w;
      const cy = row * h + (col % 2 === 0 ? 0 : h / 2);
      hexPath(ctx, cx, cy, r);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** One hexagon of the intro burst: drifts outward from the centre. */
export interface BurstHex {
  angle: number;
  speed: number;
  size: number;
  delay: number;
}

/** A fixed, deterministic set of hexagons (no random: same burst every time). */
export function makeBurst(count = 28): BurstHex[] {
  const out: BurstHex[] = [];
  let seed = 7;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    out.push({
      angle: (i / count) * Math.PI * 2 + next() * 0.4,
      speed: 0.12 + next() * 0.25,
      size: 10 + next() * 26,
      delay: next() * 0.35,
    });
  }
  return out;
}

/**
 * Draws the burst `t` (0 to 1) of the way through: the hexagons leave the
 * centre, fading out slowly. Never flashes: opacity only eases down.
 */
export function drawBurst(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  burst: readonly BurstHex[],
  t: number,
): void {
  const cx = width / 2;
  const cy = height / 2;
  const reach = Math.max(width, height);
  ctx.save();
  for (const h of burst) {
    const local = Math.min(1, Math.max(0, (t - h.delay) / (1 - h.delay)));
    if (local <= 0) continue;
    const ease = 1 - Math.pow(1 - local, 3);
    const dist = ease * h.speed * reach * 2.2;
    const alpha = 0.55 * (1 - local) * Math.min(1, local * 6);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = h.size > 24 ? RECAP_COLORS.gold : RECAP_COLORS.emerald;
    ctx.lineWidth = 2;
    hexPath(
      ctx,
      cx + Math.cos(h.angle) * dist,
      cy + Math.sin(h.angle) * dist,
      h.size * (0.6 + ease),
    );
    ctx.stroke();
  }
  ctx.restore();
}
