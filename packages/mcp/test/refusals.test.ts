import { afterEach, describe, expect, it } from "vitest";
import { ConvexError } from "convex/values";
import { connectInProcess } from "../scripts/inProcess";
import { db } from "../src/backend";
import { createFakeBackend } from "./fakeBackend";

// A refusal meant for people (a ConvexError carrying a sentence, like the
// project limit's) reaches the agent as that sentence, not as Convex's
// "Server Error" wrapper around it.

process.env.ARCHER_SERVICE_SECRET ??= "test-service-secret";

const USER = "user_refusals1";
const FULL = "You've reached the limit of 15 projects. Delete one to make room for another.";

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

/** What ConvexHttpClient throws for a ConvexError: the server's message, with the data put back. */
const fromServer = (data: string) => {
  const e = new ConvexError<string>(`[CONVEX M(documents:create)] [Request ID: 1] Server Error\nUncaught ConvexError: ${data}`);
  e.data = data;
  return e;
};

describe("refusals", () => {
  it("create_project returns the sentence the backend refused with", async () => {
    const fake = createFakeBackend();
    Object.assign(db, fake.db, {
      createProject: async () => {
        throw fromServer(FULL);
      },
    });
    const mcp = await connectInProcess({ userId: USER, agentName: "Claude Code" });
    close = () => mcp.client.close();
    const res = await mcp.call("create_project", { source: 'arch "Shop" v0.2\n' });
    expect(res.isError).toBe(true);
    expect(res.text).toBe(FULL);
  });
});
