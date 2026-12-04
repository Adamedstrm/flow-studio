/**
 * Variable resolution engine.
 *
 * Expressions use a mustache-style syntax: `{{trigger.order.total}}`.
 * A path may be followed by safe, predefined filters:
 *   `{{trigger.customer.name | upper}}`, `{{input.amount | round:2}}`,
 *   `{{nodes.lookup.output.title | default:"n/a"}}`.
 *
 * Nothing here evaluates code: paths are walked property by property and
 * filters come from a fixed whitelist.
 */
import type { JsonObject, JsonValue } from '../types/workflow';

export interface ExpressionScope {
  trigger: JsonValue;
  input: JsonValue;
  nodes: Record<string, { output: JsonValue; input?: JsonValue }>;
  vars: JsonObject;
  /** Present while executing inside a Loop body. */
  loop?: { item: JsonValue; index: number; count: number };
  /** Present while evaluating per-item fields (Filter). */
  item?: JsonValue;
  execution?: { id: string; startedAt: string; workflowName: string };
}

const EXPRESSION_RE = /\{\{([^{}]*)\}\}/g;
const SINGLE_EXPRESSION_RE = /^\s*\{\{([^{}]*)\}\}\s*$/;

/** Splits a path like `order.items[0].sku` into ['order', 'items', '0', 'sku']. */
export function parsePath(path: string): string[] {
  const segments: string[] = [];
  const re = /([^.[\]]+)|\[(\d+|"[^"]*"|'[^']*')\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path)) !== null) {
    if (m[1] !== undefined) segments.push(m[1].trim());
    else if (m[2] !== undefined) segments.push(m[2].replace(/^["']|["']$/g, ''));
  }
  return segments.filter((s) => s.length > 0);
}

export function getPath(source: unknown, path: string | string[]): JsonValue | undefined {
  const segments = Array.isArray(path) ? path : parsePath(path);
  let current: unknown = source;
  for (const segment of segments) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      if (segment === 'length') {
        current = current.length;
        continue;
      }
      const index = Number(segment);
      if (!Number.isInteger(index)) return undefined;
      current = current[index < 0 ? current.length + index : index];
    } else if (typeof current === 'object') {
      if (!Object.prototype.hasOwnProperty.call(current, segment)) return undefined;
      current = (current as Record<string, unknown>)[segment];
    } else if (typeof current === 'string' && segment === 'length') {
      current = current.length;
    } else {
      return undefined;
    }
  }
  return current as JsonValue | undefined;
}

/** Writes a value at a dotted path, creating intermediate objects. Returns a new object. */
export function setPath(target: JsonObject, path: string, value: JsonValue): JsonObject {
  const segments = parsePath(path);
  if (segments.length === 0) return target;
  const root: JsonObject = { ...target };
  let cursor: JsonObject = root;
  segments.forEach((segment, i) => {
    if (i === segments.length - 1) {
      cursor[segment] = value;
      return;
    }
    const next = cursor[segment];
    const copy: JsonObject = next && typeof next === 'object' && !Array.isArray(next) ? { ...next } : {};
    cursor[segment] = copy;
    cursor = copy;
  });
  return root;
}

export function stringify(value: JsonValue | undefined): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

interface ParsedExpression {
  path: string;
  filters: Array<{ name: string; arg?: string }>;
}

export function parseExpression(body: string): ParsedExpression {
  const parts = splitOutsideQuotes(body, '|');
  const path = (parts.shift() ?? '').trim();
  const filters = parts.map((raw) => {
    const trimmed = raw.trim();
    const colon = trimmed.indexOf(':');
    if (colon === -1) return { name: trimmed };
    return {
      name: trimmed.slice(0, colon).trim(),
      arg: trimmed.slice(colon + 1).trim().replace(/^["']|["']$/g, ''),
    };
  });
  return { path, filters };
}

function splitOutsideQuotes(text: string, separator: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote: string | null = null;
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = null;
      current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === separator) {
      out.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out;
}

export const EXPRESSION_FILTERS = ['upper', 'lower', 'trim', 'json', 'length', 'round', 'default', 'number', 'string', 'first', 'last'] as const;
type FilterName = (typeof EXPRESSION_FILTERS)[number];

function applyFilter(value: JsonValue | undefined, name: string, arg?: string): JsonValue | undefined {
  switch (name as FilterName) {
    case 'upper':
      return stringify(value).toUpperCase();
    case 'lower':
      return stringify(value).toLowerCase();
    case 'trim':
      return stringify(value).trim();
    case 'json':
      return JSON.stringify(value ?? null);
    case 'length':
      if (Array.isArray(value) || typeof value === 'string') return value.length;
      if (value && typeof value === 'object') return Object.keys(value).length;
      return 0;
    case 'round': {
      const n = Number(value);
      if (!Number.isFinite(n)) return value;
      const digits = arg ? Number(arg) : 0;
      const f = 10 ** (Number.isFinite(digits) ? digits : 0);
      return Math.round(n * f) / f;
    }
    case 'default':
      return value === undefined || value === null || value === '' ? (arg ?? '') : value;
    case 'number': {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    }
    case 'string':
      return stringify(value);
    case 'first':
      return Array.isArray(value) ? value[0] : value;
    case 'last':
      return Array.isArray(value) ? value[value.length - 1] : value;
    default:
      throw new ExpressionError(`Unknown filter "${name}"`);
  }
}

export class ExpressionError extends Error {}

function scopeRoot(scope: ExpressionScope): Record<string, unknown> {
  return {
    trigger: scope.trigger,
    input: scope.input,
    nodes: scope.nodes,
    vars: scope.vars,
    loop: scope.loop,
    item: scope.item,
    execution: scope.execution,
  };
}

export function evaluateExpression(body: string, scope: ExpressionScope): JsonValue | undefined {
  const { path, filters } = parseExpression(body);
  if (!path) throw new ExpressionError('Empty expression');
  let value = getPath(scopeRoot(scope), path);
  for (const filter of filters) value = applyFilter(value, filter.name, filter.arg);
  return value;
}

/**
 * Resolves a template string.
 * - A string that is exactly one expression returns the raw value (numbers stay numbers, objects stay objects).
 * - Otherwise each expression is interpolated as text.
 */
export function resolveTemplate(template: string, scope: ExpressionScope): JsonValue {
  const single = SINGLE_EXPRESSION_RE.exec(template);
  if (single) {
    const value = evaluateExpression(single[1], scope);
    return value === undefined ? null : value;
  }
  if (!template.includes('{{')) return template;
  return template.replace(EXPRESSION_RE, (_match, body: string) => stringify(evaluateExpression(body, scope)));
}

/** Deeply resolves expressions in any JSON-like value. */
export function resolveDeep(value: unknown, scope: ExpressionScope): JsonValue {
  if (typeof value === 'string') return resolveTemplate(value, scope);
  if (Array.isArray(value)) return value.map((v) => resolveDeep(v, scope));
  if (value && typeof value === 'object') {
    const out: JsonObject = {};
    for (const [k, v] of Object.entries(value)) out[k] = resolveDeep(v, scope);
    return out;
  }
  if (value === undefined) return null;
  return value as JsonValue;
}

export function hasExpression(text: string): boolean {
  return /\{\{[^{}]*\}\}/.test(text);
}

/** Returns syntax problems in a template (unbalanced braces, empty expressions, unknown filters). */
export function validateTemplate(template: string): string[] {
  const problems: string[] = [];
  // Every {{ must be closed by }} before the next {{. Stray }} is fine (JSON often ends with }}).
  let from = 0;
  for (;;) {
    const open = template.indexOf('{{', from);
    if (open === -1) break;
    const close = template.indexOf('}}', open + 2);
    const nextOpen = template.indexOf('{{', open + 2);
    if (close === -1 || (nextOpen !== -1 && nextOpen < close)) {
      problems.push('Unbalanced {{ }} braces');
      break;
    }
    from = close + 2;
  }
  for (const match of template.matchAll(EXPRESSION_RE)) {
    const { path, filters } = parseExpression(match[1]);
    if (!path) problems.push('Empty expression {{ }}');
    for (const f of filters) {
      if (!(EXPRESSION_FILTERS as readonly string[]).includes(f.name)) problems.push(`Unknown filter "${f.name}"`);
    }
  }
  return problems;
}

/** Lists the paths referenced by a template, e.g. ['nodes.classify.output.intent']. */
export function extractReferences(template: string): string[] {
  const refs: string[] = [];
  for (const match of template.matchAll(EXPRESSION_RE)) {
    const { path } = parseExpression(match[1]);
    if (path) refs.push(path);
  }
  return refs;
}

/** Collects every string inside a config value (for validation). */
export function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

/** Flattens a JSON value into leaf paths for the variable picker. */
export function flattenPaths(value: JsonValue | undefined, prefix: string, depth = 0, out: Array<{ path: string; preview: string; type: string }> = []) {
  if (depth > 5 || out.length > 200) return out;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (prefix) out.push({ path: prefix, preview: '{…}', type: 'object' });
    for (const [k, v] of Object.entries(value)) {
      const safeKey = /^[A-Za-z_$][\w$]*$/.test(k) ? k : `["${k}"]`;
      flattenPaths(v, prefix ? (safeKey.startsWith('[') ? `${prefix}${safeKey}` : `${prefix}.${safeKey}`) : safeKey, depth + 1, out);
    }
  } else if (Array.isArray(value)) {
    out.push({ path: prefix, preview: `[${value.length} items]`, type: 'array' });
    if (value.length > 0) flattenPaths(value[0], `${prefix}[0]`, depth + 1, out);
  } else {
    out.push({ path: prefix, preview: value === undefined ? '' : stringify(value).slice(0, 40), type: value === null ? 'null' : typeof value });
  }
  return out;
}

/**
 * Wraps expressions that appear outside JSON strings in quotes, so
 * `{"tags": {{trigger.tags}}}` becomes parseable JSON. Combined with
 * resolveDeep, a quoted single expression keeps its original type.
 */
export function quoteBareExpressions(jsonText: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < jsonText.length; i += 1) {
    const ch = jsonText[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '{' && jsonText[i + 1] === '{') {
      const close = jsonText.indexOf('}}', i + 2);
      if (close !== -1) {
        out += JSON.stringify(jsonText.slice(i, close + 2));
        i = close + 1;
        continue;
      }
    }
    out += ch;
  }
  return out;
}
