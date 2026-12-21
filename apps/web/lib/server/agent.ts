import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { GUIDE } from "@archer/mcp/guide";
import type { AgentEvent, AgentRequest } from "@/lib/agent/protocol";
import { dispatchTool, labelFor, toolDefinitions, type AgentToolHost } from "@/lib/agent/tools";

/**
 * The in-app assistant's agent loop: stream Claude's reply, run the tools it
 * asks for (lib/agent/tools.ts), feed the results back, until it stops.
 * The route (app/api/agent) authenticates and builds the tool host.
 */

/** Overridable with ANTHROPIC_MODEL. */
export const DEFAULT_MODEL = "claude-sonnet-5-5";
const MAX_ROUNDS = 12;
const MAX_TOKENS = 8192;

export const agentConfigured = (): boolean => Boolean(process.env.ANTHROPIC_API_KEY?.trim());

const INSTRUCTIONS = `You are the Archer assistant, built into the Archer editor. The user is looking at one architecture document on the canvas and chatting with you in a side panel. Every tool acts on that document only; you never pass a project id.

- Answer questions about the architecture by reading it (get_outline first on anything large, then get_part).
- To change it, edit with update_part (preferred: one component or view at a time, passing the version from get_part) or update_project for sweeping rewrites. Always pass a short \`summary\`. Writes are validated; if one is rejected, read the errors, fix the part and retry. The canvas updates live when a write saves, and the chat shows the user a summary of what changed, so don't repeat the diff in prose.
- Illustrate with show_diagram (the architecture, or a view by id) and show_component (a card the user can click to select that component). Prefer these over describing a diagram in words; don't paste SVG or long source into replies.
- Reply in concise Markdown. Ask before deleting things the user didn't mention, or rewriting most of the document.
- The language guide below is the reference for the .arch language and the tools. Ignore its instructions about choosing projects or workspaces: here the document is already chosen.`;

export function systemPrompt(req: AgentRequest, title: string): Anthropic.TextBlockParam[] {
  const ctx = [
    `Document: "${title}".`,
    req.context?.view ? `The user has the view "${req.context.view}" open.` : "The user is on the architecture canvas.",
    req.context?.selection ? `Selected on the canvas: ${req.context.selection}.` : "Nothing is selected.",
  ].join(" ");
  return [
    // The large, unchanging part first, cached across turns and users.
    { type: "text", text: `${INSTRUCTIONS}\n\n${GUIDE}`, cache_control: { type: "ephemeral" } },
    { type: "text", text: ctx },
  ];
}

export async function runAgent(opts: {
  client: Anthropic;
  model?: string;
  req: AgentRequest;
  title: string;
  host: AgentToolHost;
  emit: (e: AgentEvent) => void;
  signal: AbortSignal;
}): Promise<void> {
  const { client, req, host, emit, signal } = opts;
  const tools = toolDefinitions(host) as Anthropic.Tool[];
  const messages: Anthropic.MessageParam[] = req.messages.map((m) => ({ role: m.role, content: m.text }));
  const system = systemPrompt(req, opts.title);

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const stream = client.messages.stream(
      { model: opts.model || process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL, max_tokens: MAX_TOKENS, system, tools, messages },
      { signal },
    );
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") emit({ type: "text", delta: event.delta.text });
    }
    const message = await stream.finalMessage();
    messages.push({ role: "assistant", content: message.content });
    if (message.stop_reason !== "tool_use") return;

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of message.content) {
      if (block.type !== "tool_use") continue;
      if (signal.aborted) return;
      emit({ type: "tool", id: block.id, name: block.name, status: "running", label: labelFor(block.name, (block.input ?? {}) as Record<string, unknown>, "running") });
      const out = await dispatchTool(host, req.documentId, block.name, block.input);
      emit({ type: "tool", id: block.id, name: block.name, status: out.result.isError ? "error" : "ok", label: out.label });
      for (const embed of out.embeds) emit({ type: "embed", embed });
      if (out.document !== undefined) emit({ type: "document", source: out.document });
      results.push({ type: "tool_result", tool_use_id: block.id, content: out.result.text, is_error: out.result.isError });
    }
    messages.push({ role: "user", content: results });
    // Keep paragraphs from consecutive rounds apart in the streamed text.
    emit({ type: "text", delta: "\n\n" });
  }
  emit({ type: "text", delta: "_Stopped after too many steps; ask me to continue._" });
}
