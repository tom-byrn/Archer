import { ARCHER_MARK } from "../lib/archerMark";
import { describe, expect, it } from "vitest";
import { autoLayout, diffDocs, format, layoutMap, parse } from "@archer/lang";
import { changeDiagram, walkthroughComment, walkthroughMarker, type WalkthroughContext } from "../lib/repoSync";
import { PALETTES, renderArchSvg } from "../lib/svg";

/*
 * The pull request walkthrough's pure parts: the diagram of a change to the
 * file (drawn like the editor's diff mode) and the comment that shows it.
 */

const BASE = `arch "Shop" v0.2

component web "Web" {
  desc "Storefront"
}

component api "API" {
  desc "Orders"
}

component db "DB" @postgres

component legacy "Legacy"

api -> db @sql
web -> api @http
web -> legacy
`;
/** The pull request: drops legacy, describes api anew, adds a cache. */
const HEAD = `arch "Shop" v0.2

component web "Web" {
  desc "Storefront"
}

component api "API" {
  desc "Orders and refunds"
}

component db "DB" @postgres

component cache "Cache" @redis

api -> cache @tcp
api -> db @sql
web -> api @http
`;
/** The document in Archer: the base, laid out. */
const DOCUMENT = format(autoLayout(parse(BASE).doc));

/** The markup of the box whose name is `name` (box groups hold no nested groups). */
const boxOf = (svg: string, name: string): string => {
  const end = svg.indexOf(`>${name}</text>`);
  expect(end, `${name} is drawn`).toBeGreaterThan(0);
  return svg.slice(svg.lastIndexOf("<g", end), end);
};

describe("the diagram of a change", () => {
  it("draws the head with what it removed put back, each change marked", () => {
    const { source, diff } = changeDiagram(DOCUMENT, BASE, HEAD);
    const drawn = parse(source).doc;
    expect(drawn.components.map((c) => c.id).sort()).toEqual(["api", "cache", "db", "legacy", "web"]);
    expect(Object.fromEntries(diff.components)).toEqual({ api: "changed", cache: "added", legacy: "removed" });
    expect(Object.fromEntries(diff.connections)).toEqual({
      "api|->|cache|tcp|": "added",
      "web|->|legacy||": "removed",
    });
  });

  it("keeps the document's positions and places what's new around them", () => {
    const { source } = changeDiagram(DOCUMENT, BASE, HEAD);
    const before = layoutMap(parse(DOCUMENT).doc);
    const after = layoutMap(parse(source).doc);
    for (const id of ["web", "api", "db", "legacy"]) expect(after.get(id)?.at, id).toEqual(before.get(id)?.at);
    // A renamed component (removed, then added) never lands on top of the one it replaces.
    const renamed = HEAD.replace('component cache "Cache" @redis', 'component legacy2 "Legacy" @redis').replace("api -> cache", "api -> legacy2");
    const boxes = [...layoutMap(parse(changeDiagram(DOCUMENT, BASE, renamed).source).doc)].map(([path, e]) => ({ path, at: e.at!, size: e.size! }));
    for (const a of boxes)
      for (const b of boxes)
        if (a !== b)
          expect(
            a.at[0] < b.at[0] + b.size[0] && b.at[0] < a.at[0] + a.size[0] && a.at[1] < b.at[1] + b.size[1] && b.at[1] < a.at[1] + a.size[1],
            `${a.path} overlaps ${b.path}`,
          ).toBe(false);
  });

  it("treats a new file as all added", () => {
    const { diff } = changeDiagram(DOCUMENT, null, HEAD);
    expect([...diff.components.values()].every((k) => k === "added")).toBe(true);
  });
});

describe("the diff-marked SVG", () => {
  const { source, diff } = changeDiagram(DOCUMENT, BASE, HEAD);

  it.each(["light", "dark"] as const)("marks added, changed and removed apart (%s)", (theme) => {
    const P = PALETTES[theme];
    const svg = renderArchSvg(source, { theme, diff });
    // Added: a ring in the accent; changed: a ring in warn.
    expect(boxOf(svg, "Cache")).toContain(`fill="none" stroke="${P.accent}" stroke-width="2"`);
    expect(boxOf(svg, "API")).toContain(`fill="none" stroke="${P.warn}" stroke-width="2"`);
    // Removed: dashed in danger, faded, its name struck through.
    const legacy = boxOf(svg, "Legacy");
    expect(legacy).toMatch(/^<g opacity="0.7">/);
    expect(legacy).toContain(`stroke="${P.danger}" stroke-width="1.5" stroke-dasharray="4 3"`);
    expect(legacy).toMatch(/text-decoration="line-through"$/);
    // Untouched: none of it.
    expect(boxOf(svg, "Web")).not.toMatch(new RegExp(`stroke="(${P.accent}|${P.warn}|${P.danger})"|opacity|line-through`));
    // Connections: the new one in the accent, the removed one dashed in danger, with matching arrowheads.
    expect(svg).toContain(`stroke="${P.accent}" stroke-width="2" marker-end="url(#arrow-end-added)"`);
    expect(svg).toContain(`stroke="${P.danger}" stroke-width="2" stroke-dasharray="6 4" marker-end="url(#arrow-end-removed)"`);
    expect(svg).toContain(`<marker id="arrow-end-removed"`);
    // The legend names the marks, in the wordmark's place.
    for (const word of [">Added<", ">Changed<", ">Removed<"]) expect(svg).toContain(word);
    expect(svg).not.toContain(">Archer<");
  });

  it("names only the marks it uses, and draws nothing extra without a diff", () => {
    const added = changeDiagram(DOCUMENT, BASE, BASE.replace("component legacy", 'component cache "Cache" @redis\n\ncomponent legacy'));
    const svg = renderArchSvg(added.source, { diff: added.diff });
    expect(svg).toContain(">Added<");
    expect(svg).not.toContain(">Changed<");
    expect(svg).not.toContain(">Removed<");
    const plain = renderArchSvg(source);
    expect(plain).toContain(">Archer<");
    expect(plain).toContain(ARCHER_MARK);
    expect(plain).not.toMatch(/line-through|stroke-dasharray|>Added</);
  });
});

