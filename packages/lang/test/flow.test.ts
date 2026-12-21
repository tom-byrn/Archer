import { describe, expect, it } from "vitest";
import {
  addFlowEdge,
  addFlowFromConnections,
  addFlowGroup,
  addFlowNode,
  edgeHandoff,
  flowNext,
  flowNumbers,
  flowOrder,
  flowStarts,
  flowUses,
  flowsWith,
  format,
  insertFlowNode,
  parse,
  removeFlowEdge,
  removeFlowGroup,
  removeFlowNode,
  removeFlowNodes,
  setFlowEdge,
  setFlowGroup,
  setFlowNode,
  validate,
} from "../src/index";

const SRC = `arch "Online Store" v0.2

component storefront "Storefront"

component checkout "Checkout" {
  component api "API"
  component worker "Worker"
}

component stripe "Stripe"

component db "Orders DB"

component email "Email"

checkout -> db @sql
checkout.api -> email
checkout.api -> stripe @http
storefront -> checkout.api @http
stripe -> checkout.api @webhook

flow place_order "Place an order" {
  start pay "Shopper clicks Pay" in storefront
  step create "Create the order" in checkout.api
  group payment "Payment" {
    step charge "Charge the card" in stripe {
      icon credit_card
      color violet
      desc "Idempotent on the order id."
    }
    decision paid "Paid?" in checkout.api
    state awaiting "Awaiting the bank" in db
  }
  step receipt "Send the receipt" in email
  end placed "Order placed" in storefront
  end failed "Checkout failed" in storefront {
    color red
  }
  note idempotent "Retries reuse the same payment intent."

  pay -> create @http : "POST /orders"
  create -> charge @http : "Create payment intent"
  charge --> paid : "result"
  paid -> awaiting : "needs 3-D Secure"
  awaiting -> paid : "bank answered"
  paid ~> receipt : "yes"
  paid --> failed : "no"
  receipt -> placed
  idempotent -- charge
}
`;

const doc = () => parse(SRC).doc;
const flow = () => doc().flows[0]!;

describe("flows: parse and format", () => {
  it("parses nodes with their components, bodies and groups, and every arrow", () => {
    const { doc: d, diagnostics } = parse(SRC);
    expect(diagnostics).toEqual([]);
    const f = d.flows[0]!;
    expect(f.groups.map((g) => [g.id, g.name])).toEqual([["payment", "Payment"]]);
    expect(f.nodes.map((n) => `${n.node}:${n.id}:${n.group ?? "-"}`)).toEqual([
      "start:pay:-", "step:create:-", "step:charge:payment", "decision:paid:payment", "state:awaiting:payment",
      "step:receipt:-", "end:placed:-", "end:failed:-", "note:idempotent:-",
    ]);
    expect(f.nodes[2]).toMatchObject({ actor: ["stripe"], icon: "credit_card", color: "violet", desc: "Idempotent on the order id." });
    expect(f.nodes[1]!.actor).toEqual(["checkout", "api"]);
    expect(f.edges.map((e) => e.arrow)).toEqual(["->", "->", "-->", "->", "->", "~>", "-->", "->", "--"]);
    expect(f.edges[0]).toMatchObject({ type: "http", label: "POST /orders" });
  });

  it("is canonical, and validates clean", () => {
    expect(format(doc())).toBe(SRC);
    expect(validate(doc())).toEqual([]);
  });

  it("writes a group where its first node is, and an empty one after the nodes", () => {
    let d = addFlowGroup(doc(), "place_order", { name: "Wrap up" }, ["receipt", "placed"]).doc;
    d = addFlowGroup(d, "place_order", { id: "later" }).doc;
    const text = format(d);
    expect(text).toContain('  group wrap_up "Wrap up" {\n    step receipt "Send the receipt" in email\n    end placed "Order placed" in storefront\n  }\n  end failed');
    expect(text).toContain("  group later {}\n\n  pay -> create");
    expect(format(parse(text).doc)).toBe(text);
  });

  it("rejects what isn't a flow arrow, a nested group, and component paths as ends", () => {
    const bad = (body: string) => parse(`arch "X" v0.2\ncomponent a {\n  component b\n}\nflow f {\n  step x\n  step y\n${body}\n}`).diagnostics.map((d) => d.message);
    expect(bad("  x <-> y")[0]).toContain("isn't a flow arrow");
    expect(bad("  group g {\n    group h {\n    }\n  }")[0]).toContain("Groups don't nest");
    expect(bad("  a.b -> x")[0]).toContain("join its nodes by id");
    expect(bad("  step z {\n    shape pill\n  }")[0]).toContain("'desc', 'icon' or 'color'");
  });
});

