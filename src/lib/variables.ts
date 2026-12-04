/**
 * Builds the variables offered by the variable picker for a node, and a
 * preview scope so fields can show what an expression resolves to.
 */
import { getNodeDefinition } from '../nodes/registry';
import { flattenPaths, type ExpressionScope } from '../engine/expressions';
import { indexGraph, loopBodies, upstreamNodes } from '../engine/graph';
import type { ExecutionRun, JsonObject, JsonValue, Workflow, WorkflowNode } from '../types/workflow';
import { rows } from './config';

export interface VariableOption {
  expression: string;
  path: string;
  preview: string;
  type: string;
}

export interface VariableGroup {
  id: string;
  label: string;
  hint?: string;
  color?: string;
  options: VariableOption[];
}

function lastOutput(run: ExecutionRun | null, nodeId: string): { output?: JsonValue; input?: JsonValue } | null {
  if (!run) return null;
  for (let i = run.steps.length - 1; i >= 0; i -= 1) {
    const s = run.steps[i];
    if (s.nodeId === nodeId && (s.status === 'success' || s.status === 'skipped')) return { output: s.output, input: s.input };
  }
  return null;
}

function sampleFor(node: WorkflowNode, run: ExecutionRun | null): { value: JsonValue; fromRun: boolean } {
  const recorded = lastOutput(run, node.id);
  if (recorded?.output !== undefined) return { value: recorded.output, fromRun: true };
  const def = getNodeDefinition(node.type);
  return { value: def?.sampleOutput?.(node.config) ?? {}, fromRun: false };
}

function options(prefix: string, value: JsonValue): VariableOption[] {
  return flattenPaths(value, prefix)
    .filter((p) => p.path)
    .map((p) => ({ expression: `{{${p.path}}}`, path: p.path, preview: p.preview, type: p.type }));
}

export function buildVariableGroups(workflow: Workflow, nodeId: string, run: ExecutionRun | null, extra: { item?: boolean } = {}): VariableGroup[] {
  const groups: VariableGroup[] = [];
  const ancestors = upstreamNodes(workflow, nodeId);
  const index = indexGraph(workflow);
  const triggers = ancestors.filter((n) => getNodeDefinition(n.type)?.category === 'trigger');

  if (extra.item) {
    groups.push({ id: 'item', label: 'Current item', hint: 'Each list item while filtering', options: [{ expression: '{{item}}', path: 'item', preview: 'list item', type: 'object' }, { expression: '{{item.field}}', path: 'item.field', preview: 'a field of the item', type: 'string' }] });
  }

  // Loop context: is this node inside a loop body?
  for (const [loopId, body] of loopBodies(workflow, index)) {
    if (!body.has(nodeId)) continue;
    const loopNode = index.nodes.get(loopId)!;
    const recorded = run?.steps.find((s) => s.nodeId === loopId)?.resolvedConfig?.items;
    const firstItem = Array.isArray(recorded) ? recorded[0] : undefined;
    groups.push({
      id: `loop:${loopId}`,
      label: `Loop: ${loopNode.label}`,
      hint: 'The item being processed in this iteration',
      options: [
        ...options('loop.item', firstItem ?? { field: '' }),
        { expression: '{{loop.index}}', path: 'loop.index', preview: '0, 1, 2…', type: 'number' },
        { expression: '{{loop.count}}', path: 'loop.count', preview: 'total items', type: 'number' },
      ],
    });
  }

  if (triggers.length) {
    const t = triggers[0];
    const sample = sampleFor(t, run);
    groups.push({ id: 'trigger', label: 'Trigger', hint: sample.fromRun ? 'From the last run' : 'From the test payload', color: 'trigger', options: options('trigger', sample.value) });
  }

  const parents = (index.incoming.get(nodeId) ?? []).map((e) => index.nodes.get(e.source)!).filter(Boolean);
  if (parents.length === 1) {
    const sample = sampleFor(parents[0], run);
    groups.push({ id: 'input', label: 'Input', hint: `Data from "${parents[0].label}"`, options: options('input', sample.value) });
  }

  const vars: JsonObject = {};
  for (const n of ancestors) {
    if (n.type === 'setVariable') for (const r of rows(n.config.variables)) if (r.key) vars[r.key] = r.value;
  }
  if (Object.keys(vars).length) groups.push({ id: 'vars', label: 'Variables', hint: 'Set by Set Variable steps', options: options('vars', vars) });

  for (const n of ancestors) {
    const def = getNodeDefinition(n.type);
    if (!def) continue;
    const sample = sampleFor(n, run);
    groups.push({ id: `node:${n.id}`, label: n.label, hint: sample.fromRun ? 'From the last run' : 'Example output', color: def.category, options: options(`nodes.${n.key}.output`, sample.value) });
  }

  return groups.filter((g) => g.options.length > 0);
}

/** Recreates, from a recorded run, the scope a node saw — used for live expression previews. */
export function previewScope(workflow: Workflow, nodeId: string, run: ExecutionRun | null): ExpressionScope | null {
  if (!run || run.steps.length === 0) return null;
  const nodes: ExpressionScope['nodes'] = {};
  const vars: JsonObject = {};
  let trigger: JsonValue = null;
  for (const step of run.steps) {
    if (step.output === undefined) continue;
    nodes[step.nodeKey] = { output: step.output, input: step.input };
    if (step.nodeId === run.triggerNodeId) trigger = step.output;
    if (step.nodeType === 'setVariable' && step.resolvedConfig) {
      for (const r of rows(step.resolvedConfig.variables)) if (r.key) vars[r.key] = r.value;
    }
  }
  const own = run.steps.filter((s) => s.nodeId === nodeId).at(-1);
  let input: JsonValue = own?.input ?? null;
  if (!own) {
    const parent = workflow.edges.find((e) => e.target === nodeId);
    const parentNode = parent ? workflow.nodes.find((n) => n.id === parent.source) : undefined;
    if (parentNode) input = nodes[parentNode.key]?.output ?? null;
  }
  return { trigger, input, nodes, vars, execution: { id: run.id, startedAt: run.startedAt, workflowName: run.workflowName } };
}