describe("the walkthrough comment", () => {
  const ctx: WalkthroughContext = {
    documentId: "doc_1",
    title: "Shop",
    documentUrl: "https://archer.test/documents/doc_1",
    has: (path) => parse(DOCUMENT).doc.components.some((c) => c.id === path),
    head: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  };
  const images = {
    light: "https://archer.test/api/github/walkthrough?doc=doc_1&theme=light&sig=1",
    dark: "https://archer.test/api/github/walkthrough?doc=doc_1&theme=dark&sig=2",
  };
  const changes = diffDocs(parse(BASE).doc, parse(HEAD).doc);

  it("leads with the marker, the title and the change in one line, then the diagram for either theme", () => {
    const body = walkthroughComment(ctx, { kind: "changes", diff: changes, images });
    const lines = body.split("\n");
    expect(lines[0]).toBe(walkthroughMarker("doc_1"));
    expect(lines[1]).toBe("### Shop");
    expect(lines[2]).toBe("1 component added, 1 component removed, 1 component changed, connections 1 added, 1 removed, as of `a1b2c3d`.");
    expect(body).toContain(
      [
        "<picture>",
        `  <source media="(prefers-color-scheme: dark)" srcset="https://archer.test/api/github/walkthrough?doc=doc_1&amp;theme=dark&amp;sig=2">`,
        `  <source media="(prefers-color-scheme: light)" srcset="https://archer.test/api/github/walkthrough?doc=doc_1&amp;theme=light&amp;sig=1">`,
      ].join("\n"),
    );
    expect(body).toMatch(/<img alt="[^"]+" src="https:\/\/archer\.test\/api\/github\/walkthrough\?doc=doc_1&amp;theme=light&amp;sig=1">\n<\/picture>/);
    expect(lines.at(-1)).toBe("[Open in Archer](https://archer.test/documents/doc_1)");
  });

  it("lists what changed, linking what the document has to its place on the canvas", () => {
    const body = walkthroughComment(ctx, { kind: "changes", diff: changes, images });
    const list = body.split("\n").filter((l) => l.startsWith("- "));
    expect(list).toEqual([
      "- Added `cache`",
      "- Changed [`api`](https://archer.test/documents/doc_1#c=api): description",
      "- Removed [`legacy`](https://archer.test/documents/doc_1#c=legacy)",
      "- Added connection `api -> cache @tcp`",
      "- Removed connection `web -> legacy`",
    ]);
  });

  it("links a nested component on the canvas that draws it", () => {
    const nested = diffDocs(parse(BASE).doc, parse(HEAD.replace('component db "DB" @postgres', 'component db "DB" @postgres {\n  component replica "Replica"\n}')).doc);
    const body = walkthroughComment({ ...ctx, has: () => true }, { kind: "changes", diff: nested, images });
    expect(body).toContain("- Added [`db.replica`](https://archer.test/documents/doc_1#in=db&c=db.replica)");
  });

  it("says when the pull request no longer changes the architecture, and when the file can't be read", () => {
    expect(walkthroughComment(ctx, { kind: "none" })).toBe(
      [walkthroughMarker("doc_1"), "### Shop", "This pull request no longer changes the architecture.", "", "[Open in Archer](https://archer.test/documents/doc_1)"].join("\n"),
    );
    const problem = walkthroughComment(ctx, { kind: "problem", message: "architecture.arch at a1b2c3d has an error (E101 on line 3: no component *nowhere*)." });
    expect(problem).toContain("has an error (E101 on line 3: no component \\*nowhere\\*).");
    expect(problem).not.toContain("<picture>");
  });

  it("keeps markup and mentions in the file from reaching the comment", () => {
    const hostile = diffDocs(
      parse(BASE).doc,
      parse(`${HEAD.replace('arch "Shop"', 'arch "Shop <img src=x> @octocat"')}web -> db : "a \`b\` c"\n`).doc,
    );
    const body = walkthroughComment({ ...ctx, title: "Shop [x](https://evil.test) @octocat" }, { kind: "changes", diff: hostile, images });
    // Escaped markdown renders as the text it is; a zero-width space keeps @ from mentioning.
    expect(body).toContain("### Shop \\[x\\](https:​//evil.test) @​octocat\n");
    expect(body).toContain("- Renamed to Shop \\<img src=x\\> @​octocat\n");
    expect(body).not.toContain("@octocat");
    // GitHub links a bare address by itself, so one from the file is broken up too.
    const renamed = diffDocs(parse(BASE).doc, parse(HEAD.replace('arch "Shop"', 'arch "Approve at https://evil.test or www.evil.test"')).doc);
    const linked = walkthroughComment(ctx, { kind: "changes", diff: renamed, images });
    expect(linked).toContain("- Renamed to Approve at https:​//evil.test or www​.evil.test\n");
    expect(body).toContain("- Added connection `` web -> db : \"a `b` c\" ``");
  });

  it("stops listing after fifty lines", () => {
    const many = Array.from({ length: 80 }, (_, i) => `component c${i}`).join("\n\n");
    const body = walkthroughComment(ctx, { kind: "changes", diff: diffDocs(parse(BASE).doc, parse(`${BASE}\n${many}\n`).doc), images });
    const list = body.split("\n").filter((l) => l.startsWith("- "));
    expect(list).toHaveLength(50);
    expect(list.at(-1)).toBe("- …and 31 more");
  });
});
