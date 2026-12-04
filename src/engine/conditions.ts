/**
 * Condition evaluation used by IF / ELSE and Filter.
 * Values arrive already resolved; this module only compares them.
 */
import type { Condition, ConditionGroup, ConditionOperator, JsonValue } from '../types/workflow';
import { stringify } from './expressions';

export const OPERATORS: Array<{ value: ConditionOperator; label: string; unary?: boolean }> = [
  { value: 'equals', label: 'equals' },
  { value: 'notEquals', label: 'does not equal' },
  { value: 'greaterThan', label: 'is greater than' },
  { value: 'lessThan', label: 'is less than' },
  { value: 'greaterThanOrEqual', label: 'is greater than or equal to' },
  { value: 'lessThanOrEqual', label: 'is less than or equal to' },
  { value: 'contains', label: 'contains' },
  { value: 'notContains', label: 'does not contain' },
  { value: 'isEmpty', label: 'is empty', unary: true },
  { value: 'isNotEmpty', label: 'is not empty', unary: true },
];

export const OPERATOR_SYMBOL: Record<ConditionOperator, string> = {
  equals: '=',
  notEquals: '≠',
  greaterThan: '>',
  lessThan: '<',
  greaterThanOrEqual: '≥',
  lessThanOrEqual: '≤',
  contains: 'contains',
  notContains: 'does not contain',
  isEmpty: 'is empty',
  isNotEmpty: 'is not empty',
};

export function isUnary(op: ConditionOperator): boolean {
  return op === 'isEmpty' || op === 'isNotEmpty';
}

function toNumber(value: JsonValue | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  if (typeof value === 'boolean') return null;
  return null;
}

export function isEmptyValue(value: JsonValue | undefined): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}

function looseEquals(a: JsonValue | undefined, b: JsonValue | undefined): boolean {
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) return na === nb;
  if (typeof a === 'boolean' || typeof b === 'boolean') {
    return stringify(a).toLowerCase() === stringify(b).toLowerCase();
  }
  if ((a === null || a === undefined) && (b === null || b === undefined || b === '')) return true;
  if (a !== null && typeof a === 'object') return JSON.stringify(a) === (typeof b === 'string' ? b : JSON.stringify(b));
  return stringify(a) === stringify(b);
}

function contains(haystack: JsonValue | undefined, needle: JsonValue | undefined): boolean {
  if (Array.isArray(haystack)) return haystack.some((item) => looseEquals(item, needle));
  if (haystack && typeof haystack === 'object') return Object.prototype.hasOwnProperty.call(haystack, stringify(needle));
  return stringify(haystack).toLowerCase().includes(stringify(needle).toLowerCase());
}

function compare(a: JsonValue | undefined, b: JsonValue | undefined): number | null {
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) return na - nb;
  if (typeof a === 'string' && typeof b === 'string') {
    // ISO dates and plain strings compare lexicographically.
    return a.localeCompare(b);
  }
  return null;
}

export function evaluateCondition(left: JsonValue | undefined, operator: ConditionOperator, right: JsonValue | undefined): boolean {
  switch (operator) {
    case 'equals':
      return looseEquals(left, right);
    case 'notEquals':
      return !looseEquals(left, right);
    case 'greaterThan': {
      const c = compare(left, right);
      return c !== null && c > 0;
    }
    case 'lessThan': {
      const c = compare(left, right);
      return c !== null && c < 0;
    }
    case 'greaterThanOrEqual': {
      const c = compare(left, right);
      return c !== null && c >= 0;
    }
    case 'lessThanOrEqual': {
      const c = compare(left, right);
      return c !== null && c <= 0;
    }
    case 'contains':
      return contains(left, right);
    case 'notContains':
      return !contains(left, right);
    case 'isEmpty':
      return isEmptyValue(left);
    case 'isNotEmpty':
      return !isEmptyValue(left);
    default: {
      const exhaustive: never = operator;
      throw new Error(`Unknown operator ${String(exhaustive)}`);
    }
  }
}

export interface ConditionTrace {
  id: string;
  left: JsonValue | undefined;
  operator: ConditionOperator;
  right: JsonValue | undefined;
  result: boolean;
}

export interface GroupResult {
  result: boolean;
  traces: ConditionTrace[];
}

/**
 * Evaluates a condition group. `resolve` turns the raw (expression) operands into values.
 * An empty group evaluates to true for AND and false for OR.
 */
export function evaluateGroup(group: ConditionGroup, resolve: (raw: string) => JsonValue | undefined): GroupResult {
  const traces: ConditionTrace[] = group.conditions.map((c: Condition) => {
    const left = resolve(c.left);
    const right = isUnary(c.operator) ? undefined : resolve(c.right);
    return { id: c.id, left, operator: c.operator, right, result: evaluateCondition(left, c.operator, right) };
  });
  const result = group.combinator === 'or' ? traces.some((t) => t.result) : traces.every((t) => t.result);
  return { result, traces };
}

export function describeTraces(traces: ConditionTrace[], combinator: 'and' | 'or'): string {
  return traces
    .map((t) => {
      const l = JSON.stringify(t.left ?? null);
      const r = isUnary(t.operator) ? '' : ` ${JSON.stringify(t.right ?? null)}`;
      return `${l} ${OPERATOR_SYMBOL[t.operator]}${r} → ${t.result}`;
    })
    .join(combinator === 'or' ? ' OR ' : ' AND ');
}
