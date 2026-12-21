"use client";

import { useMemo } from "react";
import { addEntity, clearViewLayout, placeViewNode, viewPositions, type ArchDoc, type ModelNode } from "@archer/lang";
import { nodeKey } from "@/lib/viewKeys";
import { ModelDiagram } from "./ViewDiagrams";
import { Button, Icon } from "./ui";

/**
 * The editor's main area while a data model is open: its diagram on the
 * canvas ground and a toolbar. (A flow has its own canvas: `FlowCanvas`.)
 */
export function ViewCanvas({
  doc,
  model,
  selected,
  onSelect,
  mutateWith,
  readOnly,
}: {
  doc: ArchDoc;
  model: ModelNode;
  selected: string | null;
  onSelect: (key: string | null) => void;
  mutateWith: <T>(fn: (d: ArchDoc) => { doc: ArchDoc; value: T }) => T | undefined;
  readOnly: boolean;
}) {
  const id = model.id;
  const placed = useMemo(() => viewPositions(doc, id), [doc, id]);
  const place = (node: string, at: [number, number]) => {
    mutateWith((d) => ({ doc: placeViewNode(d, id, node, at), value: null }));
  };
  const tidy = () => mutateWith((d) => ({ doc: clearViewLayout(d, id), value: null }));
  const addEntityNode = () => {
    const made = mutateWith((d) => {
      const r = addEntity(d, id, { name: "New entity" });
      return { doc: r.doc, value: r.id };
    });
    if (made) onSelect(nodeKey(made));
  };
  const empty = model.entities.length === 0;

  return (
    <div className="relative min-h-0 flex-1 bg-ground">
      <div
        className="absolute inset-0 overflow-auto"
        style={{ backgroundImage: "radial-gradient(var(--dot) 1px, transparent 1px)", backgroundSize: "20px 20px" }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onSelect(null);
        }}
      >
        {empty ? (
          <div className="flex h-full items-center justify-center p-6">
            <div className="max-w-[380px] text-center">
              <p className="text-base font-medium text-ink">{model.name ?? model.id} has no entities yet</p>
              <p className="pt-1 text-sm text-ink-3">
                A data model is what a store holds: entities, their fields, and how they refer to each other.
              </p>
              {!readOnly && (
                <Button className="mt-3" icon={<Icon.Plus />} onClick={addEntityNode}>
                  Add an entity
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div
            className="inline-block min-w-full px-6 pb-28 pt-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) onSelect(null);
            }}
          >
            <ModelDiagram className="mx-auto" doc={doc} model={model} selected={selected} onSelect={onSelect} placed={placed} onPlace={readOnly ? undefined : place} />
          </div>
        )}
      </div>
      {!empty && !readOnly && (
        <div
          role="toolbar"
          aria-label="Add to the data model"
          className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border border-line bg-surface p-1 shadow-md"
        >
          <ToolButton onClick={addEntityNode} title="Add an entity">
            <Icon.Plus className="h-3.5 w-3.5" /> Entity
          </ToolButton>
          {placed.size > 0 && (
            <>
              <span className="mx-1 h-4 w-px bg-line" />
              <ToolButton onClick={tidy} title="Forget where entities were dragged: lay the model out automatically">
                <Icon.Layout className="h-3.5 w-3.5" /> Tidy
              </ToolButton>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ToolButton({ children, onClick, title }: { children: React.ReactNode; onClick: () => void; title: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="flex h-7 items-center gap-1.5 rounded-md px-2 text-sm text-ink transition-colors hover:bg-surface-2"
    >
      {children}
    </button>
  );
}
