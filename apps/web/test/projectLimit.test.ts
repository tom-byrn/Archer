// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

// The project limit, through the real Convex functions on convex-test's
// in-memory backend: 15 projects per account (the owner of the workspace a
// project is made in), none for the admin.

const modules = {
  // convex-test finds the functions' folder by where `_generated` is.
  "../convex/_generated/api.js": () => import("../convex/_generated/api.js"),
  "../convex/documents.ts": () => import("../convex/documents"),
  "../convex/repoSync.ts": () => import("../convex/repoSync"),
  "../convex/workspaces.ts": () => import("../convex/workspaces"),
};

const FULL = "You've reached the limit of 15 projects. Delete one to make room for another.";
const OWNER_FULL = "This workspace's owner has reached the limit of 15 projects.";
const ADMINS = ["user_3KmOl9rnDtBhEFUE5ogtIvI9I3V", "user_3JdmUcTbtrd9YCeFW4WGsMd4xtl"];
const ALICE = "user_alice";
const BOB = "user_bob";
const SOURCE = 'arch "Untitled" v0.2\n';

afterEach(() => {
  vi.unstubAllEnvs();
});

function setup() {
  const t = convexTest(schema, modules);
  const as = (userId: string, email = `${userId}@example.com`) => {
    const user = t.withIdentity({ subject: userId, email });
    const create = (workspaceId: string, title = "Project") =>
      user.mutation(api.documents.create, { workspaceId, title, source: SOURCE });
    const fill = async (workspaceId: string, n: number) => {
      for (let i = 0; i < n; i++) await create(workspaceId, `Project ${i + 1}`);
    };
    const quota = (workspaceId: string) => user.query(api.documents.quota, { workspaceId });
    const list = (workspaceId: string) => user.query(api.documents.list, { workspaceId });
    return { user, create, fill, quota, list };
  };
  return { t, as };
}

/** The rejection `p` settles with, or a failure when it succeeds. */
async function refusal(p: Promise<unknown>): Promise<unknown> {
  return p.then(
    () => expect.fail("expected the call to be refused"),
    (e: unknown) => e,
  );
}

async function expectRefused(p: Promise<unknown>, message: string) {
  const e = await refusal(p);
  expect(e).toBeInstanceOf(ConvexError);
  expect((e as ConvexError<string>).data).toBe(message);
}

describe("project limit", () => {
  it("lets an account create 15 projects and refuses the 16th", async () => {
    const alice = setup().as(ALICE);
    await alice.fill(ALICE, 15);
    await expectRefused(alice.create(ALICE), FULL);
    expect(await alice.list(ALICE)).toHaveLength(15);
  });

  it("frees a slot when a project is deleted", async () => {
    const alice = setup().as(ALICE);
    await alice.fill(ALICE, 15);
    const [first] = await alice.list(ALICE);
    await alice.user.mutation(api.documents.remove, { id: first!._id, workspaceId: ALICE });
    await alice.create(ALICE);
    await expectRefused(alice.create(ALICE), FULL);
  });

  it("counts projects in team workspaces the account owns toward the same 15", async () => {
    const alice = setup().as(ALICE);
    const team = await alice.user.mutation(api.workspaces.create, { name: "Team" });
    const other = await alice.user.mutation(api.workspaces.create, { name: "Other team" });
    await alice.fill(ALICE, 8);
    await alice.fill(team, 4);
    await alice.fill(other, 3);
    await expectRefused(alice.create(ALICE), FULL);
    await expectRefused(alice.create(team), FULL);
    await expectRefused(alice.create(other), FULL);
  });

  it("charges an editor's projects to the workspace's owner", async () => {
    const { as } = setup();
    const alice = as(ALICE);
    const bob = as(BOB);
    const team = await alice.user.mutation(api.workspaces.create, { name: "Team" });
    await alice.user.mutation(api.workspaces.invite, { workspaceId: team, email: `${BOB}@example.com`, role: "editor" });
    await alice.fill(ALICE, 14);
    await bob.create(team);
    await expectRefused(alice.create(ALICE), FULL);
    await expectRefused(bob.create(team), OWNER_FULL);
    await bob.create(BOB);
    expect(await bob.list(BOB)).toHaveLength(1);
  });

  it("keeps an account's projects over the limit, and refuses more", async () => {
    const { t, as } = setup();
    const alice = as(ALICE);
    await t.run(async (ctx) => {
      for (let i = 0; i < 20; i++)
        await ctx.db.insert("documents", { workspaceId: ALICE, title: `Old ${i}`, source: SOURCE, updatedAt: i });
    });
    expect(await alice.list(ALICE)).toHaveLength(20);
    expect(await alice.quota(ALICE)).toEqual({ limit: 15, used: 15, blocked: FULL });
    await expectRefused(alice.create(ALICE), FULL);
  });

  it.each(ADMINS)("has no limit for the admin (%s)", async (admin) => {
    const { as } = setup();
    const me = as(admin);
    await me.fill(admin, 16);
    expect(await me.list(admin)).toHaveLength(16);
    expect(await me.quota(admin)).toBeNull();
  });

  it("refuses a GitHub import at the limit", async () => {
    const secret = "s".repeat(32);
    vi.stubEnv("ARCHER_SERVICE_SECRET", secret);
    const { t, as } = setup();
    const alice = as(ALICE);
    const importFile = (path: string) =>
      t.mutation(api.repoSync.create, {
        workspaceId: ALICE,
        apiKey: `svc_${secret}.${ALICE}`,
        title: "Imported",
        source: SOURCE,
        file: { owner: "acme", name: "shop", branch: "main", path },
      });
    await alice.fill(ALICE, 14);
    await importFile("architecture.arch");
    await expectRefused(importFile("docs/system.arch"), FULL);
    expect(await alice.list(ALICE)).toHaveLength(15);
  });
});

describe("documents.quota", () => {
  it("reports what the account has used, and blocks at the limit", async () => {
    const { as } = setup();
    const alice = as(ALICE);
    const bob = as(BOB);
    const team = await alice.user.mutation(api.workspaces.create, { name: "Team" });
    await alice.user.mutation(api.workspaces.invite, { workspaceId: team, email: `${BOB}@example.com`, role: "editor" });
    expect(await alice.quota(ALICE)).toEqual({ limit: 15, used: 0, blocked: null });
    await alice.fill(ALICE, 2);
    await alice.fill(team, 1);
    expect(await alice.quota(ALICE)).toEqual({ limit: 15, used: 3, blocked: null });
    expect(await bob.quota(team)).toEqual({ limit: 15, used: 3, blocked: null });
    await alice.fill(team, 12);
    expect(await alice.quota(ALICE)).toEqual({ limit: 15, used: 15, blocked: FULL });
    expect(await alice.quota(team)).toEqual({ limit: 15, used: 15, blocked: FULL });
    expect(await bob.quota(team)).toEqual({ limit: 15, used: 15, blocked: OWNER_FULL });
    expect(await bob.quota(BOB)).toEqual({ limit: 15, used: 0, blocked: null });
  });
});
