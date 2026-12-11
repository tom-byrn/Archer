// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = {
  "../convex/_generated/api.js": () => import("../convex/_generated/api.js"),
  "../convex/documents.ts": () => import("../convex/documents"),
  "../convex/revisions.ts": () => import("../convex/revisions"),
};

const ALICE = "user_alice";

// A never-reviewed document's baseline is its newest user revision, else its oldest.
describe("revisions.baseline without a review mark", () => {
  const setup = async (authors: ("user" | "agent")[]) => {
    const t = convexTest(schema, modules);
    const user = t.withIdentity({ subject: ALICE, email: "a@example.com" });
    const id = await user.mutation(api.documents.create, {
      workspaceId: ALICE,
      title: "Doc",
      source: "arch \"Doc\" v0.2\n",
    });
    await t.run(async (ctx) => {
      for (const r of await ctx.db.query("revisions").collect()) await ctx.db.delete(r._id);
      await ctx.db.patch(id, { seenRevisionAt: undefined });
      for (const [i, kind] of authors.entries())
        await ctx.db.insert("revisions", {
          workspaceId: ALICE,
          documentId: id,
          source: `rev ${i}`,
          title: "Doc",
          createdAt: 1000 + i,
          author: kind === "user" ? { kind: "user" } : { kind: "agent", name: "a" },
        });
    });
    return user.query(api.revisions.baseline, { documentId: id, workspaceId: ALICE });
  };

  it("is the newest user revision", async () => {
    expect((await setup(["agent", "user", "agent", "user", "agent"]))?.source).toBe("rev 3");
  });

  it("is the oldest revision when no user ever saved", async () => {
    expect((await setup(["agent", "agent", "agent"]))?.source).toBe("rev 0");
  });
});
