import { describe, expect, it } from "vitest";
import {
  allViews,
  autoLayout,
  format,
  parse,
  pathToString,
  flowStart,
  placeViewNode,
  validate,
  type ViewRef,
} from "@archer/lang";
import { knownConnectionTypes, knownTypes } from "@archer/catalog";
import { ICON_NAMES } from "@archer/catalog/icons";
import { fitScale } from "../lib/fitScale";
import { flowBounds, layoutFlow, routeFlow } from "../lib/flowLayout";
import { layoutModel } from "../lib/graphLayout";
import { LANDING_SAMPLE, LANDING_SAMPLE_NARROW } from "../lib/landingSample";
import { sandboxTabs } from "../lib/sandboxTabs";
import { playbackMotion, playbackSpotlight } from "../lib/playback";
import { spanLines, viewItemLines, viewLines } from "../lib/sourceLines";

const doc = parse(LANDING_SAMPLE).doc;

// The landing page's sandbox opens on this document: the architecture on the
// canvas, and a tab for each of its views.
describe("landing sample", () => {
  it.each([
    ["wide", LANDING_SAMPLE],
    ["narrow", LANDING_SAMPLE_NARROW],
  ])("%s opens without a warning", (_, source) => {
    const parsed = parse(source);
    const all = [
      ...parsed.diagnostics,
      ...validate(parsed.doc, {
        knownTypes: knownTypes(),
        knownConnectionTypes: knownConnectionTypes(),
        knownIcons: ICON_NAMES,
      }),
    ];
    expect(all.map((d) => `${d.code} ${d.message}`)).toEqual([]);
  });

  it("has one view of each kind, so every tab is a different diagram", () => {
    expect(allViews(doc).map((v) => v.kind)).toEqual(["flow", "entities"]);
  });

  // One flow shows what the three old diagrams did: steps, a decision, a
  // state, a reply and both ends.
  it("uses every kind of node a checkout needs", () => {
    const flow = doc.flows[0]!;
    expect(new Set(flow.nodes.map((n) => n.node))).toEqual(new Set(["start", "step", "decision", "state", "end"]));
    expect(new Set(flow.edges.map((e) => e.arrow))).toEqual(new Set(["->", "-->"]));
  });

  // Played on the architecture, every hand-off between two components should
  // be seen travelling along a connection.
  it("plays along its connections", () => {
    for (const flow of doc.flows) {
      const actor = (id: string) => flow.nodes.find((n) => n.id === id)?.actor;
      for (const e of flow.edges) {
        const [from, to] = [actor(e.from), actor(e.to)];
        if (!from || !to || pathToString(from) === pathToString(to)) continue;
        if (flow.nodes.find((n) => n.id === e.to)?.node === "end") continue;
        const motion = playbackMotion(doc, { flow, path: [e.from, e.to] });
        expect(motion?.edge, `${flow.id}: ${e.from} -> ${e.to}`).toBeTruthy();
      }
    }
  });

  // The 1070 × 646 preview includes the Explorer (228px) and header (56px).
  // Keep the diagram's padding and the bottom toolbar clear.
  it("draws each view at 60% or more on a desktop", () => {
    const box = { w: 1070 - 228 - 32, h: 646 - 56 - 16 - 60 };
    const sizes: Record<string, { w: number; h: number }> = {};
    for (const f of doc.flows) {
      const layout = layoutFlow(f);
      sizes[f.id] = flowBounds(layout, routeFlow(f, layout.boxes));
    }
    for (const m of doc.models) {
      const l = layoutModel(m);
      sizes[m.id] = { w: l.width, h: l.height };
    }
    for (const [id, size] of Object.entries(sizes)) expect(fitScale(size, box), id).toBeGreaterThanOrEqual(0.6);
  });

  it("lists every diagram type in the mobile preview", () => {
    expect(sandboxTabs(doc)).toEqual([
      { id: null, kind: "architecture", label: "Architecture", title: "The components and their connections" },
      { id: "checkout", kind: "flow", label: "Flow", title: "Flow: Check out" },
      { id: "schema", kind: "entities", label: "Data model", title: "Data model: Orders" },
    ]);
  });
});

describe("playback", () => {
  const flow = doc.flows[0]!;

  it("starts a flow at its start node", () => {
    expect(flowStart(flow)).toBe("begin");
  });

  it("fills a reply's connection against its direction", () => {
    // `charge --> paid` goes from Billing back to the API, on `api -> billing`.
    const motion = playbackMotion(doc, { flow, path: ["charge", "paid"] });
    expect(motion).toMatchObject({ from: "billing", to: "api", reverse: true });
    expect(motion?.edge).toMatch(/^api\|->\|billing\|/);
  });

  it("lights the two components of the step it is on", () => {
    expect([...playbackSpotlight({ flow, path: ["begin", "cart"] })].sort()).toEqual(["api", "web"]);
    expect([...playbackSpotlight({ flow, path: ["begin"] })]).toEqual(["web"]);
  });
});

describe("source lines", () => {
  const source = format(autoLayout(doc));
  const canonical = parse(source).doc;
  const lines = source.split("\n");
  const ref = (id: string): ViewRef => allViews(canonical).find((v) => v.node.id === id)!;
  const text = (set: Set<number>) => [...set].sort((a, b) => a - b).map((i) => lines[i]!.trim());

  it("covers a view's whole block", () => {
    const got = text(viewLines(canonical, ref("checkout")));
    expect(got[0]).toBe('flow checkout "Check out" {');
    expect(got[got.length - 1]).toBe("}");
    expect(got).toContain('paid --> retry : "no"');
  });

  it("adds where the layout block keeps the view's placed nodes", () => {
    const placed = format(placeViewNode(autoLayout(doc), "checkout", "retry", [12, 5]));
    const placedDoc = parse(placed).doc;
    const got = [...viewLines(placedDoc, allViews(placedDoc).find((v) => v.node.id === "checkout")!)]
      .sort((a, b) => a - b)
      .map((i) => placed.split("\n")[i]!.trim());
    expect(got.slice(-3)).toEqual(["view checkout {", "retry: { at: [12, 5] }", "}"]);
  });

  it("finds what's selected in a view", () => {
    expect(text(viewItemLines(ref("checkout"), "n:paid"))).toEqual(['decision paid "Paid?" in api']);
    expect(text(viewItemLines(ref("checkout"), "n:cart,charge"))).toEqual([
      'step cart "Check the cart" in api',
      'step charge "Charge the card" in billing',
    ]);
    expect(text(viewItemLines(ref("checkout"), "e:3"))).toEqual(['paid -> placed @sql : "yes"']);
    expect(text(viewItemLines(ref("schema"), "n:user"))).toEqual([
      'entity user "User" {',
      "id uuid pk",
      "email text unique",
      "}",
    ]);
    expect(viewItemLines(ref("checkout"), "n:nope").size).toBe(0);
  });

  it("spans a component declared over several lines", () => {
    const web = canonical.components.find((c) => c.id === "web")!;
    expect(text(spanLines(web.span))).toEqual(['component web "Web app" @vercel.nextjs {', "shape browser", 'desc "Shows plans, starts checkout and displays a receipt."', "}"]);
  });
});
