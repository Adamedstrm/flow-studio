import { getNodeDefinition } from '../nodes/registry';
import type { Workflow, WorkflowEdge, WorkflowNode } from '../types/workflow';

export interface GraphIndex {
  nodes: Map<string, WorkflowNode>;
  outgoing: Map<string, WorkflowEdge[]>;
  incoming: Map<string, WorkflowEdge[]>;
}

export function indexGraph(workflow: Pick<Workflow, 'nodes' | 'edges'>): GraphIndex {
  const nodes = new Map(workflow.nodes.map((n) => [n.id, n]));
  const outgoing = new Map<string, WorkflowEdge[]>();
  const incoming = new Map<string, WorkflowEdge[]>();
  for (const n of workflow.nodes) {
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
  }
  for (const e of workflow.edges) {
    if (!nodes.has(e.source) || !nodes.has(e.target)) continue;
    outgoing.get(e.source)!.push(e);
    incoming.get(e.target)!.push(e);
  }
  return { nodes, outgoing, incoming };
}

export function reachableFrom(index: GraphIndex, startIds: string[], edgeFilter?: (e: WorkflowEdge) => boolean): Set<string> {
  const seen = new Set<string>();
  const stack = [...startIds];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const e of index.outgoing.get(id) ?? []) {
      if (edgeFilter && !edgeFilter(e)) continue;
      if (!seen.has(e.target)) stack.push(e.target);
    }
  }
  return seen;
}

/** Returns the edges that close a cycle (back edges found by DFS). Empty when the graph is acyclic. */
export function findCycleEdges(index: GraphIndex): WorkflowEdge[] {
  const WHITE = 0;
  const GREY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  const back: WorkflowEdge[] = [];
  const visit = (id: string) => {
    color.set(id, GREY);
    for (const e of index.outgoing.get(id) ?? []) {
      const c = color.get(e.target) ?? WHITE;
      if (c === GREY) back.push(e);
      else if (c === WHITE) visit(e.target);
    }
    color.set(id, BLACK);
  };
  for (const id of index.nodes.keys()) if ((color.get(id) ?? WHITE) === WHITE) visit(id);
  return back;
}

/** Would adding source → target create a cycle? */
export function wouldCreateCycle(workflow: Pick<Workflow, 'nodes' | 'edges'>, source: string, target: string): boolean {
  if (source === target) return true;
  return reachableFrom(indexGraph(workflow), [target]).has(source);
}

/** Nodes that run inside a Loop body: reachable from the loop's sub-flow handles. Keyed by loop node id. */
export function loopBodies(workflow: Pick<Workflow, 'nodes' | 'edges'>, index = indexGraph(workflow)): Map<string, Set<string>> {
  const bodies = new Map<string, Set<string>>();
  for (const node of workflow.nodes) {
    const def = getNodeDefinition(node.type);
    if (!def?.subflowHandles?.length) continue;
    const starts = (index.outgoing.get(node.id) ?? []).filter((e) => def.subflowHandles!.includes(e.sourceHandle)).map((e) => e.target);
    const body = reachableFrom(index, starts);
    body.delete(node.id);
    bodies.set(node.id, body);
  }
  return bodies;
}

/** All nodes that run before `nodeId` on some path (its ancestors). */
export function upstreamNodes(workflow: Pick<Workflow, 'nodes' | 'edges'>, nodeId: string): WorkflowNode[] {
  const index = indexGraph(workflow);
  const seen = new Set<string>();
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop()!;
    for (const e of index.incoming.get(id) ?? []) {
      if (!seen.has(e.source)) {
        seen.add(e.source);
        stack.push(e.source);
      }
    }
  }
  return workflow.nodes.filter((n) => seen.has(n.id));
}

/** Topological order (Kahn). Nodes in cycles are appended at the end in original order. */
export function topologicalOrder(workflow: Pick<Workflow, 'nodes' | 'edges'>): WorkflowNode[] {
  const index = indexGraph(workflow);
  const indegree = new Map<string, number>();
  for (const n of workflow.nodes) indegree.set(n.id, (index.incoming.get(n.id) ?? []).length);
  const queue = workflow.nodes.filter((n) => indegree.get(n.id) === 0).map((n) => n.id);
  const out: WorkflowNode[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    out.push(index.nodes.get(id)!);
    for (const e of index.outgoing.get(id) ?? []) {
      indegree.set(e.target, (indegree.get(e.target) ?? 0) - 1);
      if (indegree.get(e.target) === 0) queue.push(e.target);
    }
  }
  const placed = new Set(out.map((n) => n.id));
  return [...out, ...workflow.nodes.filter((n) => !placed.has(n.id))];
}