describe("flows: validate", () => {
  const codes = (src: string) => validate(parse(src).doc).map((d) => d.code);

  it("E002: nodes and groups share their ids", () => {
    expect(codes(`arch "X" v0.2\nflow f {\n  group a {\n    step a\n  }\n}`)).toEqual(["E002"]);
  });

  it("E102: an arrow to a group or a component says what to do instead", () => {
    const d = parse(`arch "X" v0.2\ncomponent api\nflow f {\n  group g {\n    step a\n  }\n  a -> g\n  api -> a\n}`).doc;
    const out = validate(d);
    expect(out.map((x) => x.code)).toEqual(["E102", "E102"]);
    expect(out[0]!.message).toContain("is a group");
    expect(out[1]!.message).toContain("is a component, not a node");
  });

  it("W307: a hand-off between components needs a connection between them, either way round", () => {
    const base = `arch "X" v0.2\ncomponent a\ncomponent b\ncomponent c\na -> b\nflow f {\n  step x in a\n  step y in b\n  step z in c\n`;
    expect(codes(`${base}  x -> y\n  y --> x\n  y -> x\n}`)).toEqual([]);
    // No warning for a tie, or for reaching an end: an outcome isn't asked to do anything.
    const out = validate(parse(`${base}  end done in c\n  x -> y\n  y -> z\n  z -- x\n  x -> done\n}`).doc);
    expect(out.map((d) => d.code)).toEqual(["W307"]);
    expect(out[0]!.message).toContain("from b to c");
  });

  it("W307 counts a connection to what a component is in, or to what's in it", () => {
    // checkout -> db carries checkout.api's step; stripe -> checkout.api carries one from checkout.
    const d = parse(SRC.replace("in checkout.api\n  group", "in checkout\n  group")).doc;
    expect(validate(d)).toEqual([]);
  });

  it("W301, W305, W306: unknown types, icons and colors on a flow's arrows and nodes", () => {
    const d = parse(`arch "X" v0.2\nflow f {\n  step a {\n    icon nope\n    color mauve\n  }\n  step b\n  a -> b @carrier_pigeon\n}`).doc;
    expect(validate(d, { knownTypes: new Set(), knownConnectionTypes: new Set(["http"]), knownIcons: new Set(["database"]) }).map((x) => x.code)).toEqual(["W305", "W306", "W301"]);
  });
});

describe("flows: reading them", () => {
  it("starts at its start, else at what nothing leads to, else at its first node", () => {
    expect(flowStarts(flow())).toEqual(["pay"]);
    const f = (body: string) => parse(`arch "X" v0.2\nflow f {\n${body}\n}`).doc.flows[0]!;
    expect(flowStarts(f("  state a\n  state b\n  note n\n  a -> b\n  n -- a"))).toEqual(["a"]);
    expect(flowStarts(f("  state a\n  state b\n  a -> b\n  b -> a"))).toEqual(["a"]);
  });

  it("orders nodes after everything that leads to them, loops aside, notes left out", () => {
    expect(flowOrder(flow())).toEqual(["pay", "create", "charge", "paid", "awaiting", "receipt", "placed", "failed"]);
    expect(flowNumbers(flow()).get("paid")).toBe(4);
    expect(flowNumbers(flow()).has("idempotent")).toBe(false);
  });

  it("follows arrows out of a node, never a tie or a note", () => {
    expect(flowNext(flow(), "paid").map((x) => `${x.edge.to}:${x.index}`)).toEqual(["awaiting:3", "receipt:5", "failed:6"]);
    expect(flowNext(flow(), "idempotent")).toEqual([]);
    expect(flowNext(flow(), "placed")).toEqual([]);
  });

  it("finds the connection a hand-off travels on, and which way", () => {
    const d = doc();
    const f = d.flows[0]!;
    const hand = (i: number) => edgeHandoff(d.connections, f, f.edges[i]!);
    const key = (i: number) => {
      const h = hand(i);
      if (!h) return null;
      const c = d.connections[h.connection];
      return c ? `${c.source.join(".")}>${c.target.join(".")}${h.reverse ? " reversed" : ""}` : "none";
    };
    expect(key(0)).toBe("storefront>checkout.api");
    // Two connections join the API and Stripe: the call takes the one that runs its way.
    expect(key(1)).toBe("checkout.api>stripe");
    // The reply travels back along the call's connection.
    expect(key(2)).toBe("checkout.api>stripe reversed");
    // checkout -> db carries what its API does.
    expect(key(3)).toBe("checkout>db");
    expect(key(4)).toBe("checkout>db reversed");
    // Same component, a note's tie: no hand-off at all.
    expect(hand(8)).toBeNull();
    expect(key(5)).toBe("checkout.api>email");
    // Email and the storefront aren't joined by anything.
    expect(key(7)).toBe("none");
  });

  it("lists where a connection and a component are used", () => {
    const d = doc();
    const sql = d.connections.findIndex((c) => c.type === "sql");
    expect(flowUses(d, sql).map((u) => [u.flow.id, u.edges])).toEqual([["place_order", [3, 4]]]);
    expect(flowsWith(d, ["checkout"]).map((u) => u.nodes.map((n) => n.id))).toEqual([["create", "paid"]]);
    expect(flowsWith(d, ["email"])[0]!.nodes.map((n) => n.id)).toEqual(["receipt"]);
  });
});

