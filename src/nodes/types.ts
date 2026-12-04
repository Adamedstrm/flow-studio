import type { LucideIcon } from 'lucide-react';
import type { ExpressionScope } from '../engine/expressions';
import type {
  ApprovalDecision,
  ConfigField,
  HandleDefinition,
  JsonObject,
  JsonValue,
  NodeCategory,
  NodeConfig,
  NodeType,
  WorkflowNode,
} from '../types/workflow';

export interface ApprovalRequest {
  title: string;
  message: string;
  approver: string;
}

export interface LoopInfo {
  item: JsonValue;
  index: number;
  count: number;
}

/** Everything a node executor may use. Executors never touch the network or the DOM. */
export interface NodeExecutionContext {
  node: WorkflowNode;
  /** Configuration with expressions resolved (fields marked `resolve: false` keep their raw value). */
  config: JsonObject;
  rawConfig: NodeConfig;
  input: JsonValue;
  scope: ExpressionScope;
  /** Resolves a template with optional additional scope (e.g. `item` for Filter). */
  resolve: (template: string, extra?: Partial<ExpressionScope>) => JsonValue;
  log: (message: string) => void;
  setVariable: (key: string, value: JsonValue) => void;
  /** Runs the sub-graph attached to `handleId` once and returns the outputs of its last nodes. */
  runSubflow: (handleId: string, input: JsonValue, loop: LoopInfo) => Promise<JsonValue[]>;
  requestApproval: (request: ApprovalRequest) => Promise<ApprovalDecision>;
  /** Waits (scaled for simulation). Resolves early when the run is stopped. */
  wait: (ms: number) => Promise<void>;
  limits: { maxLoopIterations: number };
  now: () => Date;
  executionId: string;
}

export interface NodeExecutionResult {
  output: JsonValue;
  /** Output handles to follow. Defaults to every output handle of the node. */
  branches?: string[];
  /** Human-readable explanation of a branch decision. */
  decision?: string;
  /** Set by Return Response: becomes the run's response. */
  response?: JsonValue;
}

export interface NodeDefinition {
  type: NodeType;
  category: NodeCategory;
  label: string;
  description: string;
  icon: LucideIcon;
  /** True when the node only simulates an external system. Shown as a badge in the UI. */
  simulated?: boolean;
  /** Number of input handles (0 for triggers). */
  inputs: 0 | 1;
  outputs: HandleDefinition[] | ((config: NodeConfig) => HandleDefinition[]);
  /** Output handles whose edges form a sub-flow (Loop body) rather than normal flow. */
  subflowHandles?: string[];
  /** Waits for every incoming connection before executing (Merge). */
  waitForAllInputs?: boolean;
  fields: ConfigField[];
  defaults: () => NodeConfig;
  /** Example output, used by the variable picker before the workflow has run. */
  sampleOutput?: (config: NodeConfig) => JsonValue;
  /** Extra, node-specific validation messages. */
  validate?: (config: NodeConfig) => string[];
  /** Short summary rendered on the canvas card. */
  summary?: (config: NodeConfig) => string | undefined;
  execute: (ctx: NodeExecutionContext) => Promise<NodeExecutionResult>;
}

export interface CategoryMeta {
  id: NodeCategory;
  label: string;
  color: string;
  description: string;
}
