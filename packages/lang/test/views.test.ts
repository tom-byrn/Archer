import { describe, expect, it } from "vitest";
import {
  addEntity,
  addFlowNode,
  addView,
  allViews,
  diffDocs,
  format,
  mergeDocs,
  parse,
  removeComponent,
  removeEntity,
  removeFlowNode,
  renameComponent,
  setEntity,
  setFlowNode,
  setViewMeta,
  validate,
  viewsWith,
  placeViewNode,
  placeViewNodes,
  clearViewLayout,
} from "../src/index";

const SRC = `arch "Link Shortener" v0.2

component browser "Browser"

component app "Web App"

component api "API"

component db "Links"

api -> db @sql
app -> api @http
browser -> app @http

flow publish "Publish a link" {
  start begin "Paste a long URL" in browser
  step submit "Submit" in app
  decision valid "Valid URL?" in api
  step store "Store the link" in api
  end error "Show an error" in app
  end done "Show the short link" in app

  begin -> submit
  submit -> valid @http : "POST /links"
  valid -> store : "yes"
  valid --> error : "no"
  store --> done : "201 Created"
}

flow lifecycle "Link lifecycle" {
  state pending "Pending" in db
  state live "Live" in db
  state expired "Expired" in db

  pending -> live : "slug reserved"
  live -> live : "clicked"
  live -> expired : "TTL passed"
}

entities schema "Links schema" on db {
  entity link "Link" {
    id uuid pk
    slug text unique
    url "varchar(2048)"
    expires_at timestamp optional
  }
  entity click "Click" {
    id uuid pk
    link_id uuid -> link.id
    at timestamp
  }
  entity tag
}
`;

const doc = () => parse(SRC).doc;