describe("flows: transforms", () => {
  it("adds a node after another, written right after it, joined by an arrow", () => {
    const r = addFlowNode(doc(), "place_order", { node: "step", name: "Reserve stock", actor: ["checkout", "api"] }, { from: "create", label: "then" });
    const f = r.doc.flows[0]!;
    expect(r.id).toBe("reserve_stock");
    expect(f.nodes.map((n) => n.id).slice(0, 3)).toEqual(["pay", "create", "reserve_stock"]);
    expect(f.edges[f.edges.length - 1]).toMatchObject({ from: "create", to: "reserve_stock", arrow: "->", label: "then" });
    expect(() => addFlowNode(doc(), "place_order", { node: "step", id: "payment" })).toThrow("Duplicate id");
    expect(() => addFlowNode(doc(), "place_order", { node: "step", actor: ["nope"] })).toThrow("No component");
    expect(() => addFlowNode(doc(), "place_order", { node: "step" }, "ghost")).toThrow("No node 'ghost'");
  });

  it("puts a node in the middle of an arrow", () => {
    const r = insertFlowNode(doc(), "place_order", 0, { node: "step", name: "Validate the cart", actor: ["storefront"] });
    const text = format(r.doc);
    expect(text).toContain('  pay -> validate_the_cart @http : "POST /orders"\n  validate_the_cart -> create\n');
    expect(text).toContain('  start pay "Shopper clicks Pay" in storefront\n  step validate_the_cart');
  });

  it("changes a node: kind, name, component, group, look and id, with arrows and places following", () => {
    let d = setFlowNode(doc(), "place_order", "awaiting", { id: "waiting", node: "step", name: "Wait for the bank", group: null, color: "amber", icon: "hourglass" });
    const text = format(d);
    expect(text).toContain('  step waiting "Wait for the bank" in db {\n    icon hourglass\n    color amber\n  }');
    expect(text).toContain('  paid -> waiting : "needs 3-D Secure"\n  waiting -> paid');
    d = setFlowNode(d, "place_order", "waiting", { actor: null, color: null, icon: null, name: null });
    expect(format(d)).toContain("  step waiting\n");
    expect(() => setFlowNode(d, "place_order", "waiting", { id: "payment" })).toThrow("Duplicate id");
    expect(() => setFlowNode(d, "place_order", "payment", { name: "x" })).toThrow("is a group");
    expect(() => setFlowNode(d, "place_order", "waiting", { color: "mauve" })).toThrow("Invalid color");
  });

  it("removes nodes with their arrows; healing keeps a chain joined", () => {
    const cut = format(removeFlowNode(doc(), "place_order", "create"));
    expect(cut).not.toContain("create");
    const healed = format(removeFlowNode(doc(), "place_order", "create", { heal: true }));
    expect(healed).toContain('  pay -> charge @http : "POST /orders"\n  charge --> paid');
    // A decision has several ways out: nothing to heal.
    expect(format(removeFlowNodes(doc(), "place_order", ["paid", "idempotent"], { heal: true }))).not.toContain("paid");
  });

  it("adds, changes and removes arrows", () => {
    let r = addFlowEdge(doc(), "place_order", "failed", "pay", { arrow: "~>", type: "@http", label: "try again" });
    expect(format(r.doc)).toContain('  failed ~> pay @http : "try again"\n');
    let d = setFlowEdge(r.doc, "place_order", r.index, { arrow: "->", type: null, label: null, to: "create" });
    expect(format(d)).toContain("  failed -> create\n");
    d = removeFlowEdge(d, "place_order", r.index);
    expect(format(d)).toBe(SRC);
    expect(() => addFlowEdge(doc(), "place_order", "pay", "payment")).toThrow("is a group");
    expect(() => setFlowEdge(doc(), "place_order", 99, {})).toThrow("No arrow");
    r = addFlowEdge(doc(), "place_order", "pay", "pay");
    expect(r.doc.flows[0]!.edges[r.index]).toMatchObject({ from: "pay", to: "pay" });
  });

  it("renames and removes a group; its nodes stay", () => {
    let d = setFlowGroup(doc(), "place_order", "payment", { id: "pay_phase", name: "Paying" });
    expect(format(d)).toContain('  group pay_phase "Paying" {\n    step charge');
    d = removeFlowGroup(d, "place_order", "pay_phase");
    expect(format(d)).toContain("\n  step charge");
    expect(d.flows[0]!.nodes.some((n) => n.group)).toBe(false);
  });

  it("starts a flow from the connections among some components", () => {
    const r = addFlowFromConnections(doc(), { name: "From these" }, [["storefront"], ["checkout", "api"], ["stripe"], ["db"]]);
    const text = format(r.doc);
    expect(text).toContain(`flow from_these "From these" {
  start storefront "Storefront" in storefront
  step db "Orders DB" in db
  step api "API" in checkout.api
  step stripe "Stripe" in stripe

  storefront -> api @http
  api -> stripe @http
  stripe -> api @webhook
}`);
    expect(validate(r.doc)).toEqual([]);
  });
});
