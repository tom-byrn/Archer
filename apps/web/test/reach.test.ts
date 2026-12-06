import { describe, expect, it } from "vitest";
import { connectionKey, parse, type ArchDoc } from "@archer/lang";
import { reach, reachCount, withHolders } from "../lib/reach";
import type { TraceDirection } from "../lib/deepLink";

const doc = (body: string): ArchDoc => parse(`arch "Reach" v0.2\n\n${body}`).doc;

const sorted = (s: Set<string>) => [...s].sort();
const found = (d: ArchDoc, path: string, direction: TraceDirection) => sorted(reach(d, path, direction).components);
/** The connections a trace lit, written back as `source arrow target`. */
const lit = (d: ArchDoc, path: string, direction: TraceDirection) => {
  const keys = reach(d, path, direction).connections;
  return d.connections
    .filter((c) => keys.has(connectionKey(c)))
    .map((c) => `${c.source.join(".")} ${c.arrow} ${c.target.join(".")}`)
    .sort();
};

const CHAIN = doc(`component web
component api
component db
component mail

web -> api
api -> db
api -> mail
`);

describe("reach", () => {
  it("follows the arrows downstream and against them upstream", () => {
    expect(found(CHAIN, "api", "down")).toEqual(["api", "db", "mail"]);
    expect(found(CHAIN, "api", "up")).toEqual(["api", "web"]);
    expect(found(CHAIN, "web", "down")).toEqual(["api", "db", "mail", "web"]);
    expect(found(CHAIN, "db", "down")).toEqual(["db"]);
  });

  it("lights the connections on the way and no others", () => {
    expect(lit(CHAIN, "api", "down")).toEqual(["api -> db", "api -> mail"]);
    expect(lit(CHAIN, "db", "up")).toEqual(["api -> db", "web -> api"]);
  });

  it("goes both ways as upstream plus downstream, not everything connected", () => {
    // `mail` hangs off `api`, but it neither reaches `db` nor is reached by it.
    expect(found(CHAIN, "db", "both")).toEqual(["api", "db", "web"]);
    expect(found(CHAIN, "api", "both")).toEqual(["api", "db", "mail", "web"]);
  });

  it("stops at a cycle", () => {
    const loop = doc(`component a
component b
component c
component d

a -> b
b -> c
c -> a
d -> a
`);
    expect(found(loop, "a", "down")).toEqual(["a", "b", "c"]);
    expect(lit(loop, "a", "down")).toEqual(["a -> b", "b -> c", "c -> a"]);
    expect(found(loop, "b", "up")).toEqual(["a", "b", "c", "d"]);
  });

  it("crosses <-> and -- either way", () => {
    const d = doc(`component a
component b
component c
component e

a <-> b
c -- a
e -> c
`);
    expect(found(d, "b", "down")).toEqual(["a", "b", "c"]);
    expect(found(d, "b", "up")).toEqual(["a", "b", "c", "e"]);
    expect(lit(d, "b", "down")).toEqual(["a <-> b", "c -- a"]);
  });

  const NESTED = doc(`component app
component orders {
  component api
  component checkout
  component tracker
  component db
}
component dispatch
component courier
component stripe

app -> orders
courier -> dispatch
courier -> orders.tracker
orders.api -> orders.checkout
orders.api -> orders.db
orders.checkout -> dispatch
orders.checkout -> stripe
orders.tracker -> orders.db
`);

  it("starts from a component and everything nested in it", () => {
    expect(found(NESTED, "orders", "down")).toEqual([
      "dispatch",
      "orders",
      "orders.api",
      "orders.checkout",
      "orders.db",
      "orders.tracker",
      "stripe",
    ]);
    expect(found(NESTED, "orders", "up")).toEqual(
      ["app", "courier", "orders", "orders.api", "orders.checkout", "orders.db", "orders.tracker"].sort(),
    );
  });

  it("reaches a whole component through a connection drawn to its box", () => {
    // `app -> orders` covers every part of orders, so their connections carry on.
    expect(found(NESTED, "app", "down")).toEqual([
      "app",
      "dispatch",
      "orders",
      "orders.api",
      "orders.checkout",
      "orders.db",
      "orders.tracker",
      "stripe",
    ]);
  });

  it("reaches only the part a connection is drawn to", () => {
    expect(found(NESTED, "courier", "down")).toEqual(["courier", "dispatch", "orders.db", "orders.tracker"]);
    expect(lit(NESTED, "courier", "down")).toEqual([
      "courier -> dispatch",
      "courier -> orders.tracker",
      "orders.tracker -> orders.db",
    ]);
  });

  it("lets a connection from a box cover its parts", () => {
    // Upstream of a part: `app -> orders` reaches every part of orders, this one included.
    expect(found(NESTED, "orders.db", "up")).toEqual([
      "app",
      "courier",
      "orders.api",
      "orders.db",
      "orders.tracker",
    ]);
    const boxed = doc(`component orders {
  component api
  component db
}
component audit

orders -> audit
orders.api -> orders.db
`);
    expect(found(boxed, "orders.db", "down")).toEqual(["audit", "orders.db"]);
    expect(lit(boxed, "orders.db", "down")).toEqual(["orders -> audit"]);
  });

  it("sees through planes: paths never name them", () => {
    const planes = doc(`component web
plane backend "Backend" {
  component api
  plane data "Data" {
    component db
  }
}

web -> api
api -> db
`);
    expect(found(planes, "web", "down")).toEqual(["api", "db", "web"]);
    expect(found(planes, "db", "up")).toEqual(["api", "db", "web"]);
    // A plane is no component: there's nothing to trace from it.
    expect(found(planes, "backend", "down")).toEqual([]);
  });

  it("finds nothing from a path that isn't a component", () => {
    expect(reach(CHAIN, "nope", "both")).toEqual({ components: new Set(), connections: new Set() });
  });
});

describe("reachCount", () => {
  it("counts what was found beyond the start, a component reached whole once", () => {
    const NESTED = doc(`component app
component orders {
  component api
  component db
}
component courier

app -> orders
courier -> orders.db
`);
    // orders and its two parts are one component found.
    expect(reachCount(reach(NESTED, "app", "down"), "app")).toBe(1);
    // Only orders.db is reached, not orders.
    expect(reachCount(reach(NESTED, "courier", "down"), "courier")).toBe(1);
    // The start's own parts aren't something it found.
    expect(reachCount(reach(NESTED, "orders", "down"), "orders")).toBe(0);
    expect(reachCount(reach(NESTED, "orders.db", "up"), "orders.db")).toBe(2);
  });
});

describe("withHolders", () => {
  it("lights each component and the components that hold it", () => {
    expect(sorted(withHolders(["orders.api.handler", "web"]))).toEqual([
      "orders",
      "orders.api",
      "orders.api.handler",
      "web",
    ]);
  });
});
