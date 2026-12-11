import { auth } from "@clerk/nextjs/server";
import Anthropic from "@anthropic-ai/sdk";
import { createLocalTools } from "@archer/mcp/local";
import { LOGOS } from "@archer/catalog/logos";
import { encodeEvent, parseAgentRequest, type AgentEvent } from "@/lib/agent/protocol";
import type { AgentToolHost } from "@/lib/agent/tools";
import { agentConfigured, runAgent } from "@/lib/server/agent";
import { renderArchSvg } from "@/lib/svg";
import { renderViewSvg } from "@/lib/viewSvg";

/**
 * POST /api/agent — the editor's assistant panel (components/agent).
 * Body: AgentRequest (lib/agent/protocol.ts). Streams NDJSON AgentEvents.
 *
 * Auth is the signed-in Clerk session. Tools reach Convex the way /mcp's do:
 * with the server-only service credential for this user, pinned to the
 * document's workspace, so Convex's requireWorkspace enforces their role
 * (viewers can read but not save). The model only ever sees the open
 * document; see lib/agent/tools.ts.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Shown in the document's history next to each edit. */
const AGENT_NAME = "Archer assistant";

const renderSvg = (source: string, theme: "light" | "dark", view?: string) =>
  view !== undefined ? renderViewSvg(source, view, { theme, logos: LOGOS }) : renderArchSvg(source, { theme, logos: LOGOS });

const tools = createLocalTools({ renderSvg });

const refuse = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(req: Request): Promise<Response> {
  const { userId } = await auth();
  if (!userId) return refuse(401, "Sign in to use the assistant.");
  if (!agentConfigured())
    return refuse(503, "The assistant isn't set up on this server: ANTHROPIC_API_KEY is not set. See docs/assistant.md.");
  if (!process.env.ARCHER_SERVICE_SECRET) return refuse(503, "The assistant isn't set up on this server: ARCHER_SERVICE_SECRET is not set.");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return refuse(400, "Expected a JSON object body.");
  }
  const parsed = parseAgentRequest(body);
  if (typeof parsed === "string") return refuse(400, parsed);

  const identity = { userId, agentName: AGENT_NAME, workspaceId: parsed.workspaceId };
  const host: AgentToolHost = {
    call: (name, args) => tools.call(name, args, identity, req.signal),
    describe: (name) => tools.get(name),
    renderSvg,
  };

  // Check access before streaming, so a refusal is a plain status code.
  const opened = await host.call("get_project", { project_id: parsed.documentId });
  if (opened.isError) return refuse(403, `Can't open this document: ${opened.text}`);
  const title = (JSON.parse(opened.text) as { title: string }).title;

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => {
        try {
          controller.enqueue(encoder.encode(encodeEvent(e)));
        } catch {
          // The client went away.
        }
      };
      try {
        await runAgent({ client, req: parsed, title, host, emit, signal: req.signal });
        emit({ type: "done" });
      } catch (e) {
        if (!req.signal.aborted) emit({ type: "error", message: errorMessage(e) });
      } finally {
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}

function errorMessage(e: unknown): string {
  if (e instanceof Anthropic.APIError) {
    if (e.status === 401) return "The assistant's API key was rejected.";
    if (e.status === 429) return "The assistant is busy (rate limited). Try again in a moment.";
    if (e.status === 529 || (e.status ?? 0) >= 500) return "The model is unavailable right now. Try again in a moment.";
    return `The model refused the request (${e.status ?? "error"}).`;
  }
  return "Something went wrong while answering.";
}
