/**
 * Workflow import / export. Exported files are plain JSON wrapped in a small
 * envelope so the app can recognise them. Imports are validated field by field
 * before anything is loaded.
 */
import '../nodes';
import { getNodeDefinition, getOutputHandles } from '../nodes/registry';
import type { ConfigValue, NodeConfig, Workflow, WorkflowEdge, WorkflowNode } from '../types/workflow';
import { uid, uniqueKey } from '../lib/ids';

export const EXPORT_FORMAT = 'flow-studio.workflow';
export const EXPORT_VERSION = 1;

export interface WorkflowFile {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  workflow: Workflow;
}

export function exportWorkflow(workflow: Workflow): string {
  const file: WorkflowFile = { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), workflow };
  return JSON.stringify(file, null, 2);
}

export function exportFileName(workflow: Pick<Workflow, 'name'>): string {
  const slug = workflow.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workflow';
  return `${slug}.flow.json`;
}

export type ImportResult = { ok: true; workflow: Workflow; warnings: string[] } | { ok: false; errors: string[] };

const MAX_IMPORT_BYTES = 2_000_000;
const MAX_NODES = 500;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function isConfigValue(v: unknown, depth = 0): v is ConfigValue {
  if (depth > 6) return false;
  if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return true;
  if (Array.isArray(v)) return v.every((x) => isConfigValue(x, depth + 1));
  if (isRecord(v)) return Object.values(v).every((x) => isConfigValue(x, depth + 1));
  return false;
}

/**
 * Parses and validates workflow JSON.
 * @param options.keepId keep the file's workflow id (otherwise a new one is assigned)
 */
export function importWorkflow(text: string, options: { keepId?: boolean } = {}): ImportResult {
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, errors: ['The file is larger than 2 MB.'] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [`The file is not valid JSON: ${(err as Error).message}`] };
  }
  const errors: string[] = [];
  const warnings: string[] = [];

  let raw: unknown = data;
  if (isRecord(data) && 'format' in data) {
    if (data.format !== EXPORT_FORMAT) return { ok: false, errors: [`Unsupported file format "${String(data.format)}".`] };
    if (typeof data.version !== 'number' || data.version > EXPORT_VERSION) {
      return { ok: false, errors: [`This file was made with a newer version of Flow Studio (version ${String(data.version)}).`] };
    }
    raw = data.workflow;
  }
  if (!isRecord(raw)) return { ok: false, errors: ['The file does not contain a workflow object.'] };

  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 120) : '';
  if (!name) errors.push('The workflow needs a name.');
  if (!Array.isArray(raw.nodes)) errors.push('"nodes" must be a list.');
  if (!Array.isArray(raw.edges)) errors.push('"edges" must be a list.');
  if (errors.length) return { ok: false, errors };

  const rawNodes = raw.nodes as unknown[];
  const rawEdges = raw.edges as unknown[];
  if (rawNodes.length > MAX_NODES) return { ok: false, errors: [`The workflow has more than ${MAX_NODES} steps.`] };

  const nodes: WorkflowNode[] = [];
  const ids = new Set<string>();
  const keys = new Set<string>();
  rawNodes.forEach((n, i) => {
    const where = `Step ${i + 1}`;
    if (!isRecord(n)) {
      errors.push(`${where} is not an object.`);
      return;
    }
    if (typeof n.id !== 'string' || !n.id) {
      errors.push(`${where} has no id.`);
      return;
    }
    if (ids.has(n.id)) {
      errors.push(`${where} repeats the id "${n.id}".`);
      return;
    }
    const def = typeof n.type === 'string' ? getNodeDefinition(n.type) : undefined;
    if (!def) {
      errors.push(`${where} has an unknown type "${String(n.type)}".`);
      return;
    }
    const pos = isRecord(n.position) ? n.position : null;
    if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number' || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      errors.push(`${where} ("${String(n.label ?? n.id)}") has an invalid position.`);
      return;
    }
    if (n.config !== undefined && (!isRecord(n.config) || !isConfigValue(n.config))) {
      errors.push(`${where} ("${String(n.label ?? n.id)}") has an invalid configuration.`);
      return;
    }
    const label = typeof n.label === 'string' && n.label.trim() ? n.label.trim().slice(0, 80) : def.label;
    let key = typeof n.key === 'string' && /^[A-Za-z_]\w*$/.test(n.key) ? n.key : '';
    if (!key || keys.has(key)) {
      const fixed = uniqueKey(key || label, keys);
      if (key) warnings.push(`Renamed duplicate key "${key}" to "${fixed}".`);
      key = fixed;
    }
    keys.add(key);
    ids.add(n.id);
    const config: NodeConfig = { ...def.defaults(), ...((n.config as NodeConfig | undefined) ?? {}) };
    nodes.push({
      id: n.id,
      type: def.type,
      key,
      label,
      position: { x: pos.x, y: pos.y },
      config,
      ...(typeof n.notes === 'string' ? { notes: n.notes } : {}),
      ...(n.disabled === true ? { disabled: true } : {}),
    });
  });

  const edges: WorkflowEdge[] = [];
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const edgeIds = new Set<string>();
  rawEdges.forEach((e, i) => {
    const where = `Connection ${i + 1}`;
    if (!isRecord(e) || typeof e.source !== 'string' || typeof e.target !== 'string') {
      errors.push(`${where} needs a source and a target.`);
      return;
    }
    const source = nodeById.get(e.source);
    const target = nodeById.get(e.target);
    if (!source || !target) {
      errors.push(`${where} refers to a step that is not in the file.`);
      return;
    }
    const sourceHandle = typeof e.sourceHandle === 'string' && e.sourceHandle ? e.sourceHandle : 'out';
    if (!getOutputHandles(source).some((h) => h.id === sourceHandle)) {
      warnings.push(`Dropped ${where.toLowerCase()}: "${source.label}" has no output "${sourceHandle}".`);
      return;
    }
    if (getNodeDefinition(target.type)?.inputs === 0) {
      warnings.push(`Dropped ${where.toLowerCase()}: "${target.label}" is a trigger and has no input.`);
      return;
    }
    let id = typeof e.id === 'string' && e.id ? e.id : uid('e_');
    if (edgeIds.has(id)) id = uid('e_');
    edgeIds.add(id);
    edges.push({ id, source: source.id, sourceHandle, target: target.id, targetHandle: 'in' });
  });

  if (errors.length) return { ok: false, errors };

  const now = new Date().toISOString();
  const workflow: Workflow = {
    id: options.keepId && typeof raw.id === 'string' && raw.id ? raw.id : uid('wf_'),
    name,
    description: typeof raw.description === 'string' ? raw.description.slice(0, 500) : '',
    schemaVersion: 1,
    nodes,
    edges,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: now,
    ...(typeof raw.templateId === 'string' ? { templateId: raw.templateId } : {}),
  };
  return { ok: true, workflow, warnings };
}
