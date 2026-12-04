/**
 * Workflow execution engine.
 *
 * Model: data flows along connections as "activations". Each executed node
 * sends data along the output handles it chose (its branches) and a *skip*
 * signal along the others. A node runs as soon as data reaches it; it is
 * marked skipped when every incoming connection was skipped. Nodes that
 * declare `waitForAllInputs` (Merge) wait until each incoming connection has
 * either delivered data or been skipped.
 *
 * Loop bodies run as sub-flows: the Loop node calls `ctx.runSubflow`, which
 * runs the nodes reachable from its "Each item" handle once per item.
 *
 * Safety: every run is bounded by `maxSteps` node executions and loops by
 * `maxLoopIterations`, so a bad graph cannot hang the browser.
 */
import '../nodes';
import { getNodeDefinition, getOutputHandles } from '../nodes/registry';
import type { ApprovalRequest, LoopInfo, NodeDefinition, NodeExecutionContext } from '../nodes/types';
import type {
  ApprovalDecision,
  ExecutionRun,
  JsonObject,
  JsonValue,
  NodeExecutionRecord,
  PendingApproval,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
} from '../types/workflow';
import { uid } from '../lib/ids';
import { quoteBareExpressions, resolveDeep, resolveTemplate, type ExpressionScope } from './expressions';
import { indexGraph, loopBodies, type GraphIndex } from './graph';
import { validateWorkflow } from './validation';

export interface ExecutionOptions {
  triggerNodeId?: string;
  /** Overrides the trigger's configured payload. */
  triggerPayload?: JsonValue;
  /** Pause between nodes so the canvas can show progress. 0 in tests. */
  stepDelayMs?: number;
  /** Multiplier applied to waits requested by nodes (Delay, simulated latency). */
  delayScale?: number;
  /** Upper bound for a single simulated wait. */
  maxWaitMs?: number;
  maxSteps?: number;
  maxLoopIterations?: number;
  skipValidation?: boolean;
  onUpdate?: (run: ExecutionRun) => void;
  onApprovalRequested?: (approval: PendingApproval) => void;
  now?: () => Date;
  runId?: string;
}

export const DEFAULT_LIMITS = { maxSteps: 1000, maxLoopIterations: 1000 };

class StopSignal extends Error {
  constructor() {
    super('Stopped by user');
  }
}

class LimitError extends Error {}

class NodeFailure extends Error {
  constructor(
    message: string,
    readonly nodeId: string,
  ) {
    super(message);
  }
}

type Activation = { nodeId: string; edgeId?: string; kind: 'data' | 'skip'; value?: JsonValue };

