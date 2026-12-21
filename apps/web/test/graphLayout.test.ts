import { describe, expect, it } from "vitest";
import { parse } from "@archer/lang";
import { findExample } from "@archer/mcp/examples";
import { layoutModel, type Box } from "../lib/graphLayout";

const doc = parse(findExample("flows-states-and-data")!.source).doc;
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const noOverlaps = (boxes: Map<string, Box>) => {
  const list = [...boxes.values()];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect(overlap(list[i]!, list[j]!)).toBe(false);
};

describe("graph layouts", () => {
  it("data model: referenced entities sit left of what refers to them, one line per reference", () => {
    const m = doc.models[0]!;
    const l = layoutModel(m);
    noOverlaps(l.boxes);
    expect(l.boxes.get("owner")!.x).toBeLessThan(l.boxes.get("link")!.x);
    expect(l.boxes.get("link")!.x).toBeLessThan(l.boxes.get("click")!.x);
    expect(l.refs.map((r) => `${r.entity}.${r.field}`)).toEqual(["link.owner_id", "click.link_id"]);
  });
});
