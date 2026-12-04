/**
 * Static workflow validation. Errors block a run; warnings are reported but allowed.
 */
import { getNodeDefinition, getOutputHandles, INPUT_HANDLE_ID } from '../nodes/registry';
import type { ConfigField, ConfigValue, ValidationIssue, ValidationResult, Workflow, WorkflowNode } from '../types/workflow';
import { group, rows } from '../lib/config';
import { collectStrings, extractReferences, hasExpression, parsePath, quoteBareExpressions, validateTemplate } from './expressions';
import { findCycleEdges, indexGraph, loopBodies, reachableFrom, upstreamNodes } from './graph';

const SCOPE_ROOTS = new Set(['trigger', 'input', 'nodes', 'vars', 'loop', 'item', 'execution']);

export function isFieldVisible(field: ConfigField, config: Record<string, ConfigValue>): boolean {
  if (!field.showWhen) return true;
  const value = config[field.showWhen.field];
  return field.showWhen.equals.some((v) => v === value);
}

export function isFieldEmpty(field: ConfigField, value: ConfigValue | undefined): boolean {
  if (value === undefined || value === null) return true;
  switch (field.type) {
    case 'keyValue':
      return rows(value).filter((r) => r.key.trim() !== '').length === 0;
    case 'conditions':
      return group(value).conditions.filter((c) => c.left.trim() !== '').length === 0;
    case 'number':
      return typeof value !== 'number' || Number.isNaN(value);
    case 'boolean':
      return false;
    default:
      return typeof value === 'string' && value.trim() === '';
  }
}

/** Parses a JSON field's text. Expressions inside string values are allowed. */
export function checkJsonField(text: string): string | null {
  if (text.trim() === '') return null;
  try {
    JSON.parse(text);
    return null;
  } catch (err) {
    // Unquoted expressions (e.g. "tags": {{trigger.tags}}) are quoted before parsing at run time.
    if (hasExpression(text)) {
      try {
        JSON.parse(quoteBareExpressions(text));
        return null;
      } catch {
        /* fall through */
      }
    }
    return (err as Error).message;
  }
}

export function nodeConfigIssues(node: WorkflowNode): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const def = getNodeDefinition(node.type);
  if (!def) return issues;
  for (const field of def.fields) {
    if (!isFieldVisible(field, node.config)) continue;
    const value = node.config[field.key];
    if (field.required && isFieldEmpty(field, value)) {
      issues.push({
        id: `cfg:${node.id}:${field.key}`,
        severity: 'error',
        code: 'missingConfig',
        message: `"${node.label}": ${field.label} is required`,
        nodeId: node.id,
        field: field.key,
      });
    }
    if (field.type === 'json' && typeof value === 'string') {
      const problem = checkJsonField(value);
      if (problem) {
        issues.push({ id: `json:${node.id}:${field.key}`, severity: 'error', code: 'invalidJson', message: `"${node.label}": ${field.label} is not valid JSON (${problem})`, nodeId: node.id, field: field.key });
      }
    }
    for (const text of collectStrings(value)) {
      for (const problem of validateTemplate(text)) {
        issues.push({ id: `expr:${node.id}:${field.key}:${problem}`, severity: 'error', code: 'invalidExpression', message: `"${node.label}": ${field.label} — ${problem}`, nodeId: node.id, field: field.key });
      }
    }
  }
  for (const message of def.validate?.(node.config) ?? []) {
    issues.push({ id: `custom:${node.id}:${message}`, severity: 'error', code: 'missingConfig', message: `"${node.label}": ${message}`, nodeId: node.id });
  }
  return issues;
}