interface GraphScope {
  /** Nodes that may run in this pass. */
  members: Set<string>;
  /** Loop node that owns this sub-flow, if any. */
  owner?: string;
  loop?: LoopInfo;
  iteration?: number;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class WorkflowExecution {
  readonly run: ExecutionRun;
  private readonly workflow: Workflow;
  private readonly options: Required<Pick<ExecutionOptions, 'stepDelayMs' | 'delayScale' | 'maxWaitMs' | 'maxSteps' | 'maxLoopIterations'>> & ExecutionOptions;
  private readonly index: GraphIndex;
  private readonly bodies: Map<string, Set<string>>;
  private readonly bodyMembers: Set<string>;
  private stepCount = 0;
  private paused = false;
  private stopped = false;
  private resumeWaiters: Array<() => void> = [];
  private stopListeners = new Set<() => void>();
  private approvalResolvers = new Map<string, (d: ApprovalDecision) => void>();
  private pendingApprovals = new Map<string, PendingApproval>();
  private vars: JsonObject = {};
  private nodeData: ExpressionScope['nodes'] = {};
  private triggerOutput: JsonValue = null;

  constructor(workflow: Workflow, options: ExecutionOptions = {}) {
    this.workflow = clone(workflow);
    this.options = {
      stepDelayMs: 0,
      delayScale: 1,
      maxWaitMs: 1500,
      maxSteps: DEFAULT_LIMITS.maxSteps,
      maxLoopIterations: DEFAULT_LIMITS.maxLoopIterations,
      ...options,
    };
    this.index = indexGraph(this.workflow);
    this.bodies = loopBodies(this.workflow, this.index);
    this.bodyMembers = new Set([...this.bodies.values()].flatMap((s) => [...s]));
    this.run = {
      id: options.runId ?? uid('run_'),
      workflowId: workflow.id,
      workflowName: workflow.name,
      status: 'running',
      startedAt: this.now().toISOString(),
      steps: [],
      nodeStatus: {},
      edgeStatus: {},
      warnings: [],
    };
  }

  /* --------------------------------------------------------------- controls */

  pause(): void {
    if (this.isFinished() || this.paused) return;
    this.paused = true;
    if (this.run.status === 'running') this.run.status = 'paused';
    this.emit();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (this.run.status === 'paused') this.run.status = this.pendingApprovals.size ? 'awaitingApproval' : 'running';
    const waiters = this.resumeWaiters;
    this.resumeWaiters = [];
    waiters.forEach((w) => w());
    this.emit();
  }

  stop(): void {
    if (this.isFinished()) return;
    this.stopped = true;
    this.paused = false;
    this.resumeWaiters.splice(0).forEach((w) => w());
    this.stopListeners.forEach((l) => l());
    this.stopListeners.clear();
  }

  resolveApproval(nodeId: string, decision: ApprovalDecision): boolean {
    const resolver = this.approvalResolvers.get(nodeId);
    if (!resolver) return false;
    this.approvalResolvers.delete(nodeId);
    this.pendingApprovals.delete(nodeId);
    resolver(decision);
    return true;
  }

  getPendingApprovals(): PendingApproval[] {
    return [...this.pendingApprovals.values()];
  }

  isPaused(): boolean {
    return this.paused;
  }

  private isFinished(): boolean {
    return ['success', 'failed', 'stopped'].includes(this.run.status);
  }

  /* --------------------------------------------------------------- running */

  async start(): Promise<ExecutionRun> {
    try {
      if (!this.options.skipValidation) {
        const validation = validateWorkflow(this.workflow);
        this.run.warnings = validation.warnings.map((w) => w.message);
        if (!validation.valid) {
          throw new Error(`The workflow has ${validation.errors.length} problem${validation.errors.length === 1 ? '' : 's'} to fix before it can run: ${validation.errors.map((e) => e.message).join(' · ')}`);
        }
      }
      const trigger = this.pickTrigger();
      this.run.triggerNodeId = trigger.id;
      this.emit();

      const members = new Set(this.workflow.nodes.map((n) => n.id).filter((id) => !this.bodyMembers.has(id)));
      await this.runGraph([{ nodeId: trigger.id, kind: 'data', value: this.options.triggerPayload ?? {} }], { members });

      for (const node of this.workflow.nodes) {
        if (!this.run.nodeStatus[node.id]) this.run.nodeStatus[node.id] = 'skipped';
      }
      this.finish('success');
    } catch (err) {
      if (err instanceof StopSignal || this.stopped) {
        this.markRunningSteps('skipped', 'Stopped by user');
        this.finish('stopped', 'Stopped by user');
      } else if (err instanceof LimitError) {
        this.markRunningSteps('failed', err.message);
        this.finish('failed', err.message);
      } else if (err instanceof NodeFailure) {
        this.finish('failed', err.message);
      } else {
        this.finish('failed', (err as Error).message);
      }
    }
    return clone(this.run);
  }

  private pickTrigger(): WorkflowNode {
    const triggers = this.workflow.nodes.filter((n) => getNodeDefinition(n.type)?.category === 'trigger');
    const chosen = triggers.find((t) => t.id === this.options.triggerNodeId) ?? triggers[0];
    if (!chosen) throw new Error('The workflow has no trigger.');
    return chosen;
  }

  private finish(status: ExecutionRun['status'], error?: string) {
    this.run.status = status;
    if (error) this.run.error = error;
    const end = this.now();
    this.run.finishedAt = end.toISOString();
    this.run.durationMs = end.getTime() - new Date(this.run.startedAt).getTime();
    this.pendingApprovals.clear();
    this.emit();
  }

  private markRunningSteps(status: 'skipped' | 'failed', message: string) {
    for (const step of this.run.steps) {
      if (step.status === 'running' || step.status === 'awaitingApproval') {
        step.status = status;
        step.error = message;
        step.finishedAt = this.now().toISOString();
        step.durationMs = new Date(step.finishedAt).getTime() - new Date(step.startedAt).getTime();
        this.run.nodeStatus[step.nodeId] = status;
      }
    }
  }

  /** Which incoming connections of `nodeId` can still deliver something in this pass. */
  private relevantIncoming(nodeId: string, scope: GraphScope, live: Set<string>): WorkflowEdge[] {
    return (this.index.incoming.get(nodeId) ?? []).filter((e) => {
      if (e.source === scope.owner) return this.isSubflowEdge(e);
      if (!scope.members.has(e.source) || !live.has(e.source)) return false;
      return !this.isSubflowEdge(e);
    });
  }

  private isSubflowEdge(edge: WorkflowEdge): boolean {
    const src = this.index.nodes.get(edge.source);
    const def = src ? getNodeDefinition(src.type) : undefined;
    return !!def?.subflowHandles?.includes(edge.sourceHandle);
  }

  /** Nodes reachable from the start activations inside this pass. */
  private liveNodes(starts: Activation[], scope: GraphScope): Set<string> {
    const live = new Set<string>();
    const stack = starts.map((s) => s.nodeId);
    while (stack.length) {
      const id = stack.pop()!;
      if (live.has(id) || !scope.members.has(id)) continue;
      live.add(id);
      for (const e of this.index.outgoing.get(id) ?? []) {
        if (!this.isSubflowEdge(e) && !live.has(e.target)) stack.push(e.target);
      }
    }
    return live;
  }

  private async runGraph(starts: Activation[], scope: GraphScope): Promise<JsonValue[]> {
    const live = this.liveNodes(starts, scope);
    const arrivals = new Map<string, Map<string, Activation>>();
    const queue: Activation[] = [...starts];
    const terminal: JsonValue[] = [];

    while (queue.length) {
      await this.checkpoint();
      const act = queue.shift()!;
      const node = this.index.nodes.get(act.nodeId);
      if (!node || !scope.members.has(node.id)) continue;
      const def = getNodeDefinition(node.type);
      if (!def) throw new NodeFailure(`"${node.label}" uses an unknown node type "${node.type}"`, node.id);

      const incoming = this.relevantIncoming(node.id, scope, live);
      if (act.edgeId) {
        const map = arrivals.get(node.id) ?? new Map<string, Activation>();
        map.set(act.edgeId, act);
        arrivals.set(node.id, map);
      }
      const arrived = arrivals.get(node.id) ?? new Map<string, Activation>();
      const allResolved = incoming.every((e) => arrived.has(e.id));

      if (def.waitForAllInputs) {
        if (!allResolved) continue;
        const data = incoming.map((e) => arrived.get(e.id)!).filter((a) => a.kind === 'data');
        arrivals.delete(node.id);
        if (data.length === 0) this.skipNode(node, scope, queue, live);
        else await this.executeNode(node, def, data.map((a) => a.value ?? null), scope, queue, terminal, live);
        continue;
      }

      if (act.kind === 'data') {
        await this.executeNode(node, def, act.value ?? null, scope, queue, terminal, live);
      } else if (allResolved && [...arrived.values()].every((a) => a.kind === 'skip')) {
        arrivals.delete(node.id);
        this.skipNode(node, scope, queue, live);
      }
    }
    return terminal;
  }

  private skipNode(node: WorkflowNode, scope: GraphScope, queue: Activation[], live: Set<string>) {
    if (!this.run.nodeStatus[node.id] || this.run.nodeStatus[node.id] === 'idle') this.run.nodeStatus[node.id] = 'skipped';
    for (const edge of this.outgoingInScope(node.id, scope, live)) {
      if (this.run.edgeStatus[edge.id] !== 'taken') this.run.edgeStatus[edge.id] = 'skipped';
      queue.push({ nodeId: edge.target, edgeId: edge.id, kind: 'skip' });
    }
  }

  private outgoingInScope(nodeId: string, scope: GraphScope, live: Set<string>): WorkflowEdge[] {
    return (this.index.outgoing.get(nodeId) ?? []).filter((e) => !this.isSubflowEdge(e) && scope.members.has(e.target) && live.has(e.target));
  }

  private scopeFor(input: JsonValue, scope: GraphScope): ExpressionScope {
    return {
      trigger: this.triggerOutput,
      input,
      nodes: this.nodeData,
      vars: this.vars,
      loop: scope.loop,
      execution: { id: this.run.id, startedAt: this.run.startedAt, workflowName: this.run.workflowName },
    };
  }

  private resolveConfig(node: WorkflowNode, def: NodeDefinition, exprScope: ExpressionScope): JsonObject {
    const resolved: JsonObject = {};
    const fieldByKey = new Map(def.fields.map((f) => [f.key, f]));
    for (const [key, raw] of Object.entries(node.config)) {
      const field = fieldByKey.get(key);
      if (field?.resolve === false) {
        resolved[key] = raw as JsonValue;
        continue;
      }
      if (field?.type === 'json' && typeof raw === 'string') {
        resolved[key] = this.resolveJsonText(raw, field.label, exprScope);
        continue;
      }
      resolved[key] = resolveDeep(raw, exprScope);
    }
    return resolved;
  }

  private resolveJsonText(text: string, label: string, exprScope: ExpressionScope): JsonValue {
    if (text.trim() === '') return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      try {
        parsed = JSON.parse(quoteBareExpressions(text));
      } catch (err) {
        throw new Error(`${label} is not valid JSON: ${(err as Error).message}`);
      }
    }
    return resolveDeep(parsed, exprScope);
  }

