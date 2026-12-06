import { describe, expect, it } from "vitest";
import { componentLink, formatLink, parseLink, type LinkState } from "../lib/deepLink";

describe("deep links", () => {
  const states: LinkState[] = [
    { focus: [] },
    { focus: [], view: "checkout" },
    { focus: ["web"], selected: { kind: "component", path: "web.editor" } },
    { focus: [], selected: { kind: "component", path: "api" }, trace: "down" },
    { focus: ["web"], selected: { kind: "connection", key: "web.editor -> convex.documents #1 &=" } },
  ];

  it("reads back what it wrote", () => {
    for (const state of states) expect(parseLink(formatLink(state))).toEqual(state);
  });

  it("has no hash at the document's front door", () => {
    expect(formatLink({ focus: [] })).toBe("");
  });

  it("writes readable hashes", () => {
    expect(formatLink({ focus: [], selected: { kind: "component", path: "api" }, trace: "down" })).toBe(
      "#c=api&trace=down",
    );
    expect(componentLink(["web", "editor"])).toBe("#in=web&c=web.editor");
  });

  it("ignores what it doesn't understand", () => {
    expect(parseLink("#trace=down")).toEqual({ focus: [] });
    expect(parseLink("#c=api&trace=sideways&x=1")).toEqual({
      focus: [],
      selected: { kind: "component", path: "api" },
    });
    expect(parseLink("")).toEqual({ focus: [] });
  });
});
