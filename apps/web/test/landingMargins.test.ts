import { describe, expect, it } from "vitest";
import { GLYPHS } from "@archer/catalog";
import {
  MARGIN_ART,
  MARGIN_BANDS,
  MARGIN_CELL,
  MARGIN_NODE,
  type MarginArt,
  type MarginArtName,
} from "../lib/landingMargins";

// The landing page's margins: small architectures in outline, wired to the
// joints of the ruled column (components/landing/Margins.tsx).
const drawings = Object.entries(MARGIN_ART) as [MarginArtName, MarginArt][];
const bands = Object.entries(MARGIN_BANDS) as [string, { left?: MarginArtName; right?: MarginArtName }][];

const box = (node: MarginArt["nodes"][string]) => {
  const w = node.w ?? MARGIN_NODE.w;
  const h = node.h ?? MARGIN_NODE.h;
  return { left: node.u - w / 2, right: node.u + w / 2, top: node.v - h / 2, bottom: node.v + h / 2 };
};

describe("landing margins", () => {
  it.each(drawings)("%s is wired to the joint, between nodes it has", (_, art) => {
    const ids = Object.keys(art.nodes);
    expect(art.edges.filter((e) => e.from === "joint")).toHaveLength(1);
    for (const edge of art.edges) {
      expect([...ids, "joint"]).toContain(edge.from);
      expect(ids).toContain(edge.to);
    }
    // Every node is on the way from the joint: nothing floats.
    const reached = new Set(["joint"]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const { from, to } of art.edges) {
        const next = reached.has(from) ? to : reached.has(to) ? from : undefined;
        if (next !== undefined && !reached.has(next)) grew = reached.add(next).size > 0;
      }
    }
    expect([...reached].sort()).toEqual([...ids, "joint"].sort());
  });

  it.each(drawings)("%s keeps its nodes on the dots, clear of the column and each other", (_, art) => {
    const nodes = Object.values(art.nodes);
    for (const node of nodes) {
      expect(Number.isInteger(node.u / MARGIN_CELL)).toBe(true);
      expect(Number.isInteger(node.v / MARGIN_CELL)).toBe(true);
      // Past the joint's diamond, with room for an arrow into the node.
      expect(box(node).left).toBeGreaterThanOrEqual(MARGIN_CELL);
    }
    for (const [i, a] of nodes.entries()) {
      for (const b of nodes.slice(i + 1)) {
        const [p, q] = [box(a), box(b)];
        expect(p.right <= q.left || q.right <= p.left || p.bottom <= q.top || q.bottom <= p.top).toBe(true);
      }
    }
  });

  it.each(drawings)("%s draws catalog glyphs, on boxes only, and no terminal", (_, art) => {
    for (const node of Object.values(art.nodes)) {
      // The landing draws nothing as a terminal (test/landingMono.test.ts).
      expect(node.shape).not.toBe("terminal");
      if (node.glyph === undefined) continue;
      expect(node.shape).toBe("box");
      expect(Object.keys(GLYPHS)).toContain(node.glyph);
    }
  });

  it("uses every drawing, and never the same one on both sides of a rule", () => {
    const used = new Set<string>();
    for (const [, { left, right }] of bands) {
      if (left !== undefined) used.add(left);
      if (right !== undefined) used.add(right);
      if (left !== undefined) expect(left).not.toBe(right);
    }
    expect([...used].sort()).toEqual(Object.keys(MARGIN_ART).sort());
  });

  it("gives a margin's neighbouring rules different drawings", () => {
    for (const side of ["left", "right"] as const) {
      const run = bands.map(([, band]) => band[side]).filter((name) => name !== undefined);
      for (const [i, name] of run.entries()) expect(name).not.toBe(run[i + 1]);
    }
  });
});
