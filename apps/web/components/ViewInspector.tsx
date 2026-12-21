"use client";

import { useMemo } from "react";
import {
  allViews,
  componentPaths,
  findComponent,
  pathToString,
  removeEntity,
  removeView,
  setEntity,
  setEntityFields,
  setViewMeta,
  type ArchDoc,
  type EntityDecl,
  type EntityField,
  type ModelNode,
} from "@archer/lang";
import { nodeKey } from "@/lib/viewKeys";
import { CommitInput } from "./DetailPanel";
import { Glyph } from "./nodes";
import { Button, Icon, IconButton, PropertyRow, Section, SidePanel, cx, inputCls } from "./ui";

export type Mutate = (fn: (d: ArchDoc) => ArchDoc) => boolean | undefined;

const ID_RE = /^[a-z][a-z0-9_]*$/;

/** The right-hand panel of a data model. (A flow has its own: `FlowInspector`.) */
export function ViewInspector({
  doc,
  model,
  selected,
  onSelect,
  mutate,
  readOnly,
  onDeleted,
}: {
  doc: ArchDoc;
  model: ModelNode;
  selected: string | null;
  onSelect: (key: string | null) => void;
  mutate: Mutate;
  readOnly: boolean;
  onDeleted: () => void;
}) {
  const id = model.id;
  const nodeId = selected?.startsWith("n:") ? selected.slice(2) : undefined;
  const entity = nodeId ? model.entities.find((e) => e.id === nodeId) : undefined;
  const remove = () => {
    if (entity) mutate((d) => removeEntity(d, id, entity.id));
    onSelect(null);
  };
  return (
    <SidePanel resizable defaultWidth={380}>
      <div className="flex h-full flex-col">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-3">
          <Icon.Entities className="h-4 w-4 text-accent" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">
            {entity ? `Entity · ${entity.name ?? entity.id}` : (model.name ?? model.id)}
          </span>
          {entity && !readOnly && (
            <IconButton label="Delete" onClick={remove}>
              <Icon.Trash />
            </IconButton>
          )}
          {entity && (
            <IconButton label="Close" onClick={() => onSelect(null)}>
              <Icon.Close />
            </IconButton>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {entity ? (
            <EntityForm key={selected} model={model} entity={entity} mutate={mutate} readOnly={readOnly} onSelect={onSelect} />
          ) : (
            <ModelDetails doc={doc} model={model} mutate={mutate} readOnly={readOnly} onSelect={onSelect} onDeleted={onDeleted} />
          )}
        </div>
      </div>
    </SidePanel>
  );
}

/** A component, or none, from every component in the document. */
export function ComponentPicker({
  doc,
  value,
  onChange,
  disabled,
  label,
  none = "None",
}: {
  doc: ArchDoc;
  value: string[] | undefined;
  onChange: (path: string[] | null) => void;
  disabled?: boolean;
  label: string;
  none?: string;
}) {
  const options = useMemo(
    () => [...componentPaths(doc)].map((key) => ({ key, name: findComponent(doc, key.split("."))?.name ?? key })),
    [doc],
  );
  const c = value ? findComponent(doc, value) : undefined;
  return (
    <div className="flex items-center gap-2">
      {c && <Glyph tag={c.type} color={c.color} icon={c.icon} size={16} className="shrink-0" />}
      <select
        aria-label={label}
        disabled={disabled}
        value={value ? pathToString(value) : ""}
        onChange={(e) => onChange(e.target.value === "" ? null : e.target.value.split("."))}
        className={cx(inputCls, "h-7 min-w-0 flex-1")}
      >
        <option value="">{none}</option>
        {value && !c && <option value={pathToString(value)}>{pathToString(value)} (missing)</option>}
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.name === o.key ? o.key : `${o.name} · ${o.key}`}
          </option>
        ))}
      </select>
    </div>
  );
}

export function IdInput({ value, taken, onCommit, readOnly }: { value: string; taken: string[]; onCommit: (v: string) => void; readOnly: boolean }) {
  if (readOnly) return <span className="text-sm">{value}</span>;
  return (
    <CommitInput
      mono
      defaultValue={value}
      validate={(v) => (!ID_RE.test(v) ? "snake_case required" : v !== value && taken.includes(v) ? "Already taken" : null)}
      onCommit={onCommit}
    />
  );
}

export function NameInput({ value, placeholder, onCommit, readOnly }: { value?: string; placeholder: string; onCommit: (v: string | null) => void; readOnly: boolean }) {
  if (readOnly) return <span className="text-sm">{value ?? placeholder}</span>;
  return <CommitInput defaultValue={value ?? ""} placeholder={placeholder} onCommit={(v) => onCommit(v === "" ? null : v)} />;
}

