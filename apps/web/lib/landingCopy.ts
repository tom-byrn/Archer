/** The landing page's words, shared with the link preview (page metadata and OG image). */
export const HEADLINE = "Software architecture for your agents.";
export const LEDE =
  "Map your codebase with your AI agent, then explore and edit the architecture together on a live canvas.";
/** The link preview image's line under the headline. */
export const PREVIEW_LEDE = "Map your codebase with your agent and edit the diagram together.";
/**
 * How many tools the hosted MCP server has. Written out, because counting them
 * (`@archer/mcp/reference`) pulls the MCP SDK into the page's bundle;
 * test/landingCopy.test.ts fails when the server's count moves.
 */
export const MCP_TOOL_COUNT = 30;
