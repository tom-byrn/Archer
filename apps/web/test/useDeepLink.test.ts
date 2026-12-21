import { describe, expect, it } from "vitest";
import { connectionKey, parse } from "@archer/lang";
import { parseLink } from "../lib/deepLink";
import { linkReveal, resolveLink } from "../lib/useDeepLink";

const DOC = parse(`arch "Links" v0.2

component web {
  component editor
  plane ui "UI"
}
component api
plane backend "Backend"

web.editor -> api

flow checkout "Checkout" {
  step pay "Pay" in web.editor
  step charge "Charge" in api

  pay -> charge
}
`).doc;

const land = (hash: string) => resolveLink(DOC, parseLink(hash));

describe("resolveLink", () => {
  it("keeps a place the document has", () => {
    expect(land("#in=web&c=web.editor&trace=down")).toEqual({
      focus: ["web"],
      selected: { kind: "component", path: "web.editor" },
      trace: "down",
    });
    expect(land("#view=checkout")).toEqual({ view: "checkout", focus: [] });
    const key = connectionKey(DOC.connections[0]!);
    expect(land(`#conn=${encodeURIComponent(key)}`)).toEqual({
      focus: [],
      selected: { kind: "connection", key },
    });
  });

  it("opens a view without the canvas state beside it", () => {
    expect(land("#view=checkout&in=web&c=web.editor")).toEqual({ view: "checkout", focus: [] });
  });

  it("drops what the document doesn't have", () => {
    expect(land("#view=gone&c=api")).toEqual({ focus: [], selected: { kind: "component", path: "api" } });
    expect(land("#in=nowhere&c=web.editor")).toEqual({
      focus: [],
      selected: { kind: "component", path: "web.editor" },
    });
    expect(land("#c=ghost&trace=up")).toEqual({ focus: [] });
    expect(land("#conn=a%7C-%3E%7Cb%7C%7C")).toEqual({ focus: [] });
  });

  it("selects a plane but traces only from a component", () => {
    expect(land("#c=backend&trace=down")).toEqual({ focus: [], selected: { kind: "component", path: "backend" } });
    expect(land("#in=web&c=web.ui&trace=both")).toEqual({
      focus: ["web"],
      selected: { kind: "component", path: "web.ui" },
    });
  });

  it("opens no canvas for a plane or a path that isn't a component", () => {
    expect(land("#in=backend")).toEqual({ focus: [] });
  });
});

describe("linkReveal", () => {
  const shown = (hash: string) => linkReveal(DOC, land(hash)).sort();

  it("shows everything a trace lights, and what holds it", () => {
    expect(shown("#in=web&c=web.editor&trace=down")).toEqual(["api", "web", "web.editor"]);
  });

  it("shows a component on the canvas it's drawn on", () => {
    expect(shown("#in=web&c=web.editor")).toEqual(["web.editor"]);
    // Selected from the top level, it's inside `web`: nothing of its own to show there.
    expect(shown("#c=web.editor")).toEqual([]);
  });

  it("shows nothing for a view or a connection", () => {
    expect(shown("#view=checkout")).toEqual([]);
    expect(shown(`#conn=${encodeURIComponent(connectionKey(DOC.connections[0]!))}`)).toEqual([]);
  });
});
