import { describe, expect, it } from "vitest";
import { EXAMPLES } from "@archer/mcp/examples";
import { componentPaths, parse } from "@archer/lang";
import { applyEvent, messageText, type ChatMessage } from "@/components/agent/useAgentChat";
import { drainEvents, encodeEvent, parseAgentRequest, parseEmbed, parseEvent, type Embed } from "@/lib/agent/protocol";
import { ARCHER_TOOLS, componentCard, diffEmbed, dispatchTool, toolDefinitions, type AgentToolHost } from "@/lib/agent/tools";

// The in-app assistant: its tool dispatch (lib/agent/tools.ts) and its wire
// contract (lib/agent/protocol.ts). The tools behind it are tested in
// packages/mcp/test/local.test.ts.

const SOURCE = EXAMPLES.find((e) => parse(e.source).doc.components.length >= 2 && parse(e.source).doc.sequences.length > 0)!.source;
const DOC = parse(SOURCE).doc;
const FIRST = [...componentPaths(DOC)][0]!;
const VIEW = DOC.sequences[0]!.id;

/** A host over one in-memory document; records every call it gets. */
function fakeHost(opts: { source?: string; writeTo?: string; failWith?: string } = {}) {
  let source = opts.source ?? SOURCE;
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const host: AgentToolHost = {
    async call(name, args) {
      calls.push({ name, args });
      if (opts.failWith) return { isError: true, text: opts.failWith };
      if (name === "get_project") return { isError: false, text: JSON.stringify({ title: DOC.title, source }) };
      if (name === "update_part" || name === "update_project") {
        source = opts.writeTo ?? source;
        return { isError: false, text: JSON.stringify({ saved: true }) };
      }
      return { isError: false, text: JSON.stringify({ ok: name }) };
    },
    describe: (name) =>
      (ARCHER_TOOLS as readonly string[]).includes(name)
        ? {
            description: `${name} docs`,
            inputSchema: { type: "object", properties: { project_id: { type: "string" }, path: { type: "string" } }, required: ["project_id"] },
          }
        : undefined,
    renderSvg: (_s, theme, view) => `<svg data-theme="${theme}" data-view="${view ?? ""}"/>`,
  };
  return { host, calls };
}

describe("assistant tools", () => {
  it("offers the Archer tools without project_id, plus the embed tools", () => {
    const defs = toolDefinitions(fakeHost().host);
    expect(defs.map((d) => d.name)).toEqual([...ARCHER_TOOLS, "show_diagram", "show_component"]);
    for (const d of defs) {
      expect(d.input_schema.type).toBe("object");
      expect(Object.keys((d.input_schema.properties as object) ?? {})).not.toContain("project_id");
      expect((d.input_schema.required as string[] | undefined) ?? []).not.toContain("project_id");
    }
    // Nothing that creates, deletes or leaves the document.
    for (const n of ["create_project", "delete_project", "use_workspace", "list_projects", "link_repository"])
      expect(defs.map((d) => d.name)).not.toContain(n);
  });

  it("pins every call to the open document, whatever the model passes", async () => {
    const { host, calls } = fakeHost();
    await dispatchTool(host, "doc_open", "get_part", { project_id: "doc_other", path: FIRST });
    await dispatchTool(host, "doc_open", "show_component", { path: FIRST, project_id: "doc_other" });
    expect(calls.length).toBeGreaterThan(1);
    for (const c of calls) expect(c.args.project_id).toBe("doc_open");
  });

  it("refuses tools outside the allowed set", async () => {
    const { host, calls } = fakeHost();
    const out = await dispatchTool(host, "doc_open", "delete_project", {});
    expect(out.result).toEqual({ isError: true, text: "Unknown tool: delete_project" });
    expect(calls).toEqual([]);
  });

  it("follows a saved write with a diff embed and the new document", async () => {
    const next = SOURCE.replace(/\n*$/, "\n\ncomponent brand_new_cache \"Cache\"\n");
    expect(parse(next).doc.components.length).toBe(DOC.components.length + 1);
    const { host } = fakeHost({ writeTo: next });
    const out = await dispatchTool(host, "doc_open", "update_part", { path: "brand_new_cache", source: "…", summary: "Added a cache" });
    expect(out.result.isError).toBe(false);
    expect(out.document).toBe(next);
    expect(out.label).toBe("Updated brand_new_cache");
    expect(out.embeds).toEqual([
      expect.objectContaining({
        kind: "diff",
        summary: "Added a cache",
        counts: "+1 component",
        changes: [{ kind: "added", what: "component", label: "brand_new_cache", path: "brand_new_cache" }],
      }),
    ]);
  });

  it("passes a rejected write back to the model, with no embed", async () => {
    const { host } = fakeHost({ failWith: "REJECTED — nothing was saved." });
    const out = await dispatchTool(host, "doc_open", "update_part", { path: FIRST, source: "x" });
    expect(out.result.isError).toBe(true);
    expect(out.embeds).toEqual([]);
    expect(out.document).toBeUndefined();
  });

  it("draws diagrams of the architecture and of views, in both themes", async () => {
    const { host } = fakeHost();
    const arch = await dispatchTool(host, "doc_open", "show_diagram", {});
    expect(arch.embeds[0]).toMatchObject({ kind: "diagram", title: DOC.title, svg: { light: expect.stringContaining('data-theme="light"'), dark: expect.stringContaining('data-theme="dark"') } });
    const view = await dispatchTool(host, "doc_open", "show_diagram", { view: VIEW, title: "Checkout" });
    expect(view.embeds[0]).toMatchObject({ kind: "diagram", view: VIEW, title: "Checkout" });
    const missing = await dispatchTool(host, "doc_open", "show_diagram", { view: "nope" });
    expect(missing.result.isError).toBe(true);
    expect(missing.result.text).toMatch(/No view 'nope'/);
  });

  it("shows component cards for real paths only", async () => {
    const { host } = fakeHost();
    const out = await dispatchTool(host, "doc_open", "show_component", { path: FIRST });
    expect(out.embeds[0]).toEqual(componentCard(DOC, FIRST));
    expect(out.embeds[0]).toMatchObject({ kind: "component", path: FIRST });
    const bad = await dispatchTool(host, "doc_open", "show_component", { path: "no.such.thing" });
    expect(bad.result.isError).toBe(true);
    expect(bad.embeds).toEqual([]);
  });

  it("has no diff for an unchanged document", () => {
    expect(diffEmbed(SOURCE, SOURCE, "x")).toBeNull();
  });
});

