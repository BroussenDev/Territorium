import { describe, expect, it, vi } from "vitest";
import { type ClanCrest } from "../../../src/core/ClanCrest";

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("../../../src/client/Accessibility", () => ({
  reduceMotionEnabled: () => motion.reduced,
}));

import { crestMarkup } from "../../../src/client/components/clan/CrestArt";

const base: ClanCrest = {
  shape: "shield",
  field: "navy",
  charge: "gold",
  symbol: "crown",
};

describe("new crest elements", () => {
  it("draws each ancient world symbol", () => {
    for (const symbol of ["column", "helm", "scroll"] as const) {
      const svg = crestMarkup({ ...base, symbol }, "TST");
      expect(svg).toContain("<path");
      expect(svg).not.toContain("undefined");
    }
  });

  it("draws the new seal colours", () => {
    for (const field of ["bronze", "crimson", "indigo"] as const) {
      expect(crestMarkup({ ...base, field }, "TST")).toMatch(
        /fill="#[0-9a-f]{6}"/,
      );
    }
  });

  it("draws the gilded frame with a dark outline and a still shine", () => {
    const svg = crestMarkup({ ...base, frame: "gilded" }, "TST");
    expect(svg).toContain("#f1c40f");
    expect(svg).toContain('stroke="#1c1c1c" stroke-width="13"');
    expect(svg).toContain("clip-path");
    expect(svg).not.toContain("animateTransform");
  });

  it("sweeps the aurora frame's light only when motion is allowed", () => {
    motion.reduced = false;
    expect(crestMarkup({ ...base, frame: "aurora" }, "TST")).toContain(
      "animateTransform",
    );
    motion.reduced = true;
    const still = crestMarkup({ ...base, frame: "aurora" }, "TST");
    expect(still).not.toContain("animateTransform");
    expect(still).toContain("-rim");
  });

  it("leaves a crest without a frame as before", () => {
    expect(crestMarkup(base, "TST")).not.toContain("clipPath");
  });
});
