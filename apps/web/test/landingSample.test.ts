import { describe, expect, it } from "vitest";
import {
  allViews,
  autoLayout,
  format,
  parse,
  pathToString,
  placeViewNode,
  sequenceMessages,
  validate,
  type ViewRef,
} from "@archer/lang";
import { knownConnectionTypes, knownTypes } from "@archer/catalog";
import { ICON_NAMES } from "@archer/catalog/icons";
import { fitScale } from "../lib/fitScale";
import { layoutFlow, layoutMachine, layoutModel } from "../lib/graphLayout";
import { LANDING_SAMPLE, LANDING_SAMPLE_NARROW } from "../lib/landingSample";
import { sandboxTabs } from "../lib/sandboxTabs";
import { flowStart, playbackMotion, playbackSpotlight } from "../lib/playback";
import { layoutSequence } from "../lib/sequenceLayout";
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
    expect(allViews(doc).map((v) => v.kind)).toEqual(["sequence", "flow", "states", "entities"]);
  });

  // Played on the architecture, every call and every lane change should be
  // seen travelling along a connection.
  it("plays along its connections", () => {
    for (const sequence of doc.sequences)
      sequenceMessages(sequence).forEach((m, step) => {
        if (pathToString(m.step.from) === pathToString(m.step.to)) return;
        const motion = playbackMotion(doc, { kind: "sequence", sequence, step });
        expect(motion?.edge, `${sequence.id} step ${m.number}`).toBeTruthy();
      });
    for (const flow of doc.flows) {
      const lane = (id: string) => flow.nodes.find((n) => n.id === id)?.lane?.join(".");
      for (const e of flow.edges) {
        if (lane(e.from) === lane(e.to)) continue;
        const motion = playbackMotion(doc, { kind: "flow", flow, path: [e.from, e.to] });
        expect(motion?.edge, `${flow.id}: ${e.from} -> ${e.to}`).toBeTruthy();
      }
    }
  });

  // The 1070 × 646 preview includes the Explorer (228px) and header (56px).
  // Keep the 16px diagram padding and the bottom toolbar clear.
  it("draws each view at 75% or more on a desktop", () => {
    const box = { w: 1070 - 228 - 32, h: 646 - 56 - 16 - 60 };
    const sizes: Record<string, { width: number; height: number }> = {};
    for (const s of doc.sequences) sizes[s.id] = layoutSequence(s);
    for (const f of doc.flows) sizes[f.id] = layoutFlow(f);
    for (const m of doc.machines) sizes[m.id] = layoutMachine(m);
    for (const m of doc.models) sizes[m.id] = layoutModel(m);
    for (const [id, l] of Object.entries(sizes))
      expect(fitScale({ w: l.width, h: l.height }, box), id).toBeGreaterThanOrEqual(0.75);
  });

  it("lists all five diagram types in the mobile preview", () => {
    expect(sandboxTabs(doc)).toEqual([
      { id: null, kind: "architecture", label: "Architecture", title: "The components and their connections" },
      { id: "checkout", kind: "sequence", label: "Sequence", title: "Sequence: Check out" },
      { id: "plan", kind: "flow", label: "Flow", title: "Flow: Choose a plan" },
      { id: "payment", kind: "states", label: "State machine", title: "State machine: Payment" },
      { id: "schema", kind: "entities", label: "Data model", title: "Data model: Orders" },
    ]);
  });
});

describe("playback", () => {
  const flow = doc.flows[0]!;
  const sequence = doc.sequences[0]!;

  it("starts a flow at its start node", () => {
    expect(flowStart(flow)).toBe("begin");
  });

  it("fills a reply's connection against its direction", () => {
    // `billing --> api` travels on `api -> billing`.
    const step = sequenceMessages(sequence).findIndex((m) => m.step.arrow === "-->");
    const motion = playbackMotion(doc, { kind: "sequence", sequence, step });
    expect(motion).toMatchObject({ from: "billing", to: "api", reverse: true });
    expect(motion?.edge).toMatch(/^api\|->\|billing\|/);
  });

  it("lights a sequence's participants and the planes around them", () => {
    expect([...playbackSpotlight({ kind: "sequence", sequence, step: 0 })].sort()).toEqual(
      ["api", "billing", "db", "web"].sort(),
    );
    // Lanes are paths: a lane inside a component lights the component too.
    const lit = playbackSpotlight({ kind: "flow", flow, path: ["begin", "paid"] });
    expect([...lit].sort()).toEqual(["api", "web"]);
  });
});

describe("source lines", () => {
  const source = format(autoLayout(doc));
  const canonical = parse(source).doc;
  const lines = source.split("\n");
  const ref = (id: string): ViewRef => allViews(canonical).find((v) => v.node.id === id)!;
  const text = (set: Set<number>) => [...set].sort((a, b) => a - b).map((i) => lines[i]!.trim());

  it("covers a view's whole block", () => {
    const got = text(viewLines(canonical, ref("payment")));
    expect(got[0]).toBe('states payment "Payment" of billing {');
    expect(got[got.length - 1]).toBe("}");
    expect(got).toContain('failed -> processing : "retry"');
  });

  it("adds where the layout block keeps the view's placed nodes", () => {
    const placed = format(placeViewNode(autoLayout(doc), "payment", "failed", [12, 5]));
    const placedDoc = parse(placed).doc;
    const got = [...viewLines(placedDoc, allViews(placedDoc).find((v) => v.node.id === "payment")!)]
      .sort((a, b) => a - b)
      .map((i) => placed.split("\n")[i]!.trim());
    expect(got.slice(-3)).toEqual(["view payment {", "failed: { at: [12, 5] }", "}"]);
  });

  it("finds what's selected in a view", () => {
    expect(text(viewItemLines(ref("checkout"), "2.0.1"))).toEqual(['api -> db : "INSERT order"']);
    expect(text(viewItemLines(ref("plan"), "n:paid"))).toEqual(['decision paid "Paid plan?" in api']);
    expect(text(viewItemLines(ref("plan"), "e:1"))).toEqual(['paid -> subscribe : "yes"']);
    expect(text(viewItemLines(ref("payment"), "e:3"))).toEqual(['failed -> processing : "retry"']);
    expect(text(viewItemLines(ref("schema"), "n:user"))).toEqual([
      'entity user "User" {',
      "id uuid pk",
      "email text unique",
      "}",
    ]);
    expect(viewItemLines(ref("plan"), "n:nope").size).toBe(0);
  });

  it("spans a component declared over several lines", () => {
    const web = canonical.components.find((c) => c.id === "web")!;
    expect(text(spanLines(web.span))).toEqual(['component web "Web app" @vercel.nextjs {', "shape browser", 'desc "Shows plans, starts checkout and displays a receipt."', "}"]);
  });
});