describe("views: parse and format", () => {
  it("parses flows and data models", () => {
    const { doc: d, diagnostics } = parse(SRC);
    expect(diagnostics).toEqual([]);
    expect(d.flows[0]!.nodes.map((n) => `${n.node}:${n.id}:${n.actor?.join(".") ?? "-"}`)).toEqual([
      "start:begin:browser", "step:submit:app", "decision:valid:api", "step:store:api", "end:error:app", "end:done:app",
    ]);
    expect(d.flows[0]!.edges[1]).toMatchObject({ from: "submit", to: "valid", arrow: "->", type: "http", label: "POST /links" });
    expect(d.flows[0]!.edges[3]).toMatchObject({ from: "valid", to: "error", arrow: "-->", label: "no" });
    expect(d.flows[1]!.nodes.map((n) => n.node)).toEqual(["state", "state", "state"]);
    const link = d.models[0]!.entities[0]!;
    expect(link.fields[1]).toEqual({ name: "slug", type: "text", unique: true });
    expect(link.fields[2]).toEqual({ name: "url", type: "varchar(2048)" });
    expect(d.models[0]!.entities[1]!.fields[1]).toEqual({ name: "link_id", type: "uuid", ref: { entity: "link", field: "id" } });
    expect(allViews(d).map((v) => `${v.kind}:${v.node.id}`)).toEqual(["flow:publish", "flow:lifecycle", "entities:schema"]);
  });

  it("is canonical", () => {
    expect(format(doc())).toBe(SRC);
  });

  it("keeps keywords usable as ids", () => {
    const src = `arch "X" v0.2\ncomponent flow\ncomponent states\ncomponent entities\ncomponent sequence\nflow -> states\nsequence -> flow\nstates -> entities\nflow f {\n  step in in flow\n  step state\n  step group\n  in -> state\n  state -> group\n}`;
    const r = parse(src);
    expect(r.diagnostics).toEqual([]);
    expect(r.doc.connections).toHaveLength(3);
    expect(r.doc.flows[0]!.nodes.map((n) => [n.id, n.actor?.[0]])).toEqual([["in", "flow"], ["state", undefined], ["group", undefined]]);
  });

  it("reads modifiers only on the field's own line", () => {
    const r = parse(`arch "X" v0.2\nentities m {\n  entity e {\n    id uuid\n    unique text\n  }\n}`);
    expect(r.diagnostics).toEqual([]);
    expect(r.doc.models[0]!.entities[0]!.fields).toEqual([{ name: "id", type: "uuid" }, { name: "unique", type: "text" }]);
  });

  it("recovers line by line inside a view", () => {
    const r = parse(`arch "X" v0.2\nflow f {\n  step a\n  oops oops oops\n  step b\n  a -> b\n}\ncomponent c`);
    expect(r.diagnostics).toHaveLength(1);
    expect(r.doc.flows[0]!.nodes.map((n) => n.id)).toEqual(["a", "b"]);
    expect(r.doc.components.map((c) => c.id)).toEqual(["c"]);
  });

  it("says what replaced sequences and state machines, once per block", () => {
    const r = parse(`arch "X" v0.2\ncomponent a\nsequence s "S" {\n  a -> a : "x"\n  alt "y" {\n    a -> a\n  }\n}\nstates m of a {\n  state on initial\n}\ncomponent b`);
    expect(r.diagnostics.map((d) => d.code)).toEqual(["E001", "E001"]);
    expect(r.diagnostics[0]!.message).toContain("Sequences are flows now");
    expect(r.diagnostics[1]!.message).toContain("State machines are flows now");
    expect(r.doc.components.map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("views: validate", () => {
  it("accepts the example", () => {
    expect(validate(doc())).toEqual([]);
  });

  it("E002: one id namespace for every view, and unique ids inside one", () => {
    const d = parse(`arch "X" v0.2\nflow v {}\nentities v {}\nflow m {\n  state a\n  state a\n}`).doc;
    expect(validate(d).map((x) => x.code)).toEqual(["E002", "E002"]);
  });

  it("E101: a node's component and a model's store are components", () => {
    const d = parse(`arch "X" v0.2\nplane p\nflow f {\n  step a in ghost\n  state b in p\n}\nentities e on ghost {}`).doc;
    expect(validate(d).map((x) => x.code)).toEqual(["E101", "E101", "E101"]);
  });

  it("E102: arrows and references resolve inside the view", () => {
    const d = parse(`arch "X" v0.2\nflow f {\n  step a\n  a -> b\n}\nentities e {\n  entity x {\n    y_id uuid -> y\n    a_id uuid -> x.nope\n  }\n}`).doc;
    expect(validate(d).map((x) => x.code)).toEqual(["E102", "E102", "E102"]);
  });
});

describe("views: follow the architecture", () => {
  it("renames follow into nodes and subjects", () => {
    const text = format(renameComponent(doc(), ["db"], "store"));
    expect(text).toContain('  state live "Live" in store');
    expect(text).toContain('entities schema "Links schema" on store {');
  });

  it("removing a component leaves its nodes and the model, naming nothing", () => {
    const d = removeComponent(removeComponent(doc(), ["db"]), ["browser"]);
    expect(validate(d)).toEqual([]);
    const text = format(d);
    expect(text).toContain('  state live "Live"\n');
    expect(text).toContain('entities schema "Links schema" {');
    expect(text).toContain('  start begin "Paste a long URL"\n');
  });

  it("lists the views a component takes part in", () => {
    expect(viewsWith(doc(), ["db"]).map((v) => v.node.id)).toEqual(["lifecycle", "schema"]);
    expect(viewsWith(doc(), ["api"]).map((v) => v.node.id)).toEqual(["publish"]);
  });
});

describe("views: transforms", () => {
  it("adds views of each kind in one namespace", () => {
    let d = doc();
    d = addView(d, "flow", { name: "Sign up" }).doc;
    d = addView(d, "entities", { name: "Order", subject: ["api"] }).doc;
    expect(() => addView(d, "entities", { id: "publish" })).toThrow("Duplicate view id");
    expect(() => addView(d, "entities", { subject: ["nope"] })).toThrow("No component");
    expect(() => setViewMeta(d, "sign_up", { subject: ["api"] })).toThrow("Only a data model");
    d = setViewMeta(d, "order", { name: "Orders", subject: null });
    expect(format(d)).toContain('flow sign_up "Sign up" {}');
    expect(format(d)).toContain('entities order "Orders" {}');
  });

  it("edits a data model: renames follow references, removals drop them", () => {
    let d = addEntity(doc(), "schema", { name: "Owner" }).doc;
    expect(format(d)).toContain('  entity owner "Owner" {\n    id uuid pk\n  }');
    d = setEntity(d, "schema", "link", { id: "short_link" });
    expect(format(d)).toContain("link_id uuid -> short_link.id");
    d = removeEntity(d, "schema", "short_link");
    expect(format(d)).toContain("    link_id uuid\n");
    expect(validate(d)).toEqual([]);
  });
});

describe("views: diff and merge", () => {
  it("diff reports every kind of view", () => {
    const base = doc();
    const next = setEntity(addView(base, "flow", { id: "other" }).doc, "schema", "tag", { name: "Tag" });
    expect(diffDocs(base, next).views).toEqual([
      { view: "flow", id: "other", kind: "added" },
      { view: "entities", id: "schema", kind: "changed" },
    ]);
  });

  it("merges views whole and conflicts when both sides edit one", () => {
    const base = doc();
    const ours = setFlowNode(base, "lifecycle", "live", { name: "Ours" });
    const theirs = addEntity(base, "schema", { id: "owner" }).doc;
    const m = mergeDocs(base, ours, theirs);
    expect(m.conflicts).toEqual([]);
    expect(format(m.doc)).toContain('state live "Ours"');
    expect(format(m.doc)).toContain("entity owner");
    const both = mergeDocs(base, ours, setFlowNode(base, "lifecycle", "live", { name: "Theirs" }));
    expect(both.conflicts).toEqual([{ kind: "view", path: "lifecycle", reason: "changed on both sides" }]);
  });
});

describe("views: placed nodes", () => {
  const placed = `${SRC.trimEnd()}\n\nlayout {\n  view lifecycle {\n    live: { at: [6, 1] }\n    pending: { at: [1, 1] }\n  }\n  view schema {\n    link: { at: [0, 4] }\n  }\n}\n`;

  it("parses and formats `view <id> { … }` groups in the layout block", () => {
    const r = parse(placed);
    expect(r.diagnostics).toEqual([]);
    expect(r.doc.viewLayout.map((e) => `${e.view}.${e.node}@${e.at}`)).toEqual([
      "lifecycle.live@6,1", "lifecycle.pending@1,1", "schema.link@0,4",
    ]);
    expect(format(r.doc)).toBe(placed);
    expect(format(r.doc, { stripLayout: true })).not.toContain("view lifecycle");
  });

  it("W303 for a placed node that isn't there; normalizeLayout drops it", () => {
    const d = parse(placed.replace("live: {", "ghost: {")).doc;
    expect(validate(d).map((x) => x.code)).toEqual(["W303"]);
  });

  it("places, follows renames, and forgets with removals", () => {
    let d = placeViewNode(doc(), "lifecycle", "live", [3, 2]);
    d = setFlowNode(d, "lifecycle", "live", { id: "active" });
    expect(d.viewLayout).toMatchObject([{ view: "lifecycle", node: "active", at: [3, 2] }]);
    d = setViewMeta(d, "lifecycle", { id: "life" });
    expect(d.viewLayout[0]!.view).toBe("life");
    d = removeFlowNode(d, "life", "active");
    expect(d.viewLayout).toEqual([]);
    d = placeViewNodes(d, "schema", { link: [1, 1], click: [5, 1] });
    d = removeEntity(d, "schema", "link");
    expect(d.viewLayout.map((e) => e.node)).toEqual(["click"]);
    expect(placeViewNodes(d, "schema", { click: null }).viewLayout).toEqual([]);
    expect(clearViewLayout(d, "schema").viewLayout).toEqual([]);
    expect(() => placeViewNode(d, "schema", "ghost", [0, 0])).toThrow("No 'ghost'");
  });

  it("merge keeps our placed nodes for what still exists", () => {
    const base = doc();
    const ours = placeViewNode(base, "lifecycle", "live", [4, 0]);
    const theirs = removeFlowNode(base, "lifecycle", "expired");
    expect(mergeDocs(base, ours, theirs).doc.viewLayout.map((e) => e.node)).toEqual(["live"]);
  });

  it("a new node needs no place: addFlowNode leaves the layout alone", () => {
    const d = addFlowNode(placeViewNode(doc(), "lifecycle", "live", [4, 0]), "lifecycle", { node: "state", name: "Archived" }, "expired").doc;
    expect(d.viewLayout.map((e) => e.node)).toEqual(["live"]);
  });
});
