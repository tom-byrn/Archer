import { describe, expect, it } from "vitest";
import { describeServer } from "@archer/mcp/reference";
import { MCP_TOOL_COUNT } from "../lib/landingCopy";

describe("landing copy", () => {
  it("counts the MCP tools the server registers", async () => {
    expect(MCP_TOOL_COUNT).toBe((await describeServer()).tools.length);
  });
});
