/**
 * Editor state: the open workflow, selection, undo/redo history and autosave.
 * The canvas and panels read from here; nothing in here knows about React Flow.
 */
import { create } from 'zustand';
import '../nodes';
import { getNodeDefinition, getOutputHandles, isTriggerType, requireNodeDefinition } from '../nodes/registry';
import { wouldCreateCycle } from '../engine/graph';
import { storage } from '../persistence/storage';
import type { ConfigValue, NodeType, Workflow, WorkflowEdge, WorkflowNode, XYPosition } from '../types/workflow';
import { uid, uniqueKey } from '../lib/ids';

interface Snapshot {
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error';

interface Clipboard {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

interface MutateOptions {
  /** Consecutive edits with the same key within a short window share one undo step (typing). */
  coalesce?: string;
  history?: boolean;
}

export interface ConnectParams {
  source: string;
  sourceHandle: string | null;
  target: string;
  targetHandle: string | null;
}

interface EditorState {
  workflow: Workflow | null;
  past: Snapshot[];
  future: Snapshot[];
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  measured: Record<string, { width: number; height: number }>;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  clipboard: Clipboard | null;

  load: (workflow: Workflow) => void;
  close: () => void;
  saveNow: () => void;

  rename: (name: string) => void;
  setDescription: (description: string) => void;

  addNode: (type: NodeType, position: XYPosition) => WorkflowNode;
  updateNode: (id: string, patch: Partial<Pick<WorkflowNode, 'label' | 'notes' | 'disabled' | 'key'>>, coalesce?: string) => void;
  setConfigValue: (id: string, key: string, value: ConfigValue, coalesce?: boolean) => void;
  moveNodes: (positions: Array<{ id: string; position: XYPosition }>, dragging: boolean) => void;
  setMeasured: (id: string, size: { width: number; height: number }) => void;

  canConnect: (params: ConnectParams) => { ok: boolean; reason?: string };
  connect: (params: ConnectParams) => boolean;
  deleteEdges: (ids: string[]) => void;

  select: (nodeIds: string[], edgeIds?: string[]) => void;
  setNodeSelected: (id: string, selected: boolean) => void;
  setEdgeSelected: (id: string, selected: boolean) => void;
  selectAll: () => void;
  clearSelection: () => void;

  deleteSelection: () => void;
  deleteNode: (id: string) => void;
  duplicateSelection: () => void;
  copySelection: () => void;
  paste: (at?: XYPosition) => void;

  undo: () => void;
  redo: () => void;
}

const HISTORY_LIMIT = 100;
const COALESCE_MS = 1200;
const AUTOSAVE_MS = 600;

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let lastCoalesce: { key: string; at: number } | null = null;
let dragInProgress = false;

function snapshot(w: Workflow): Snapshot {
  return { name: w.name, description: w.description, nodes: w.nodes, edges: w.edges };
}

function restore(w: Workflow, s: Snapshot): Workflow {
  return { ...w, name: s.name, description: s.description, nodes: s.nodes, edges: s.edges, updatedAt: new Date().toISOString() };
}

export const useEditor = create<EditorState>((set, get) => {
  const persist = () => {
    const { workflow } = get();
    if (!workflow) return;
    set({ saveStatus: 'saving' });
    try {
      storage.saveWorkflow(workflow);
      set({ saveStatus: 'saved', lastSavedAt: new Date().toISOString() });
    } catch {
      set({ saveStatus: 'error' });
    }
  };

  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, AUTOSAVE_MS);
  };

  /** Applies a change to the workflow, recording history and scheduling autosave. */
  const mutate = (fn: (w: Workflow) => Workflow, options: MutateOptions = {}) => {
    const { workflow, past } = get();
    if (!workflow) return;
    const next = fn(workflow);
    if (next === workflow) return;
    let nextPast = past;
    if (options.history !== false) {
      const now = Date.now();
      const coalesced = options.coalesce && lastCoalesce && lastCoalesce.key === options.coalesce && now - lastCoalesce.at < COALESCE_MS;
      if (!coalesced) nextPast = [...past, snapshot(workflow)].slice(-HISTORY_LIMIT);
      lastCoalesce = options.coalesce ? { key: options.coalesce, at: now } : null;
    }
    set({ workflow: { ...next, updatedAt: new Date().toISOString() }, past: nextPast, future: options.history === false ? get().future : [], saveStatus: 'unsaved' });
    scheduleSave();
  };

  const removeNodes = (ids: Set<string>, extraEdgeIds: Set<string> = new Set()) => {
    mutate((w) => ({
      ...w,
      nodes: w.nodes.filter((n) => !ids.has(n.id)),
      edges: w.edges.filter((e) => !ids.has(e.source) && !ids.has(e.target) && !extraEdgeIds.has(e.id)),
    }));
    set((s) => ({ selectedNodeIds: s.selectedNodeIds.filter((id) => !ids.has(id)), selectedEdgeIds: s.selectedEdgeIds.filter((id) => !extraEdgeIds.has(id)) }));
  };

