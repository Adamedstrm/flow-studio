import '../nodes';
import { requireNodeDefinition } from '../nodes/registry';
import type { NodeConfig, NodeType, Workflow, WorkflowEdge, WorkflowNode } from '../types/workflow';

export function node(key: string, type: NodeType, config: NodeConfig = {}, label = key): WorkflowNode {
  return { id: key, key, type, label, position: { x: 0, y: 0 }, config: { ...requireNodeDefinition(type).defaults(), ...config } };
}

export function edge(source: string, target: string, sourceHandle = 'out'): WorkflowEdge {
  return { id: `${source}:${sourceHandle}->${target}`, source, sourceHandle, target, targetHandle: 'in' };
}

export function workflow(nodes: WorkflowNode[], edges: WorkflowEdge[], name = 'Test'): Workflow {
  return { id: 'wf_test', name, description: '', schemaVersion: 1, nodes, edges, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
}

export function trigger(payload: unknown, key = 'trigger_node'): WorkflowNode {
  return node(key, 'manualTrigger', { payload: JSON.stringify(payload) });
}

export const fast = { delayScale: 0, stepDelayMs: 0 } as const;

export function cond(left: string, operator: string, right = '') {
  return { id: `${left}${operator}${right}`, left, operator, right } as { id: string; left: string; operator: never; right: string };
}

export function ifNode(key: string, conditions: ReturnType<typeof cond>[], combinator: 'and' | 'or' = 'and') {
  return node(key, 'ifElse', { conditions: { combinator, conditions } });
}

export function executedKeys(run: { steps: Array<{ nodeKey: string }> }): string[] {
  return run.steps.map((s) => s.nodeKey);
}
