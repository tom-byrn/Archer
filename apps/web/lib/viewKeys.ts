/**
 * What is selected in a view, as one string the editor keeps: `n:<id>` for a
 * node or entity (`n:a,b,c` for several nodes of a flow), `e:<index>` for an
 * arrow, `g:<id>` for a flow's group.
 */
export const nodeKey = (id: string): string => `n:${id}`;
export const edgeKey = (index: number): string => `e:${index}`;
export const groupKey = (id: string): string => `g:${id}`;

/** The key for several nodes; null for none. */
export const nodesKey = (ids: readonly string[]): string | null => (ids.length > 0 ? `n:${ids.join(",")}` : null);

/** The node ids a key selects. */
export const keyNodes = (key: string | null | undefined): string[] =>
  key?.startsWith("n:") ? key.slice(2).split(",").filter((id) => id !== "") : [];

/** The one node a key selects, when it selects exactly one. */
export const keyNode = (key: string | null | undefined): string | undefined => {
  const ids = keyNodes(key);
  return ids.length === 1 ? ids[0] : undefined;
};

/** The arrow a key selects. */
export const keyEdge = (key: string | null | undefined): number | undefined =>
  key?.startsWith("e:") ? Number(key.slice(2)) : undefined;

/** The group a key selects. */
export const keyGroup = (key: string | null | undefined): string | undefined =>
  key?.startsWith("g:") ? key.slice(2) : undefined;
