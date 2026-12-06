/** The landing page's words, shared with the link preview (page metadata and OG image). */
export const HEADLINE = "Software architecture for your agents.";
export const LEDE =
  "Drag and drop your system architecture onto a canvas, or let your agent write Archer code to do it for you.";
/** The link preview image's line under the headline. */
export const PREVIEW_LEDE = "Ship code faster than you can read it, let your agents map it out.";
/**
 * How many tools the hosted MCP server has. Written out, because counting them
 * (`@archer/mcp/reference`) pulls the MCP SDK into the page's bundle;
 * test/landingCopy.test.ts fails when the server's count moves.
 */
export const MCP_TOOL_COUNT = 30;
