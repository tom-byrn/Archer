"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { drainEvents, LIMITS, type AgentEvent, type AgentRequest, type ChatTurn, type Embed } from "@/lib/agent/protocol";

export interface ToolLine {
  id: string;
  name: string;
  status: "running" | "ok" | "error";
  label: string;
}

/** A message as the panel shows it; parts keep text, tool lines and embeds in the order they arrived. */
export type Part = { kind: "text"; text: string } | { kind: "tool"; tool: ToolLine } | { kind: "embed"; embed: Embed };

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  parts: Part[];
  error?: string;
  /** Still streaming. */
  pending?: boolean;
  stopped?: boolean;
}

/** Fold one streamed event into the assistant message it belongs to. */
export function applyEvent(m: ChatMessage, e: AgentEvent): ChatMessage {
  const parts = [...m.parts];
  switch (e.type) {
    case "text": {
      const last = parts.at(-1);
      if (last?.kind === "text") parts[parts.length - 1] = { kind: "text", text: last.text + e.delta };
      else parts.push({ kind: "text", text: e.delta });
      return { ...m, parts };
    }
    case "tool": {
      const i = parts.findIndex((p) => p.kind === "tool" && p.tool.id === e.id);
      const tool: ToolLine = { id: e.id, name: e.name, status: e.status, label: e.label };
      if (i >= 0) parts[i] = { kind: "tool", tool };
      else parts.push({ kind: "tool", tool });
      return { ...m, parts };
    }
    case "embed":
      return { ...m, parts: [...parts, { kind: "embed", embed: e.embed }] };
    case "error":
      return { ...m, error: e.message, pending: false };
    case "done":
      return { ...m, pending: false };
    default:
      return m;
  }
}

/** The plain text of a message, as sent back to the model as history. */
export const messageText = (m: ChatMessage): string =>
  m.parts
    .map((p) => (p.kind === "text" ? p.text : p.kind === "embed" && p.embed.kind === "diff" ? `\n[Edited: ${p.embed.summary}]` : ""))
    .join("")
    .trim();

let seq = 0;
const sessions = new Map<string, ChatMessage[]>();
const nextId = () => `m${Date.now().toString(36)}${(++seq).toString(36)}`;

export interface AgentChatOptions {
  workspaceId: string;
  documentId: string;
  /** Read when sending, so it's current. */
  context: () => AgentRequest["context"];
  /** Save pending canvas edits first, so the assistant reads what's on screen. */
  beforeSend?: () => Promise<void>;
  onDocument?: (source: string) => void;
  endpoint?: string;
}

/** The chat for one document, kept until the page is reloaded. */
export function useAgentChat(opts: AgentChatOptions) {
  // Closing the panel unmounts it; keep the conversation for this page load.
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    (sessions.get(opts.documentId) ?? []).map((m) => (m.pending ? { ...m, pending: false, stopped: true } : m)),
  );
  useEffect(() => {
    sessions.set(opts.documentId, messages);
  }, [opts.documentId, messages]);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const abort = useRef<AbortController | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const busy = messages.at(-1)?.pending === true;

  useEffect(() => () => abort.current?.abort(), []);

  const update = (id: string, f: (m: ChatMessage) => ChatMessage) =>
    setMessages((all) => all.map((m) => (m.id === id ? f(m) : m)));

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim().slice(0, LIMITS.messageChars);
      if (trimmed === "" || abort.current) return;
      const o = optsRef.current;
      const user: ChatMessage = { id: nextId(), role: "user", parts: [{ kind: "text", text: trimmed }] };
      const reply: ChatMessage = { id: nextId(), role: "assistant", parts: [], pending: true };
      const history: ChatTurn[] = [...messagesRef.current, user]
        .map((m) => ({ role: m.role, text: messageText(m) }))
        .filter((t) => t.text !== "")
        .slice(-LIMITS.messages);
      while (history[0]?.role === "assistant") history.shift();
      setMessages((all) => [...all, user, reply]);
      const controller = new AbortController();
      abort.current = controller;
      try {
        await o.beforeSend?.();
        const body: AgentRequest = { workspaceId: o.workspaceId, documentId: o.documentId, messages: history, context: o.context() };
        const res = await fetch(o.endpoint ?? "/api/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const err = (await res.json().catch(() => null)) as { error?: string } | null;
          update(reply.id, (m) => ({ ...m, pending: false, error: err?.error ?? `The assistant failed (${res.status}).` }));
          return;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const { events, rest } = drainEvents(buffer + value);
          buffer = rest;
          for (const e of events) {
            if (e.type === "document") optsRef.current.onDocument?.(e.source);
            else update(reply.id, (m) => applyEvent(m, e));
          }
        }
        update(reply.id, (m) => (m.pending ? { ...m, pending: false } : m));
      } catch (e) {
        const stopped = controller.signal.aborted;
        update(reply.id, (m) => ({
          ...m,
          pending: false,
          ...(stopped ? { stopped: true } : { error: e instanceof Error ? e.message : "The assistant failed." }),
        }));
      } finally {
        if (abort.current === controller) abort.current = null;
      }
    },
    [],
  );

  const stop = useCallback(() => abort.current?.abort(), []);
  const clear = useCallback(() => {
    abort.current?.abort();
    setMessages([]);
  }, []);

  return { messages, busy, send, stop, clear };
}