function EntityForm({
  model,
  entity,
  mutate,
  readOnly,
  onSelect,
}: {
  model: ModelNode;
  entity: EntityDecl;
  mutate: Mutate;
  readOnly: boolean;
  onSelect: (key: string | null) => void;
}) {
  const fields = entity.fields;
  const commit = (next: EntityField[]) => mutate((d) => setEntityFields(d, model.id, entity.id, next));
  const patch = (i: number, p: Omit<Partial<EntityField>, "ref"> & { ref?: EntityField["ref"] | null }) =>
    commit(
      fields.map((f, k) => {
        if (k !== i) return f;
        const out: EntityField = { ...f };
        for (const [key, v] of Object.entries(p) as [keyof EntityField, unknown][]) {
          if (v === undefined || v === null || v === false || v === "") delete out[key];
          else (out as unknown as Record<string, unknown>)[key] = v;
        }
        // The loop above may have deleted it.
        if ((out as Partial<EntityField>).type === undefined) out.type = f.type;
        return out;
      }),
    );
  const others = model.entities;
  return (
    <>
      <Section title="Entity">
        <PropertyRow label="Name">
          <NameInput value={entity.name} placeholder={entity.id} readOnly={readOnly} onCommit={(v) => mutate((d) => setEntity(d, model.id, entity.id, { name: v }))} />
        </PropertyRow>
        <PropertyRow label="ID">
          <IdInput
            value={entity.id}
            taken={model.entities.map((e) => e.id)}
            readOnly={readOnly}
            onCommit={(v) => {
              mutate((d) => setEntity(d, model.id, entity.id, { id: v }));
              onSelect(nodeKey(v));
            }}
          />
        </PropertyRow>
      </Section>
      <Section title={`Fields · ${fields.length}`}>
        <div className="flex flex-col gap-2">
          {fields.map((f, i) => (
            <div key={`${entity.id}-${i}-${f.name}`} className="rounded-md border border-line p-2">
              <div className="flex items-center gap-1.5">
                <CommitInput
                  mono
                  className="min-w-0 flex-1"
                  defaultValue={f.name}
                  validate={(v) => (!ID_RE.test(v) ? "snake_case" : v !== f.name && fields.some((x) => x.name === v) ? "taken" : null)}
                  onCommit={(v) => patch(i, { name: v })}
                />
                <CommitInput
                  mono
                  className="w-28 shrink-0"
                  defaultValue={f.type}
                  validate={(v) => (v.trim() === "" || v.includes('"') ? "a type" : null)}
                  onCommit={(v) => patch(i, { type: v.trim() })}
                />
                {!readOnly && (
                  <IconButton label={`Remove ${f.name}`} onClick={() => commit(fields.filter((_, k) => k !== i))}>
                    <Icon.Close />
                  </IconButton>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1.5 text-xs text-ink-2">
                {(["pk", "unique", "optional"] as const).map((flag) => (
                  <label key={flag} className="flex items-center gap-1">
                    <input type="checkbox" disabled={readOnly} checked={!!f[flag]} onChange={(e) => patch(i, { [flag]: e.target.checked || undefined })} className="accent-[var(--accent)]" />
                    {flag === "pk" ? "PK" : flag}
                  </label>
                ))}
                <select
                  aria-label={`${f.name} refers to`}
                  disabled={readOnly}
                  value={f.ref ? `${f.ref.entity}${f.ref.field ? `.${f.ref.field}` : ""}` : ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    const [ent, fld] = v.split(".");
                    patch(i, { ref: v === "" ? null : { entity: ent!, ...(fld ? { field: fld } : {}) } });
                  }}
                  className={cx(inputCls, "ml-auto h-6 w-36 text-xs")}
                >
                  <option value="">No reference</option>
                  {others.flatMap((o) => [
                    <option key={o.id} value={o.id}>
                      → {o.id}
                    </option>,
                    ...o.fields
                      .filter((x) => x.pk || x.unique)
                      .map((x) => (
                        <option key={`${o.id}.${x.name}`} value={`${o.id}.${x.name}`}>
                          → {o.id}.{x.name}
                        </option>
                      )),
                  ])}
                </select>
              </div>
            </div>
          ))}
        </div>
        {!readOnly && (
          <Button
            size="sm"
            variant="ghost"
            className="mt-2"
            icon={<Icon.Plus />}
            onClick={() => {
              let n = fields.length + 1;
              while (fields.some((f) => f.name === `field_${n}`)) n++;
              commit([...fields, { name: `field_${n}`, type: "text" }]);
            }}
          >
            Add field
          </Button>
        )}
      </Section>
    </>
  );
}

function ModelDetails({
  doc,
  model,
  mutate,
  readOnly,
  onSelect,
  onDeleted,
}: {
  doc: ArchDoc;
  model: ModelNode;
  mutate: Mutate;
  readOnly: boolean;
  onSelect: (key: string | null) => void;
  onDeleted: () => void;
}) {
  const v = model;
  return (
    <>
      <Section title="Data model">
        <PropertyRow label="Name">
          <NameInput key={`name-${v.id}`} value={v.name} placeholder={v.id} readOnly={readOnly} onCommit={(name) => mutate((d) => setViewMeta(d, v.id, { name }))} />
        </PropertyRow>
        <PropertyRow label="ID">
          <IdInput
            key={`id-${v.id}`}
            value={v.id}
            taken={allViews(doc).map((x) => x.node.id)}
            readOnly={readOnly}
            onCommit={(id) => mutate((d) => setViewMeta(d, v.id, { id }))}
          />
        </PropertyRow>
        <PropertyRow label="Model of">
          <ComponentPicker doc={doc} label="Model of" value={v.on} disabled={readOnly} onChange={(p) => mutate((d) => setViewMeta(d, v.id, { subject: p }))} />
        </PropertyRow>
      </Section>
      <Section title={`Entities · ${v.entities.length}`}>
        <ul className="flex flex-col">
          {v.entities.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => onSelect(nodeKey(e.id))} className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-surface-2">
                <span className="min-w-0 flex-1 truncate">{e.name ?? e.id}</span>
                <span className="shrink-0 text-xs text-ink-3">{e.fields.length} fields</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
      {!readOnly && (
        <Section title="Danger zone">
          <Button
            size="sm"
            variant="ghost"
            icon={<Icon.Trash />}
            onClick={() => {
              mutate((d) => removeView(d, v.id));
              onDeleted();
            }}
          >
            Delete data model
          </Button>
        </Section>
      )}
    </>
  );
}
