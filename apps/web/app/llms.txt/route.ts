import { SKILL_PATH, skillInstallCommand } from "@/lib/agentSkill";
import { SITE_URL } from "@/lib/site";

// /llms.txt (llmstxt.org): what Archer is, and the pages an agent reads to
// work with it. Plain text, prerendered.
export const dynamic = "force-static";

const BODY = `# Archer

> Archer is an architecture canvas for people and their coding agents: every diagram is an \`.arch\` file, a strict text language that compiles to and from the canvas. Agents read and write documents stored in Archer through its MCP server, and keep \`.arch\` files stored in a repository true to the code with the \`archer\` CLI.

## Docs

- [Language specification](${SITE_URL}/language): the \`.arch\` language, from components and connections to views and validation codes. \`npx archerctl guide\` prints it as markdown.
- [Worked examples](${SITE_URL}/language/examples): canonical documents, each showing a part of the language, up to whole products.
- [MCP server](${SITE_URL}/docs/mcp): connect an agent to \`${SITE_URL}/mcp\` (OAuth sign-in in the browser, no keys), and every tool.
- [CLI](${SITE_URL}/docs/cli): \`archer check\` and \`archer fmt\` for files in a repository (no sign-in), \`push\` and \`pull\` to sync a file with a project. Run it with \`npx archerctl\`.

## Agent skill

- [Archer skill](${SITE_URL}${SKILL_PATH}): teaches a coding agent to keep a repository's \`.arch\` file true to the code. Install it with \`${skillInstallCommand(SITE_URL)}\`.
`;

export function GET(): Response {
  return new Response(BODY, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
