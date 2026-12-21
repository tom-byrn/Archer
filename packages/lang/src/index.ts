export * from "./types";
export { SHAPES, SHAPE_INFO, SHAPE_GROUPS, DEFAULT_SHAPE, isShape, shapeOf } from "./shapes";
export type { Shape, ShapeGroup } from "./shapes";
export { COLORS, COLOR_HEX, isColor, isColorName, resolveColor } from "./colors";
export type { ColorName } from "./colors";
export { parse, CURRENT_VERSION } from "./parser";
export { lex, dedent } from "./lexer";
export type { Token, TokenType } from "./lexer";
export {
  findItem,
  findPlane,
  forEachScope,
  planePaths,
  planeTree,
  scopeAt,
  scopeOf,
} from "./scope";
export type { PlaneTree, Scope } from "./scope";
export {
  validate,
  validateTable,
  checkPayload,
  componentPaths,
  findComponent,
  normalizeLayout,
  hasErrors,
} from "./validate";
export type { ValidateOptions } from "./validate";
export { format, formatFlow, formatModel, formatView } from "./format";
export {
  VIEW_KINDS,
  VIEW_LABELS,
  allViews,
  findView,
  viewsOf,
  viewName,
  viewComponents,
  viewsWith,
  remapViewPaths,
  placeableIds,
  viewPositions,
} from "./views";
export type { ViewRef } from "./views";
export {
  FLOW_NODE_INFO,
  FLOW_ARROW_INFO,
  flowNodeOf,
  flowNodeName,
  isWalkable,
  flowNext,
  flowStarts,
  flowStart,
  flowOrder,
  flowNumbers,
  flowActors,
  edgeHandoff,
  flowUses,
  flowsWith,
  remapFlowPaths,
} from "./flow";
export type { Handoff } from "./flow";
export type { FormatOptions } from "./format";
export { compileForAgent } from "./agentExport";
export {
  autoLayout,
  canvasAt,
  layoutMap,
  planePathOf,
  EMPTY_PLANE_SIZE,
  LEAF_SIZE,
  PLANE_INNER_ORIGIN,
  PLANE_INNER_MARGIN,
} from "./layout";
export type { AutoLayoutOptions } from "./layout";
export {
  addComponent,
  addPlane,
  removeComponent,
  removePlane,
  renameComponent,
  renamePlane,
  setComponentMeta,
  setPlaneMeta,
  setPayload,
  removePayload,
  setConnectionPayload,
  removeConnectionPayload,
  moveComponent,
  resizeComponent,
  setPlane,
  addConnection,
  removeConnection,
  setConnectionMeta,
  reparentComponent,
  freshId,
  setConnectionEndpoints,
  extractFragment,
  insertFragment,
  groupInPlane,
  nestInComponent,
  componentToPlane,
  relayoutComponents,
  duplicateComponents,
  outermostItems,
  addView,
  removeView,
  setViewMeta,
  addFlowNode,
  insertFlowNode,
  setFlowNode,
  removeFlowNode,
  removeFlowNodes,
  addFlowEdge,
  setFlowEdge,
  removeFlowEdge,
  addFlowGroup,
  setFlowGroup,
  removeFlowGroup,
  addFlowFromConnections,
  addEntity,
  setEntity,
  setEntityFields,
  removeEntity,
  placeViewNode,
  placeViewNodes,
  clearViewLayout,
} from "./transform";
export type {
  AddComponentOptions,
  AddPlaneOptions,
  ComponentMeta,
  PlaneMeta,
  RemovePlaneOptions,
  ConnectionOptions,
  ConnectionMeta,
  GroupOptions,
  AddViewOptions,
  ViewMeta,
  FlowNodeOptions,
  FlowNodeMeta,
  FlowEdgeOptions,
  FlowEdgeMeta,
  FlowJoin,
} from "./transform";
export {
  diffDocs,
  summarizeDiff,
  isEmptyDiff,
  mergeForDiff,
  connectionKey,
} from "./diff";
export type {
  ChangeKind,
  ComponentChange,
  PlaneChange,
  ConnectionChange,
  ViewChange,
  DocDiff,
  DiffSummary,
} from "./diff";
export { mergeDocs } from "./merge";
export type { MergeConflict, MergeResult } from "./merge";
export {
  readComponentPart,
  readViewPart,
  writeComponentPart,
  writeViewPart,
  parsePart,
  outline,
  PartError,
} from "./part";
export type { ComponentPart, ViewPart, PartWrite, OutlineOptions } from "./part";
export {
  expandFiles,
  splitFiles,
  checkFiles,
  mountsOf,
  fileOf,
  moveToFile,
  moveInline,
  resolveFile,
  relativeFile,
  dirOf,
} from "./files";
export type { FileDiagnostic, ReadFile, Expanded, Mount } from "./files";
export { checkDrift } from "./drift";
export type { CodeGraph, CodeImport, DriftDiagnostic, DriftResult } from "./drift";
