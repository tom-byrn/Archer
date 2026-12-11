"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Markdown } from "@/components/Markdown";
import { Button, Icon, IconButton, SidePanel, TextArea } from "@/components/ui";
import { EmbedView, type EmbedActions } from "./Embeds";
import { useAgentChat, type AgentChatOptions, type ChatMessage, type ToolLine } from "./useAgentChat";

export interface AgentPanelProps extends AgentChatOptions, EmbedActions {
  onClose: () => void;
  /** Viewers can ask questions, but the assistant's edits will be refused. */
  readOnly?: boolean;
}

const SUGGESTIONS = [
  "Explain this architecture in a few sentences",
  "Show me the diagram",
  "Add a Redis cache in front of the database",
];

function ToolRow({ tool }: { tool: ToolLine }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-ink-3">
      {tool.status === "running" ? (
        <span className="h-3 w-3 shrink-0 animate-spin rounded-full border-[1.5px] border-line-2 border-t-ink-2" />
      ) : tool.status === "ok" ? (
        <Icon.Check className="h-3 w-3 shrink-0" />
      ) : (
        <Icon.Warning className="h-3 w-3 shrink-0 text-warn" />
      )}
      <span className="truncate">{tool.status === "running" ? `${tool.label}…` : tool.label}</span>
    </div>
  );
}

function Message({ m, actions }: { m: ChatMessage; actions: EmbedActions }) {
  if (m.role === "user") {
    const text = m.parts[0]?.kind === "text" ? m.parts[0].text : "";
    return (
      <div className="ml-8 self-end whitespace-pre-wrap break-words rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink">{text}</div>
    );
  }
  const empty = m.parts.every((p) => p.kind === "text" && p.text.trim() === "");
  return (
    <div className="flex flex-col gap-2">
      {m.parts.map((p, i) =>
        p.kind === "text" ? (
          p.text.trim() !== "" && (
            <div key={i} className="text-ink [&>div]:p-0 [&>div]:text-ink">
              <Markdown source={p.text.trim()} />
            </div>
          )
        ) : p.kind === "tool" ? (
          <ToolRow key={i} tool={p.tool} />
        ) : (
          <EmbedView key={i} embed={p.embed} actions={actions} />
        ),
      )}
      {m.pending && empty && <span className="text-xs text-ink-3">Thinking…</span>}
      {m.stopped && <span className="text-xs text-ink-3">Stopped.</span>}
      {m.error && (
        <div className="flex items-start gap-1.5 rounded-md bg-danger-soft px-2.5 py-1.5 text-xs text-danger">
          <Icon.Alert className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{m.error}</span>
        </div>
      )}
    </div>
  );
}

/**
 * The editor's assistant: a chat with an agent that reads and edits the open
 * document through Archer's MCP tools (app/api/agent). Its edits save to the
 * document, so the canvas follows live; replies can carry diagrams, component
 * cards and a summary of each edit.
 */
export function AgentPanel({ onClose, onSelectPath, onOpenView, readOnly, ...chat }: AgentPanelProps) {
  const { messages, busy, send, stop, clear } = useAgentChat(chat);
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const actions: EmbedActions = { onSelectPath, onOpenView };

  // Follow the reply as it streams.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const submit = (text = draft) => {
    if (busy || text.trim() === "") return;
    void send(text);
    setDraft("");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
    // Keep editor shortcuts (delete, undo…) away from the canvas while typing.
    e.stopPropagation();
  };

  return (
    <SidePanel tall resizable defaultWidth={400}>
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-2">
        <Icon.Sparkle className="ml-1 h-4 w-4 text-ink-2" />
        <span className="text-sm font-semibold text-ink">Assistant</span>
        <IconButton label="New chat" onClick={clear} disabled={messages.length === 0} className="ml-auto">
          <Icon.Plus />
        </IconButton>
        <IconButton label="Close" onClick={onClose}>
          <Icon.Close />
        </IconButton>
      </div>

      <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-3" aria-live="polite">
        {messages.length === 0 ? (
          <div className="m-auto flex max-w-xs flex-col items-center gap-3 text-center">
            <Icon.Bot className="h-6 w-6 text-ink-3" />
            <p className="text-sm text-ink-2">
              Ask about this architecture, or ask for a change. {readOnly ? "You can view this document, so edits will be refused." : "Edits save to the document and show on the canvas."}
            </p>
            <div className="flex w-full flex-col gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => submit(s)}
                  className="rounded-md border border-line px-2.5 py-1.5 text-left text-xs text-ink-2 transition-colors duration-100 hover:border-line-2 hover:bg-surface-2 hover:text-ink"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => <Message key={m.id} m={m} actions={actions} />)
        )}
      </div>

      <form
        className="shrink-0 border-t border-line p-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TextArea
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          placeholder="Ask the assistant…"
          aria-label="Message the assistant"
          className="max-h-40 min-h-[3.25rem] text-sm"
        />
        <div className="mt-1.5 flex items-center gap-2">
          <span className="text-xs text-ink-3">Enter to send · Shift+Enter for a new line</span>
          {busy ? (
            <Button size="sm" className="ml-auto" icon={<Icon.Pause />} onClick={stop} type="button">
              Stop
            </Button>
          ) : (
            <Button size="sm" variant="primary" className="ml-auto" icon={<Icon.Send />} type="submit" disabled={draft.trim() === ""}>
              Send
            </Button>
          )}
        </div>
      </form>
    </SidePanel>
  );
}