  private async executeNode(
    node: WorkflowNode,
    def: NodeDefinition,
    input: JsonValue,
    scope: GraphScope,
    queue: Activation[],
    terminal: JsonValue[],
    live: Set<string>,
  ): Promise<void> {
    await this.checkpoint();
    this.stepCount += 1;
    if (this.stepCount > this.options.maxSteps) {
      throw new LimitError(`Execution limit reached: more than ${this.options.maxSteps} steps ran. The workflow may contain an endless loop.`);
    }

    const started = this.now();
    const record: NodeExecutionRecord = {
      id: uid('step_'),
      nodeId: node.id,
      nodeKey: node.key,
      nodeLabel: node.label,
      nodeType: node.type,
      status: 'running',
      startedAt: started.toISOString(),
      input: clone(input),
      iteration: scope.iteration,
      simulated: def.simulated,
      logs: [],
    };
    this.run.steps.push(record);
    this.run.nodeStatus[node.id] = 'running';
    this.emit();
    if (this.options.stepDelayMs > 0) await this.sleep(this.options.stepDelayMs);
    await this.checkpoint();

    const exprScope = this.scopeFor(input, scope);
    let outputs: string[];
    let output: JsonValue;
    try {
      if (node.disabled) {
        output = input;
        outputs = getOutputHandles(node).map((h) => h.id).filter((h) => !def.subflowHandles?.includes(h));
        record.decision = 'Disabled: input passed through unchanged';
        record.status = 'skipped';
      } else {
        const config = this.resolveConfig(node, def, exprScope);
        record.resolvedConfig = clone(config);
        const ctx: NodeExecutionContext = {
          node,
          config,
          rawConfig: node.config,
          input,
          scope: exprScope,
          resolve: (template, extra) => resolveTemplate(template, { ...exprScope, ...extra }),
          log: (message) => {
            record.logs!.push(message);
          },
          setVariable: (key, value) => {
            this.vars[key] = value;
          },
          runSubflow: (handleId, itemInput, loop) => this.runSubflow(node, handleId, itemInput, loop),
          requestApproval: (request) => this.requestApproval(node, record, request),
          wait: (ms) => this.sleep(Math.min(ms * this.options.delayScale, this.options.maxWaitMs)),
          limits: { maxLoopIterations: this.options.maxLoopIterations },
          now: () => this.now(),
          executionId: this.run.id,
        };
        const result = await def.execute(ctx);
        if (this.stopped) throw new StopSignal();
        output = result.output;
        const declared = getOutputHandles(node).map((h) => h.id).filter((h) => !def.subflowHandles?.includes(h));
        outputs = result.branches ?? declared;
        record.decision = result.decision;
        if (result.response !== undefined) this.run.response = clone(result.response);
        record.status = 'success';
      }
    } catch (err) {
      if (err instanceof StopSignal || this.stopped) throw new StopSignal();
      if (err instanceof LimitError || err instanceof NodeFailure) {
        // Failure inside a loop body: mark the loop step failed too.
        this.completeStep(record, 'failed', err.message);
        throw err;
      }
      const message = (err as Error).message || String(err);
      this.completeStep(record, 'failed', message);
      throw new NodeFailure(`"${node.label}" failed: ${message}`, node.id);
    }

    record.output = clone(output);
    record.branches = outputs;
    this.completeStep(record, record.status);
    if (def.category === 'trigger') this.triggerOutput = output;
    this.nodeData[node.key] = { output, input };

    const edges = this.outgoingInScope(node.id, scope, live);
    let delivered = 0;
    for (const edge of edges) {
      if (outputs.includes(edge.sourceHandle)) {
        this.run.edgeStatus[edge.id] = 'taken';
        queue.push({ nodeId: edge.target, edgeId: edge.id, kind: 'data', value: output });
        delivered += 1;
      } else {
        if (this.run.edgeStatus[edge.id] !== 'taken') this.run.edgeStatus[edge.id] = 'skipped';
        queue.push({ nodeId: edge.target, edgeId: edge.id, kind: 'skip' });
      }
    }
    if (delivered === 0) terminal.push(output);
    this.emit();
  }

