/**
 * Core domain types for Flow Studio.
 *
 * These types are intentionally free of any React / React Flow concerns so the
 * execution engine, persistence and import/export layers can be used (and
 * tested) without a browser.
 */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type NodeCategory = 'trigger' | 'logic' | 'data' | 'action' | 'ai';

export type NodeType =
  // Triggers
  | 'manualTrigger'
  | 'webhookTrigger'
  | 'scheduleTrigger'
  | 'eventTrigger'
  // Logic
  | 'ifElse'
  | 'switch'
  | 'filter'
  | 'delay'
  | 'merge'
  | 'loop'
  // Data
  | 'setVariable'
  | 'transformData'
  | 'jsonParser'
  | 'mathOperation'
  | 'textFormatter'
  // Actions
  | 'httpRequest'
  | 'sendEmail'
  | 'sendSms'
  | 'createTicket'
  | 'updateRecord'
  | 'sendNotification'
  | 'requireApproval'
  | 'returnResponse'
  // AI
  | 'aiAgent'
  | 'intentClassification'
  | 'knowledgeLookup'
  | 'textExtraction';

export interface XYPosition {
  x: number;
  y: number;
}

/** A row in a key/value list field. `id` keeps rows (and handles derived from them) stable. */
export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
}

export type ConditionOperator =
  | 'equals'
  | 'notEquals'
  | 'greaterThan'
  | 'lessThan'
  | 'greaterThanOrEqual'
  | 'lessThanOrEqual'
  | 'contains'
  | 'notContains'
  | 'isEmpty'
  | 'isNotEmpty';

export interface Condition {
  id: string;
  left: string;
  operator: ConditionOperator;
  right: string;
}

export interface ConditionGroup {
  combinator: 'and' | 'or';
  conditions: Condition[];
}

/** Values that can be stored in a node configuration. */
export type ConfigValue =
  | string
  | number
  | boolean
  | KeyValueRow[]
  | ConditionGroup
  | null;

export type NodeConfig = Record<string, ConfigValue>;

export interface WorkflowNode {
  id: string;
  type: NodeType;
  /** Stable, human-readable identifier used in expressions: {{nodes.<key>.output}} */
  key: string;
  label: string;
  position: XYPosition;
  config: NodeConfig;
  notes?: string;
  disabled?: boolean;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  schemaVersion: 1;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  createdAt: string;
  updatedAt: string;
  templateId?: string;
}

/* ------------------------------------------------------------------------- */
/* Configuration schema                                                       */
/* ------------------------------------------------------------------------- */

interface BaseField {
  key: string;
  label: string;
  help?: string;
  required?: boolean;
  /**
   * When false, the engine does not resolve {{expressions}} before calling the
   * node executor. Used by fields that are evaluated per item (Filter, Loop).
   */
  resolve?: boolean;
  /** Only show the field when another field has one of the given values. */
  showWhen?: { field: string; equals: Array<string | boolean> };
}

export interface TextField extends BaseField {
  type: 'text' | 'textarea' | 'expression';
  placeholder?: string;
}
export interface NumberField extends BaseField {
  type: 'number';
  min?: number;
  max?: number;
  step?: number;
}
export interface SelectField extends BaseField {
  type: 'select';
  options: Array<{ value: string; label: string }>;
}
export interface BooleanField extends BaseField {
  type: 'boolean';
}
export interface JsonField extends BaseField {
  type: 'json';
}
export interface KeyValueField extends BaseField {
  type: 'keyValue';
  keyLabel?: string;
  valueLabel?: string;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  /** Text for the add-row button, e.g. "Add case". */
  addLabel?: string;
}
export interface ConditionsField extends BaseField {
  type: 'conditions';
}

export type ConfigField =
  | TextField
  | NumberField
  | SelectField
  | BooleanField
  | JsonField
  | KeyValueField
  | ConditionsField;

export interface HandleDefinition {
  id: string;
  label?: string;
  /** Visual tone for branch handles. */
  tone?: 'default' | 'success' | 'danger' | 'muted';
}

/* ------------------------------------------------------------------------- */
/* Execution                                                                  */
/* ------------------------------------------------------------------------- */

export type NodeRunStatus = 'idle' | 'running' | 'success' | 'failed' | 'skipped' | 'awaitingApproval';

export type WorkflowRunStatus = 'running' | 'paused' | 'awaitingApproval' | 'success' | 'failed' | 'stopped';

export interface NodeExecutionRecord {
  /** Unique per execution of a node (a node inside a loop runs several times). */
  id: string;
  nodeId: string;
  nodeKey: string;
  nodeLabel: string;
  nodeType: NodeType;
  status: NodeRunStatus;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  input: JsonValue;
  output?: JsonValue;
  /** Fully resolved configuration used for this execution. */
  resolvedConfig?: JsonObject;
  error?: string;
  /** Human-readable explanation of a branch decision (IF, Switch, Approval). */
  decision?: string;
  /** Output handles that received data. */
  branches?: string[];
  /** Loop iteration this execution belongs to, if any. */
  iteration?: number;
  simulated?: boolean;
  logs?: string[];
}

export interface ExecutionRun {
  id: string;
  workflowId: string;
  workflowName: string;
  status: WorkflowRunStatus;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  triggerNodeId?: string;
  steps: NodeExecutionRecord[];
  /** Final status per node id (last execution wins). */
  nodeStatus: Record<string, NodeRunStatus>;
  /** Status per edge id: 'taken' when data flowed along it, 'skipped' when the branch was not followed. */
  edgeStatus: Record<string, 'taken' | 'skipped'>;
  error?: string;
  /** Data returned by a Return Response node, if any. */
  response?: JsonValue;
  /** Validation warnings present when the run started. */
  warnings: string[];
}

export type ApprovalDecision = 'approved' | 'rejected';

export interface PendingApproval {
  runId: string;
  nodeId: string;
  stepId: string;
  title: string;
  message: string;
  approver: string;
  requestedAt: string;
}

/* ------------------------------------------------------------------------- */
/* Validation                                                                 */
/* ------------------------------------------------------------------------- */

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  id: string;
  severity: ValidationSeverity;
  code:
    | 'noTrigger'
    | 'multipleTriggers'
    | 'invalidConnection'
    | 'missingConfig'
    | 'unreachable'
    | 'cycle'
    | 'duplicateKey'
    | 'invalidExpression'
    | 'unknownReference'
    | 'unknownNodeType'
    | 'invalidJson'
    | 'emptyWorkflow';
  message: string;
  nodeId?: string;
  edgeId?: string;
  field?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}
