import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z, type ZodRawShape } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { registerArcherTools, type ArcherToolOptions } from "./server";

/** Who an in-process call acts for; the host has already authenticated them. */
export interface LocalAuth {
  /** Verified user id (Clerk `user_…`). */
  userId: string;
  /** Attribution in the document's history. */
  agentName: string;
  /** Pin every call to this workspace instead of the agent's preferred one. */
  workspaceId?: string;
}

export interface LocalTool {
  name: string;
  description: string;
  /** JSON Schema of the arguments, for an LLM's tool definitions. */
  inputSchema: Record<string, unknown>;
}

export interface LocalResult {
  isError: boolean;
  /** The tool's text content (JSON for most tools, SVG for render_project). */
  text: string;
}

type Handler = (args: unknown, extra: unknown) => Promise<{ content: { type: string; text?: string }[]; isError?: boolean }>;

interface Registered {
  tool: LocalTool;
  schema: z.ZodObject<ZodRawShape>;
  handler: Handler;
}

/**
 * Archer's MCP tools as plain async functions, for a host that runs its own
 * agent loop (the web app's in-app assistant). The same handlers as the hosted
 * /mcp route, registered through `registerArcherTools`, so every write takes
 * the same validated path and the same per-call identity — just without a
 * transport or client in between. The host must authenticate `auth` first.
 */
export function createLocalTools(options: ArcherToolOptions = {}) {
  const tools = new Map<string, Registered>();
  // registerArcherTools only needs registerTool/registerResource; collect them.
  const collector = {
    registerResource: () => undefined,
    registerTool: (name: string, config: { description?: string; inputSchema?: ZodRawShape }, handler: Handler) => {
      const schema = z.object(config.inputSchema ?? {});
      const json = zodToJsonSchema(schema, { $refStrategy: "none" }) as Record<string, unknown>;
      delete json.$schema;
      tools.set(name, { tool: { name, description: config.description ?? "", inputSchema: json }, schema, handler });
    },
  };
  registerArcherTools(collector as unknown as McpServer, options);

  return {
    /** Every registered tool's name, description and argument schema. */
    list: (): LocalTool[] => [...tools.values()].map((t) => t.tool),
    get: (name: string): LocalTool | undefined => tools.get(name)?.tool,
    async call(name: string, args: Record<string, unknown>, auth: LocalAuth, signal?: AbortSignal): Promise<LocalResult> {
      const t = tools.get(name);
      if (!t) return { isError: true, text: `Unknown tool: ${name}` };
      const parsed = t.schema.safeParse(args ?? {});
      if (!parsed.success)
        return {
          isError: true,
          text: `Invalid arguments for ${name}: ${parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ")}`,
        };
      // The shape the SDK hands a tool as `extra`; `wrap` reads the identity from it.
      const extra = {
        signal: signal ?? new AbortController().signal,
        authInfo: {
          token: "",
          clientId: "archer-web",
          scopes: [],
          extra: { userId: auth.userId, agentName: auth.agentName, workspaceId: auth.workspaceId },
        },
      };
      const res = await t.handler(parsed.data, extra);
      return { isError: res.isError === true, text: res.content.map((c) => c.text ?? "").join("") };
    },
  };
}

export type LocalTools = ReturnType<typeof createLocalTools>;