  private completeStep(record: NodeExecutionRecord, status: NodeExecutionRecord['status'], error?: string) {
    const end = this.now();
    record.status = status;
    if (error) record.error = error;
    record.finishedAt = end.toISOString();
    record.durationMs = end.getTime() - new Date(record.startedAt).getTime();
    this.run.nodeStatus[record.nodeId] = status;
    this.emit();
  }

  private async runSubflow(loopNode: WorkflowNode, handleId: string, input: JsonValue, loop: LoopInfo): Promise<JsonValue[]> {
    const body = this.bodies.get(loopNode.id) ?? new Set<string>();
    // Nested loop bodies run inside their own loop node, not here.
    const nested = new Set<string>();
    for (const id of body) for (const inner of this.bodies.get(id) ?? []) nested.add(inner);
    const members = new Set([...body].filter((id) => !nested.has(id)));
    const starts: Activation[] = (this.index.outgoing.get(loopNode.id) ?? [])
      .filter((e) => e.sourceHandle === handleId && members.has(e.target))
      .map((e) => {
        this.run.edgeStatus[e.id] = 'taken';
        return { nodeId: e.target, edgeId: e.id, kind: 'data' as const, value: input };
      });
    if (starts.length === 0) return [input];
    return this.runGraph(starts, { members, owner: loopNode.id, loop, iteration: loop.index });
  }