export function validateWorkflow(workflow: Pick<Workflow, 'nodes' | 'edges'>): ValidationResult {
  const issues: ValidationIssue[] = [];
  const index = indexGraph(workflow);

  if (workflow.nodes.length === 0) {
    issues.push({ id: 'empty', severity: 'error', code: 'emptyWorkflow', message: 'The workflow is empty. Drag a trigger onto the canvas to start.' });
    return finish(issues);
  }

  // Node types
  for (const node of workflow.nodes) {
    if (!getNodeDefinition(node.type)) {
      issues.push({ id: `type:${node.id}`, severity: 'error', code: 'unknownNodeType', message: `"${node.label}" uses an unknown node type "${node.type}"`, nodeId: node.id });
    }
  }

  // Triggers
  const triggers = workflow.nodes.filter((n) => getNodeDefinition(n.type)?.category === 'trigger');
  if (triggers.length === 0) {
    issues.push({ id: 'noTrigger', severity: 'error', code: 'noTrigger', message: 'Add a trigger so the workflow knows where to start.' });
  } else if (triggers.length > 1) {
    issues.push({ id: 'multipleTriggers', severity: 'warning', code: 'multipleTriggers', message: `There are ${triggers.length} triggers. A run starts from the selected trigger, or the first one.` });
  }

  // Duplicate keys
  const keys = new Map<string, WorkflowNode>();
  for (const node of workflow.nodes) {
    const prior = keys.get(node.key);
    if (prior) {
      issues.push({ id: `key:${node.id}`, severity: 'error', code: 'duplicateKey', message: `"${node.label}" and "${prior.label}" share the key "${node.key}". Keys must be unique.`, nodeId: node.id });
    } else keys.set(node.key, node);
    if (!/^[A-Za-z_][\w]*$/.test(node.key)) {
      issues.push({ id: `keyfmt:${node.id}`, severity: 'error', code: 'duplicateKey', message: `"${node.label}" has an invalid key "${node.key}". Use letters, numbers and underscores.`, nodeId: node.id });
    }
  }

  // Connections
  const seenEdges = new Set<string>();
  for (const edge of workflow.edges) {
    const source = index.nodes.get(edge.source);
    const target = index.nodes.get(edge.target);
    if (!source || !target) {
      issues.push({ id: `edge:${edge.id}`, severity: 'error', code: 'invalidConnection', message: 'A connection points to a step that no longer exists.', edgeId: edge.id });
      continue;
    }
    const targetDef = getNodeDefinition(target.type);
    if (targetDef && targetDef.inputs === 0) {
      issues.push({ id: `edge:${edge.id}`, severity: 'error', code: 'invalidConnection', message: `"${target.label}" is a trigger and cannot receive connections.`, edgeId: edge.id, nodeId: target.id });
    }
    if (edge.targetHandle !== INPUT_HANDLE_ID) {
      issues.push({ id: `edgeh:${edge.id}`, severity: 'error', code: 'invalidConnection', message: `Connection into "${target.label}" uses an unknown input.`, edgeId: edge.id, nodeId: target.id });
    }
    const handles = getOutputHandles(source).map((h) => h.id);
    if (!handles.includes(edge.sourceHandle)) {
      issues.push({ id: `edgeo:${edge.id}`, severity: 'error', code: 'invalidConnection', message: `"${source.label}" has no output "${edge.sourceHandle}". Reconnect it.`, edgeId: edge.id, nodeId: source.id });
    }
    if (edge.source === edge.target) {
      issues.push({ id: `self:${edge.id}`, severity: 'error', code: 'cycle', message: `"${source.label}" is connected to itself.`, edgeId: edge.id, nodeId: source.id });
    }
    const sig = `${edge.source}:${edge.sourceHandle}->${edge.target}`;
    if (seenEdges.has(sig)) {
      issues.push({ id: `dup:${edge.id}`, severity: 'warning', code: 'invalidConnection', message: `Duplicate connection from "${source.label}" to "${target.label}".`, edgeId: edge.id });
    }
    seenEdges.add(sig);
  }

  // Cycles
  for (const edge of findCycleEdges(index)) {
    if (edge.source === edge.target) continue;
    const s = index.nodes.get(edge.source)!;
    const t = index.nodes.get(edge.target)!;
    issues.push({
      id: `cycle:${edge.id}`,
      severity: 'error',
      code: 'cycle',
      message: `Circular connection: "${s.label}" leads back to "${t.label}". Use a Loop node to repeat steps.`,
      edgeId: edge.id,
      nodeId: t.id,
    });
  }

  // Reachability
  const reachable = reachableFrom(index, triggers.map((t) => t.id));
  for (const node of workflow.nodes) {
    if (!reachable.has(node.id)) {
      issues.push({ id: `unreach:${node.id}`, severity: 'warning', code: 'unreachable', message: `"${node.label}" is not connected to a trigger and will never run.`, nodeId: node.id });
    }
  }

  // Inputs: non-trigger nodes need at least one incoming connection (covered by reachability), loop body mixing
  const bodies = loopBodies(workflow, index);
  for (const [loopId, body] of bodies) {
    for (const id of body) {
      const outsideIn = (index.incoming.get(id) ?? []).some((e) => e.source !== loopId && !body.has(e.source));
      if (outsideIn) {
        const n = index.nodes.get(id)!;
        issues.push({ id: `loopmix:${id}`, severity: 'warning', code: 'invalidConnection', message: `"${n.label}" is inside a loop body but also connected from outside it. It only runs inside the loop.`, nodeId: id });
      }
    }
  }

  // Configuration and expressions
  for (const node of workflow.nodes) {
    issues.push(...nodeConfigIssues(node));
    const upstreamKeys = new Set(upstreamNodes(workflow, node.id).map((n) => n.key));
    for (const text of collectStrings(node.config)) {
      for (const ref of extractReferences(text)) {
        const [root, key] = parsePath(ref);
        if (!SCOPE_ROOTS.has(root)) {
          issues.push({ id: `ref:${node.id}:${ref}`, severity: 'warning', code: 'unknownReference', message: `"${node.label}" refers to {{${ref}}}. Expressions start with trigger, input, nodes, vars, loop or item.`, nodeId: node.id });
        } else if (root === 'nodes' && key) {
          if (!keys.has(key)) {
            issues.push({ id: `ref:${node.id}:${ref}`, severity: 'warning', code: 'unknownReference', message: `"${node.label}" refers to a step "${key}" that does not exist.`, nodeId: node.id });
          } else if (!upstreamKeys.has(key) && key !== node.key) {
            issues.push({ id: `ref:${node.id}:${ref}`, severity: 'warning', code: 'unknownReference', message: `"${node.label}" uses "${key}", which does not run before it.`, nodeId: node.id });
          }
        }
      }
    }
  }

  return finish(issues);
}

function finish(issues: ValidationIssue[]): ValidationResult {
  const unique = [...new Map(issues.map((i) => [i.id, i])).values()];
  const errors = unique.filter((i) => i.severity === 'error');
  const warnings = unique.filter((i) => i.severity === 'warning');
  return { valid: errors.length === 0, errors, warnings };
}
