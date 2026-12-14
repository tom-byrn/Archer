import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/backend";
import { createLocalTools } from "../src/local";
import { EXAMPLE_STATE } from "../src/reference";
import { createFakeBackend } from "./fakeBackend";
import { seedExample } from "./seedExample";

// The in-process entry point the web app's assistant uses: the same handlers
// as /mcp, called directly, with the workspace pinned by the host.

process.env.ARCHER_SERVICE_SECRET ??= "test-service-secret";
const { user, team, project } = EXAMPLE_STATE;
const project_id = project.id;
const me = { userId: user, agentName: "Archer assistant", workspaceId: user };

let fake: ReturnType<typeof createFakeBackend>;
beforeEach(() => {
  fake = createFakeBackend();
  seedExample(fake);
  Object.assign(db, fake.db);
});

describe("createLocalTools", () => {
  it("lists every registered tool with a JSON schema", () => {
    const tools = createLocalTools().list();
    expect(tools).toHaveLength(30);
    const part = tools.find((t) => t.name === "update_part")!;
    expect(part.inputSchema).toMatchObject({ type: "object", required: expect.arrayContaining(["project_id", "source"]) });
    expect(Object.keys(part.inputSchema.properties as object)).toEqual(
      expect.arrayContaining(["project_id", "path", "view", "source", "version", "summary"]),
    );
    expect(tools.find((t) => t.name === "get_guide")!.inputSchema).toMatchObject({ type: "object" });
  });

  it("reads and writes through the validated path, attributed to the host's agent", async () => {
    const tools = createLocalTools();
    const outline = await tools.call("get_outline", { project_id }, me);
    expect(outline.isError, outline.text).toBe(false);
    expect(JSON.parse(outline.text).title).toBe(project.title);

    const part = JSON.parse((await tools.call("get_part", { project_id, path: "stripe" }, me)).text);
    const res = await tools.call(
      "update_part",
      { project_id, path: "stripe", version: part.version, source: part.source.replace('"Stripe"', '"Stripe Payments"'), summary: "Renamed Stripe" },
      me,
    );
    expect(res.isError, res.text).toBe(false);
    expect(JSON.parse(res.text).attributed_to).toBe("Archer assistant");
    expect(fake.state.projects.get(project_id)!.source).toContain('component stripe "Stripe Payments"');

    const broken = await tools.call("update_part", { project_id, path: "stripe", source: "component stripe\nstripe -> nowhere" }, me);
    expect(broken.isError).toBe(true);
    expect(broken.text).toMatch(/REJECTED/);
  });

  it("acts only in the pinned workspace, and only with the user's access to it", async () => {
    const tools = createLocalTools();
    // The project is in the personal workspace; pinned to the team it isn't found.
    const elsewhere = await tools.call("get_outline", { project_id }, { ...me, workspaceId: team.id });
    expect(elsewhere.isError).toBe(true);
    const stranger = await tools.call("get_outline", { project_id }, { ...me, workspaceId: "team_nobody" });
    expect(stranger.isError).toBe(true);
    expect(stranger.text).toMatch(/Not authorized/);
  });

  it("refuses bad arguments, unknown tools and missing identity", async () => {
    const tools = createLocalTools();
    const bad = await tools.call("get_outline", { project_id: 42 }, me);
    expect(bad).toMatchObject({ isError: true });
    expect(bad.text).toMatch(/Invalid arguments for get_outline: project_id/);
    expect(await tools.call("nope", {}, me)).toMatchObject({ isError: true, text: "Unknown tool: nope" });
    expect((await tools.call("get_outline", { project_id }, { ...me, userId: "" })).text).toMatch(/Not authenticated/);
  });
});
