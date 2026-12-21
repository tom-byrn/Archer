import { describe, expect, it } from "vitest";
import { parse } from "@archer/lang";
import { flowBounds, flowNodeSize, groupBoxes, layoutFlow, routeFlow, FLOW_CELL } from "../lib/flowLayout";

const SRC = `arch "Online Store" v0.2

component storefront "Storefront"

component checkout "Checkout" {
  component api "API"
}

component stripe "Stripe"

component db "Orders DB"

component email "Email"

checkout -> db @sql
checkout.api -> email
checkout.api -> stripe @http
storefront -> checkout.api @http

flow place_order "Place an order" {
  start pay "Shopper clicks Pay" in storefront
  step create "Create the order" in checkout.api
  group payment "Payment" {
    step charge "Charge the card" in stripe {
      desc "Idempotent on the order id."
    }
    decision paid "Paid?" in checkout.api
    state awaiting "Awaiting the bank" in db
  }
  step receipt "Send the receipt" in email
  end placed "Order placed" in storefront
  end failed "Checkout failed" in storefront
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
  create -> create : "retry"
}
`;

const flow = () => parse(SRC).doc.flows[0]!;
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("flow layout", () => {
  it("sizes every kind on the grid", () => {
    for (const n of flow().nodes) {
      const s = flowNodeSize(n);
      expect(s.w % FLOW_CELL).toBe(0);
      expect(s.h % FLOW_CELL).toBe(0);
    }
  });

  it("arranges a flow top to bottom from its start, nothing overlapping", () => {
    const f = flow();
    const { boxes, groups } = layoutFlow(f);
    expect(boxes.size).toBe(f.nodes.length);
    const list = [...boxes.values()];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) expect(overlap(list[i]!, list[j]!)).toBe(false);
    const y = (id: string) => boxes.get(id)!.y;
    const mid = (id: string) => boxes.get(id)!.x + boxes.get(id)!.w / 2;
    expect(y("pay")).toBeLessThan(y("create"));
    expect(y("create")).toBeLessThan(y("charge"));
    expect(y("charge")).toBeLessThan(y("paid"));
    expect(y("paid")).toBeLessThan(y("receipt"));
    expect(y("receipt")).toBeLessThan(y("placed"));
    // Each node's first arrow carries straight on below it; the others branch to the right.
    expect(new Set(["pay", "create", "charge", "paid", "awaiting"].map(mid)).size).toBe(1);
    expect(mid("receipt")).toBeGreaterThan(mid("paid"));
    expect(mid("failed")).toBeGreaterThan(mid("receipt"));
    // A note sits beside what it is tied to.
    expect(y("idempotent")).toBe(y("charge"));
    expect(boxes.get("idempotent")!.x).toBeGreaterThan(boxes.get("charge")!.x);
    for (const b of list) {
      expect(b.x % FLOW_CELL).toBe(0);
      expect(b.y % FLOW_CELL).toBe(0);
    }
    // The group wraps its members and nothing else.
    expect(groups.map((g) => g.id)).toEqual(["payment"]);
    const g = groups[0]!.box;
    for (const n of f.nodes) expect(overlap(g, boxes.get(n.id)!)).toBe(n.group === "payment");
  });

  it("keeps placed nodes and puts a new one below what leads to it", () => {
    const f = flow();
    const auto = layoutFlow(f).boxes;
    const placed = new Map(
      f.nodes.filter((n) => n.id !== "receipt").map((n) => [n.id, [auto.get(n.id)!.x / FLOW_CELL + 3, auto.get(n.id)!.y / FLOW_CELL] as const]),
    );
    const { boxes } = layoutFlow(f, placed);
    expect(boxes.get("pay")!.x).toBe(auto.get("pay")!.x + 3 * FLOW_CELL);
    const r = boxes.get("receipt")!;
    expect(r.y).toBeGreaterThan(boxes.get("paid")!.y);
    for (const [id, b] of boxes) if (id !== "receipt") expect(overlap(r, b)).toBe(false);
  });

  it("routes every arrow at right angles, clear of the other boxes", () => {
    const f = flow();
    const layout = layoutFlow(f);
    const routes = routeFlow(f, layout.boxes);
    expect(routes.map((r) => r.index)).toEqual(f.edges.map((_, i) => i));
    for (const r of routes) {
      const e = f.edges[r.index]!;
      expect(r.d.startsWith("M")).toBe(true);
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [r.points[i - 1]!, r.points[i]!];
        expect(a[0] === b[0] || a[1] === b[1]).toBe(true);
      }
      expect(r.head === null).toBe(e.arrow === "--");
      expect(r.chip === null).toBe(!e.type && !e.label && e.arrow !== "~>");
      if (e.from === e.to || e.arrow === "--") continue;
      for (const [id, b] of layout.boxes) {
        if (id === e.from || id === e.to) continue;
        for (let i = 1; i < r.points.length; i++) {
          const [p, q] = [r.points[i - 1]!, r.points[i]!];
          const seg = { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(p[0] - q[0]) || 1, h: Math.abs(p[1] - q[1]) || 1 };
          expect(overlap(seg, b), `${e.from} -> ${e.to} crosses ${id}`).toBe(false);
        }
      }
    }
    const bounds = flowBounds(layout, routes);
    for (const b of layout.boxes.values()) {
      expect(b.x).toBeGreaterThanOrEqual(bounds.x);
      expect(b.x + b.w).toBeLessThanOrEqual(bounds.x + bounds.w);
    }
  });

  it("follows the boxes as they move", () => {
    const f = flow();
    const boxes = new Map(layoutFlow(f).boxes);
    const b = boxes.get("charge")!;
    boxes.set("charge", { ...b, x: b.x + 800 });
    expect(groupBoxes(f, boxes)[0]!.box.w).toBeGreaterThan(800);
    expect(routeFlow(f, boxes)).toHaveLength(f.edges.length);
  });
});
