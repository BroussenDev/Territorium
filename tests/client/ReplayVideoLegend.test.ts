import { describe, expect, it } from "vitest";
import {
  clipName,
  countLand,
  countOwners,
  formatShare,
  rankLegend,
  visibleLegend,
} from "../../src/client/replayVideo/Legend";
import { fitFont, videoLayout } from "../../src/client/replayVideo/RenderVideo";

function counts(entries: Record<number, number>): Uint32Array {
  const c = new Uint32Array(256);
  for (const [i, v] of Object.entries(entries)) c[Number(i)] = v;
  return c;
}

const names = ["", "Ann", "Bob", "Cy", "Di", "Eve", "Fay", "Gus"];

function rank(
  c: Uint32Array,
  previous: number[] = [],
  ownIndex = 0,
  landCells = 1000,
) {
  return rankLegend(
    { from: c, to: c, mix: 0, names, landCells, ownIndex },
    previous,
  );
}

describe("legend ranking", () => {
  it("counts owners and land from the snapshot arrays", () => {
    expect(countOwners(Uint8Array.from([0, 1, 1, 2]))[1]).toBe(2);
    expect(countLand(Uint8Array.from([0x80, 0, 0x81]))).toBe(2);
  });

  it("sorts by share of the land, with shares", () => {
    const r = rank(counts({ 1: 100, 2: 300, 3: 200 }));
    expect(r.map((e) => e.name)).toEqual(["Bob", "Cy", "Ann"]);
    expect(r[0].share).toBeCloseTo(0.3);
    expect(r[0].rank).toBe(1);
  });

  it("keeps the previous order on ties and near-ties", () => {
    const first = rank(counts({ 1: 100, 2: 100 }));
    const order = first.map((e) => e.index);
    const again = rank(counts({ 1: 100, 2: 101 }), order);
    expect(again.map((e) => e.index)).toEqual(order);
    const flipped = rank(counts({ 1: 100, 2: 101 }), [2, 1]);
    expect(flipped.map((e) => e.index)).toEqual([2, 1]);
  });

  it("swaps once the lead is clear", () => {
    const r = rank(counts({ 1: 100, 2: 150 }), [1, 2]);
    expect(r[0].index).toBe(2);
  });

  it("interpolates between two snapshots", () => {
    const r = rankLegend({
      from: counts({ 1: 100 }),
      to: counts({ 1: 300 }),
      mix: 0.5,
      names,
      landCells: 1000,
      ownIndex: 0,
    });
    expect(r[0].share).toBeCloseTo(0.2);
  });

  it("skips unnamed owners and empty ones", () => {
    const r = rank(counts({ 1: 10, 2: 0, 200: 500 }));
    expect(r.map((e) => e.index)).toEqual([1]);
  });

  it("shows the top 5 and adds the own entry with its rank", () => {
    const c = counts({ 1: 70, 2: 60, 3: 50, 4: 40, 5: 30, 6: 20, 7: 10 });
    const r = rank(c, [], 7);
    const rows = visibleLegend(r);
    expect(rows).toHaveLength(6);
    expect(rows[5]).toMatchObject({ name: "Gus", rank: 7, isOwn: true });
    expect(visibleLegend(rank(c, [], 2))).toHaveLength(5);
    expect(visibleLegend(rank(c, [], 2)).find((e) => e.isOwn)?.rank).toBe(2);
  });
});

describe("legend text", () => {
  it("formats shares", () => {
    expect(formatShare(0.456)).toBe("46%");
    expect(formatShare(0.045)).toBe("4.5%");
    expect(formatShare(0.0004)).toBe("<0.1%");
    expect(formatShare(0)).toBe("0%");
  });

  it("clips long names", () => {
    expect(clipName("a".repeat(40))).toHaveLength(24);
    expect(clipName("  Ann ")).toBe("Ann");
  });

  it("fits a long name by shrinking the font", () => {
    const ctx = {
      font: "",
      measureText(this: { font: string }, text: string) {
        const size = Number(/(\d+)px/.exec(this.font)?.[1] ?? 0);
        return { width: text.length * size * 0.5 };
      },
    } as unknown as CanvasRenderingContext2D;
    const size = fitFont(ctx, "A very long player name", 250, 40, 600);
    expect(size).toBeLessThan(40);
    expect(
      ctx.measureText("A very long player name").width,
    ).toBeLessThanOrEqual(250);
  });
});

describe("legend layout", () => {
  it("keeps the legend clear of the map and the header, in both formats", () => {
    for (const format of ["square", "vertical"] as const) {
      const L = videoLayout(format);
      const overlapX =
        L.legend.x < L.map.x + L.map.width &&
        L.map.x < L.legend.x + L.legend.width;
      const overlapY =
        L.legend.y < L.map.y + L.map.height &&
        L.map.y < L.legend.y + L.legend.height;
      expect(overlapX && overlapY).toBe(false);
      expect(L.legend.x + L.legend.width).toBeLessThanOrEqual(L.width);
      expect(L.legend.y + L.legend.height).toBeLessThanOrEqual(L.clock.y);
    }
  });
});
