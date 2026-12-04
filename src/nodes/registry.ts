/**
 * Node registry. The execution engine and the editor only talk to node types
 * through this registry, so adding a node type means writing one definition
 * and registering it in `nodes/index.ts`.
 */
import type { HandleDefinition, NodeCategory, NodeType, WorkflowNode } from '../types/workflow';
import type { CategoryMeta, NodeDefinition } from './types';

export const CATEGORIES: CategoryMeta[] = [
  { id: 'trigger', label: 'Triggers', color: '#F2A93B', description: 'Start a workflow' },
  { id: 'logic', label: 'Logic', color: '#A78BFA', description: 'Branch, wait and combine' },
  { id: 'data', label: 'Data', color: '#2DD4BF', description: 'Shape and compute values' },
  { id: 'action', label: 'Actions', color: '#60A5FA', description: 'Act on other systems' },
  { id: 'ai', label: 'AI', color: '#F472B6', description: 'Understand and generate text' },
];

export function categoryMeta(id: NodeCategory): CategoryMeta {
  const meta = CATEGORIES.find((c) => c.id === id);
  if (!meta) throw new Error(`Unknown category ${id}`);
  return meta;
}

const registry = new Map<NodeType, NodeDefinition>();

export function registerNode(definition: NodeDefinition): void {
  registry.set(definition.type, definition);
}

export function getNodeDefinition(type: string): NodeDefinition | undefined {
  return registry.get(type as NodeType);
}

export function requireNodeDefinition(type: string): NodeDefinition {
  const def = getNodeDefinition(type);
  if (!def) throw new Error(`Unknown node type "${type}"`);
  return def;
}

export function listNodeDefinitions(): NodeDefinition[] {
  return [...registry.values()];
}

export function isTriggerType(type: string): boolean {
  return getNodeDefinition(type)?.category === 'trigger';
}

export function getOutputHandles(node: Pick<WorkflowNode, 'type' | 'config'>): HandleDefinition[] {
  const def = getNodeDefinition(node.type);
  if (!def) return [];
  return typeof def.outputs === 'function' ? def.outputs(node.config) : def.outputs;
}

export const INPUT_HANDLE_ID = 'in';
export const DEFAULT_OUTPUT_HANDLE_ID = 'out';