describe("assistant protocol", () => {
  const embeds: Embed[] = [
    { kind: "diagram", title: "Shop", svg: { light: "<svg/>", dark: "<svg/>" } },
    { kind: "diagram", title: "Checkout", view: "checkout", svg: { light: "<svg/>", dark: "<svg/>" } },
    { kind: "component", path: "api", name: "API", type: "service", children: 2, connections: 3 },
    { kind: "diff", summary: "Added a cache", counts: "+1 component", changes: [{ kind: "added", what: "component", label: "cache", path: "cache" }] },
  ];

  it("round-trips every embed through an event line", () => {
    for (const embed of embeds) expect(parseEvent(encodeEvent({ type: "embed", embed }))).toEqual({ type: "embed", embed });
  });

  it("rejects malformed embeds rather than guessing", () => {
    expect(parseEmbed({ kind: "diagram", title: "x", svg: "<svg/>" })).toBeNull();
    expect(parseEmbed({ kind: "component", path: "", name: "x", children: 0, connections: 0 })).toBeNull();
    expect(parseEmbed({ kind: "component", path: "a", name: "x", children: -1, connections: 0 })).toBeNull();
    expect(parseEmbed({ kind: "diff", summary: "s", counts: "c", changes: [{ kind: "moved", what: "component", label: "a" }] })).toBeNull();
    expect(parseEmbed({ kind: "html", html: "<script>" })).toBeNull();
    expect(parseEmbed("diagram")).toBeNull();
  });

  it("keeps only known fields", () => {
    expect(parseEmbed({ kind: "component", path: "a", name: "A", children: 0, connections: 1, onclick: "x" })).toEqual({
      kind: "component",
      path: "a",
      name: "A",
      children: 0,
      connections: 1,
    });
  });

  it("splits a stream into events, holding back a partial line", () => {
    const a = encodeEvent({ type: "text", delta: "Hel" });
    const b = encodeEvent({ type: "done" });
    const first = drainEvents(a + b.slice(0, 5));
    expect(first.events).toEqual([{ type: "text", delta: "Hel" }]);
    const second = drainEvents(first.rest + b.slice(5) + "not json\n");
    expect(second).toEqual({ events: [{ type: "done" }], rest: "" });
  });

  it("validates requests", () => {
    const ok = { workspaceId: "w", documentId: "d", messages: [{ role: "user", text: "hi" }] };
    expect(parseAgentRequest(ok)).toEqual({ ...ok, context: {} });
    expect(parseAgentRequest({ ...ok, documentId: "" })).toMatch(/documentId/);
    expect(parseAgentRequest({ ...ok, messages: [{ role: "assistant", text: "hi" }] })).toMatch(/start and end/);
    expect(parseAgentRequest({ ...ok, messages: [{ role: "system", text: "hi" }] })).toMatch(/role/);
    expect(parseAgentRequest({ ...ok, messages: [{ role: "user", text: "x".repeat(9000) }] })).toMatch(/limited/);
    // Consecutive turns from one side merge; empty ones drop.
    const merged = parseAgentRequest({
      ...ok,
      messages: [
        { role: "user", text: "a" },
        { role: "assistant", text: "" },
        { role: "user", text: "b" },
      ],
      context: { view: "checkout", selection: 42 },
    });
    expect(merged).toEqual({ workspaceId: "w", documentId: "d", messages: [{ role: "user", text: "a\n\nb" }], context: { view: "checkout" } });
  });

  it("folds events into the reply in arrival order", () => {
    let m: ChatMessage = { id: "r", role: "assistant", parts: [], pending: true };
    for (const e of [
      { type: "text", delta: "Adding " },
      { type: "text", delta: "a cache." },
      { type: "tool", id: "t1", name: "update_part", status: "running", label: "update_part" },
      { type: "tool", id: "t1", name: "update_part", status: "ok", label: "Updated cache" },
      { type: "embed", embed: embeds[3]! },
      { type: "done" },
    ] as const)
      m = applyEvent(m, e);
    expect(m.pending).toBe(false);
    expect(m.parts.map((p) => p.kind)).toEqual(["text", "tool", "embed"]);
    expect(m.parts[1]).toMatchObject({ tool: { status: "ok", label: "Updated cache" } });
    expect(messageText(m)).toBe("Adding a cache.\n[Edited: Added a cache]");
  });
});