  private async requestApproval(node: WorkflowNode, record: NodeExecutionRecord, request: ApprovalRequest): Promise<ApprovalDecision> {
    const pending: PendingApproval = {
      runId: this.run.id,
      nodeId: node.id,
      stepId: record.id,
      title: request.title,
      message: request.message,
      approver: request.approver,
      requestedAt: this.now().toISOString(),
    };
    record.status = 'awaitingApproval';
    this.run.nodeStatus[node.id] = 'awaitingApproval';
    this.run.status = 'awaitingApproval';
    this.pendingApprovals.set(node.id, pending);
    this.emit();
    this.options.onApprovalRequested?.(pending);
    const decision = await new Promise<ApprovalDecision>((resolve, reject) => {
      this.approvalResolvers.set(node.id, resolve);
      const onStop = () => reject(new StopSignal());
      this.stopListeners.add(onStop);
    });
    record.status = 'running';
    this.run.nodeStatus[node.id] = 'running';
    this.run.status = this.paused ? 'paused' : 'running';
    this.emit();
    return decision;
  }

  private async checkpoint(): Promise<void> {
    if (this.stopped) throw new StopSignal();
    while (this.paused) {
      await new Promise<void>((resolve) => this.resumeWaiters.push(resolve));
      if (this.stopped) throw new StopSignal();
    }
  }

  private sleep(ms: number): Promise<void> {
    if (ms <= 0 || this.stopped) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.stopListeners.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.stopListeners.add(done);
    });
  }

  private now(): Date {
    return this.options.now ? this.options.now() : new Date();
  }

  private emit() {
    this.options.onUpdate?.(clone(this.run));
  }
}

/** Convenience wrapper: runs a workflow to completion. */
export async function executeWorkflow(workflow: Workflow, options: ExecutionOptions = {}): Promise<ExecutionRun> {
  return new WorkflowExecution(workflow, options).start();
}
