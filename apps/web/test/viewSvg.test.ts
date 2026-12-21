import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findExample } from "@archer/mcp/examples";
import { renderViewSvg } from "../lib/viewSvg";

const views = findExample("flows-states-and-data")!.source;
const flows = findExample("flows")!.source;

describe("view SVGs", () => {
  it.each([
    [flows, "shorten", ["Shorten a link", "POST /links", "Slug free?", "Slugs are unique per"]],
    [flows, "resolve", ["Resolve a link", "CACHE MISS", "clicked"]],
    [views, "publish", ["Publish a link", "Valid URL?", "yes"]],
    [views, "lifecycle", ["Link lifecycle", "Pending", "slug reserved"]],
    [views, "schema", ["Links schema", "owner_id", "varchar(2048)"]],
  ] as const)("draws %#", (source, id, words) => {
    const svg = renderViewSvg(source, id);
    expect(svg.startsWith("<svg")).toBe(true);
    for (const w of words) expect(svg).toContain(w.replace(/&/g, "&amp;"));
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("undefined");
    if (process.env.VIEW_SVG_OUT) writeFileSync(`${process.env.VIEW_SVG_OUT}/${id}.svg`, svg);
    if (process.env.VIEW_SVG_OUT) writeFileSync(`${process.env.VIEW_SVG_OUT}/${id}-dark.svg`, renderViewSvg(source, id, { theme: "dark" }));
  });

  it("says so for an unknown view or an unparseable document", () => {
    expect(renderViewSvg(views, "nope")).toContain("No view &apos;nope&apos;".replace("&apos;", "'").replace("&apos;", "'"));
    expect(renderViewSvg("not arch", "x")).toContain("Invalid document");
  });

  it("draws placed nodes where they were put", () => {
    // Cells are 20px; the drawing is moved so its top-left corner is clear.
    const at = (source: string, id: string) => {
      const m = /<rect x="(-?\d+)" y="(-?\d+)" width="160" height="40" rx="20"/.exec(renderViewSvg(source, id))!;
      return [Number(m[1]), Number(m[2])] as const;
    };
    const placed = (x: number) => `${views.trimEnd()}\n\nlayout {\n  view lifecycle {\n    expired: { at: [${x}, 30] }\n  }\n}\n`;
    const [x1, y1] = at(placed(20), "lifecycle");
    const [x2, y2] = at(placed(45), "lifecycle");
    expect(x2 - x1).toBe(25 * 20);
    expect(y2).toBe(y1);
  });
});