  const cloneNodes = (nodes: WorkflowNode[], edges: WorkflowEdge[], offset: XYPosition) => {
    const workflow = get().workflow!;
    const keys = new Set(workflow.nodes.map((n) => n.key));
    const idMap = new Map<string, string>();
    const newNodes = nodes.map((n) => {
      const id = uid('n_');
      idMap.set(n.id, id);
      const key = uniqueKey(n.key.replace(/_\d+$/, ''), keys);
      keys.add(key);
      return { ...structuredClone(n), id, key, position: { x: n.position.x + offset.x, y: n.position.y + offset.y } };
    });
    const newEdges = edges
      .filter((e) => idMap.has(e.source) && idMap.has(e.target))
      .map((e) => ({ ...e, id: uid('e_'), source: idMap.get(e.source)!, target: idMap.get(e.target)! }));
    mutate((w) => ({ ...w, nodes: [...w.nodes, ...newNodes], edges: [...w.edges, ...newEdges] }));
    set({ selectedNodeIds: newNodes.map((n) => n.id), selectedEdgeIds: [] });
  };

  return {
    workflow: null,
    past: [],
    future: [],
    selectedNodeIds: [],
    selectedEdgeIds: [],
    measured: {},
    saveStatus: 'saved',
    lastSavedAt: null,
    clipboard: null,

    load: (workflow) => {
      if (saveTimer) clearTimeout(saveTimer);
      lastCoalesce = null;
      set({ workflow, past: [], future: [], selectedNodeIds: [], selectedEdgeIds: [], measured: {}, saveStatus: 'saved', lastSavedAt: workflow.updatedAt });
    },

    close: () => {
      if (get().saveStatus === 'unsaved') persist();
      if (saveTimer) clearTimeout(saveTimer);
      set({ workflow: null, past: [], future: [], selectedNodeIds: [], selectedEdgeIds: [] });
    },

    saveNow: () => {
      if (saveTimer) clearTimeout(saveTimer);
      persist();
    },

    rename: (name) => mutate((w) => ({ ...w, name: name.trim() || 'Untitled workflow' }), { coalesce: 'rename' }),
    setDescription: (description) => mutate((w) => ({ ...w, description }), { coalesce: 'description' }),

    addNode: (type, position) => {
      const def = requireNodeDefinition(type);
      const workflow = get().workflow!;
      const node: WorkflowNode = {
        id: uid('n_'),
        type,
        key: uniqueKey(def.label, workflow.nodes.map((n) => n.key)),
        label: def.label,
        position: { x: Math.round(position.x / 10) * 10, y: Math.round(position.y / 10) * 10 },
        config: def.defaults(),
      };
      mutate((w) => ({ ...w, nodes: [...w.nodes, node] }));
      set({ selectedNodeIds: [node.id], selectedEdgeIds: [] });
      return node;
    },

    updateNode: (id, patch, coalesce) =>
      mutate((w) => ({ ...w, nodes: w.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }), { coalesce: coalesce ? `${coalesce}:${id}` : undefined }),

    setConfigValue: (id, key, value, coalesce = false) => {
      mutate(
        (w) => {
          const node = w.nodes.find((n) => n.id === id);
          if (!node) return w;
          const updated = { ...node, config: { ...node.config, [key]: value } };
          // Drop connections from output handles that no longer exist (e.g. a removed Switch case).
          const handles = new Set(getOutputHandles(updated).map((h) => h.id));
          const edges = w.edges.filter((e) => e.source !== id || handles.has(e.sourceHandle));
          return { ...w, nodes: w.nodes.map((n) => (n.id === id ? updated : n)), edges };
        },
        { coalesce: coalesce ? `cfg:${id}:${key}` : undefined },
      );
    },

    moveNodes: (positions, dragging) => {
      if (positions.length === 0) {
        if (!dragging) dragInProgress = false;
        return;
      }
      const byId = new Map(positions.map((p) => [p.id, p.position]));
      const firstFrame = dragging && !dragInProgress;
      if (dragging) dragInProgress = true;
      mutate((w) => ({ ...w, nodes: w.nodes.map((n) => (byId.has(n.id) ? { ...n, position: byId.get(n.id)! } : n)) }), { history: firstFrame || (!dragging && !dragInProgress) });
      if (!dragging) dragInProgress = false;
    },

    setMeasured: (id, size) => set((s) => ({ measured: { ...s.measured, [id]: size } })),

    canConnect: ({ source, sourceHandle, target, targetHandle }) => {
      const w = get().workflow;
      if (!w) return { ok: false };
      if (source === target) return { ok: false, reason: 'A step cannot connect to itself.' };
      const targetNode = w.nodes.find((n) => n.id === target);
      const sourceNode = w.nodes.find((n) => n.id === source);
      if (!targetNode || !sourceNode) return { ok: false };
      if (isTriggerType(targetNode.type)) return { ok: false, reason: 'Triggers start a workflow and cannot receive connections.' };
      if (targetHandle && targetHandle !== 'in') return { ok: false };
      const handle = sourceHandle ?? 'out';
      if (!getOutputHandles(sourceNode).some((h) => h.id === handle)) return { ok: false };
      if (w.edges.some((e) => e.source === source && e.sourceHandle === handle && e.target === target)) return { ok: false, reason: 'These steps are already connected.' };
      if (wouldCreateCycle(w, source, target)) return { ok: false, reason: 'That connection would create a circle. Use a Loop node to repeat steps.' };
      return { ok: true };
    },

    connect: (params) => {
      if (!get().canConnect(params).ok) return false;
      const edge: WorkflowEdge = { id: uid('e_'), source: params.source, sourceHandle: params.sourceHandle ?? 'out', target: params.target, targetHandle: 'in' };
      mutate((w) => ({ ...w, edges: [...w.edges, edge] }));
      return true;
    },

    deleteEdges: (ids) => {
      const set_ = new Set(ids);
      mutate((w) => ({ ...w, edges: w.edges.filter((e) => !set_.has(e.id)) }));
      set((s) => ({ selectedEdgeIds: s.selectedEdgeIds.filter((id) => !set_.has(id)) }));
    },

    select: (nodeIds, edgeIds = []) => set({ selectedNodeIds: nodeIds, selectedEdgeIds: edgeIds }),
    setNodeSelected: (id, selected) =>
      set((s) => ({ selectedNodeIds: selected ? (s.selectedNodeIds.includes(id) ? s.selectedNodeIds : [...s.selectedNodeIds, id]) : s.selectedNodeIds.filter((x) => x !== id) })),
    setEdgeSelected: (id, selected) =>
      set((s) => ({ selectedEdgeIds: selected ? (s.selectedEdgeIds.includes(id) ? s.selectedEdgeIds : [...s.selectedEdgeIds, id]) : s.selectedEdgeIds.filter((x) => x !== id) })),
    selectAll: () => {
      const w = get().workflow;
      if (w) set({ selectedNodeIds: w.nodes.map((n) => n.id), selectedEdgeIds: [] });
    },
    clearSelection: () => set({ selectedNodeIds: [], selectedEdgeIds: [] }),

    deleteSelection: () => {
      const { selectedNodeIds, selectedEdgeIds } = get();
      if (!selectedNodeIds.length && !selectedEdgeIds.length) return;
      removeNodes(new Set(selectedNodeIds), new Set(selectedEdgeIds));
    },

    deleteNode: (id) => removeNodes(new Set([id])),

    duplicateSelection: () => {
      const { workflow, selectedNodeIds } = get();
      if (!workflow || !selectedNodeIds.length) return;
      const ids = new Set(selectedNodeIds);
      cloneNodes(
        workflow.nodes.filter((n) => ids.has(n.id)),
        workflow.edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
        { x: 40, y: 40 },
      );
    },

    copySelection: () => {
      const { workflow, selectedNodeIds } = get();
      if (!workflow || !selectedNodeIds.length) return;
      const ids = new Set(selectedNodeIds);
      set({ clipboard: { nodes: structuredClone(workflow.nodes.filter((n) => ids.has(n.id))), edges: structuredClone(workflow.edges.filter((e) => ids.has(e.source) && ids.has(e.target))) } });
    },

    paste: (at) => {
      const { clipboard } = get();
      if (!clipboard || !clipboard.nodes.length) return;
      const minX = Math.min(...clipboard.nodes.map((n) => n.position.x));
      const minY = Math.min(...clipboard.nodes.map((n) => n.position.y));
      const offset = at ? { x: at.x - minX, y: at.y - minY } : { x: 60, y: 60 };
      cloneNodes(clipboard.nodes, clipboard.edges, offset);
    },

    undo: () => {
      const { workflow, past, future } = get();
      if (!workflow || past.length === 0) return;
      const prev = past[past.length - 1];
      lastCoalesce = null;
      set({ workflow: restore(workflow, prev), past: past.slice(0, -1), future: [snapshot(workflow), ...future].slice(0, HISTORY_LIMIT), saveStatus: 'unsaved', selectedEdgeIds: [] });
      scheduleSave();
    },

    redo: () => {
      const { workflow, past, future } = get();
      if (!workflow || future.length === 0) return;
      const next = future[0];
      lastCoalesce = null;
      set({ workflow: restore(workflow, next), past: [...past, snapshot(workflow)], future: future.slice(1), saveStatus: 'unsaved', selectedEdgeIds: [] });
      scheduleSave();
    },
  };
});

/** Creates a blank workflow with a Manual Trigger. */
export function createBlankWorkflow(name = 'Untitled workflow'): Workflow {
  const now = new Date().toISOString();
  const def = requireNodeDefinition('manualTrigger');
  return {
    id: uid('wf_'),
    name,
    description: '',
    schemaVersion: 1,
    nodes: [{ id: uid('n_'), type: 'manualTrigger', key: 'start', label: 'Start', position: { x: 0, y: 0 }, config: def.defaults() }],
    edges: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function nodeDefinitionOf(node: WorkflowNode) {
  return getNodeDefinition(node.type);
}
