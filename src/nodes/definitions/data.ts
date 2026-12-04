import { Braces, Calculator, FileJson, Type, Variable } from 'lucide-react';
import { getPath, setPath, stringify } from '../../engine/expressions';
import type { JsonObject, JsonValue } from '../../types/workflow';
import { bool, isObject, num, rows, str, truncate } from '../../lib/config';
import type { NodeDefinition, NodeExecutionResult } from '../types';

const OUT = [{ id: 'out' }];

/** Turns "42" into 42 and "true" into true; leaves everything else as is. */
export function coerce(value: JsonValue): JsonValue {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (t === 'null') return null;
  if (t !== '' && /^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return value;
}

function baseObject(input: JsonValue): JsonObject {
  return isObject(input) ? { ...input } : input === null || input === undefined ? {} : { input };
}

export const setVariable: NodeDefinition = {
  type: 'setVariable',
  category: 'data',
  label: 'Set Variable',
  description: 'Stores values as workflow variables, available as {{vars.name}}.',
  icon: Variable,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'variables', label: 'Variables', type: 'keyValue', keyLabel: 'Name', valueLabel: 'Value', addLabel: 'Add variable', keyPlaceholder: 'threshold', valuePlaceholder: '5000', required: true },
    { key: 'coerce', label: 'Convert numbers and true/false', type: 'boolean' },
    { key: 'keepInput', label: 'Pass incoming data through', type: 'boolean', help: 'When on, variables are added to the incoming data.' },
  ],
  defaults: () => ({ variables: [{ id: 'v1', key: 'status', value: 'processed' }], coerce: true, keepInput: true }),
  sampleOutput: (config) => Object.fromEntries(rows(config.variables).filter((r) => r.key).map((r) => [r.key, r.value])),
  summary: (config) => {
    const names = rows(config.variables).map((r) => r.key).filter(Boolean);
    return names.length ? truncate(`Set ${names.join(', ')}`) : 'No variables';
  },
  async execute(ctx) {
    const assigned: JsonObject = {};
    for (const row of rows(ctx.config.variables)) {
      if (!row.key) continue;
      const value = bool(ctx.config.coerce, true) ? coerce(row.value as JsonValue) : (row.value as JsonValue);
      assigned[row.key] = value;
      ctx.setVariable(row.key, value);
    }
    const output = bool(ctx.config.keepInput, true) ? { ...baseObject(ctx.input), ...assigned } : assigned;
    return { output };
  },
};

export const transformData: NodeDefinition = {
  type: 'transformData',
  category: 'data',
  label: 'Transform Data',
  description: 'Builds a new object by mapping fields from earlier steps.',
  icon: Braces,
  inputs: 1,
  outputs: OUT,
  fields: [
    {
      key: 'mappings',
      label: 'Field mappings',
      type: 'keyValue',
      keyLabel: 'Output field',
      addLabel: 'Add mapping',
      valueLabel: 'Value',
      keyPlaceholder: 'customer.email',
      valuePlaceholder: '{{trigger.customer.email}}',
      required: true,
      help: 'Use dots in the output field to create nested objects.',
    },
    {
      key: 'mode',
      label: 'Output',
      type: 'select',
      options: [
        { value: 'replace', label: 'Only the mapped fields' },
        { value: 'merge', label: 'Incoming data plus mapped fields' },
      ],
    },
    { key: 'coerce', label: 'Convert numbers and true/false', type: 'boolean' },
  ],
  defaults: () => ({ mappings: [{ id: 'm1', key: 'id', value: '{{input.id}}' }], mode: 'replace', coerce: true }),
  sampleOutput: (config) => {
    let out: JsonObject = {};
    for (const r of rows(config.mappings)) if (r.key) out = setPath(out, r.key, r.value);
    return out;
  },
  summary: (config) => `${rows(config.mappings).length} field mapping${rows(config.mappings).length === 1 ? '' : 's'}`,
  async execute(ctx) {
    let output: JsonObject = str(ctx.config.mode) === 'merge' ? baseObject(ctx.input) : {};
    for (const row of rows(ctx.config.mappings)) {
      if (!row.key) continue;
      const v = row.value as JsonValue;
      output = setPath(output, row.key, bool(ctx.config.coerce, true) ? coerce(v) : v);
    }
    return { output };
  },
};

export const jsonParser: NodeDefinition = {
  type: 'jsonParser',
  category: 'data',
  label: 'JSON Parser',
  description: 'Parses JSON text into data, or turns data into JSON text.',
  icon: FileJson,
  inputs: 1,
  outputs: OUT,
  fields: [
    {
      key: 'mode',
      label: 'Operation',
      type: 'select',
      options: [
        { value: 'parse', label: 'Parse JSON text' },
        { value: 'stringify', label: 'Convert to JSON text' },
      ],
    },
    { key: 'source', label: 'Source', type: 'expression', placeholder: '{{trigger.body.raw}}', required: true },
    { key: 'path', label: 'Extract path (optional)', type: 'text', placeholder: 'data.items', showWhen: { field: 'mode', equals: ['parse'] } },
    { key: 'pretty', label: 'Pretty print', type: 'boolean', showWhen: { field: 'mode', equals: ['stringify'] } },
  ],
  defaults: () => ({ mode: 'parse', source: '{{input.raw}}', path: '', pretty: false }),
  sampleOutput: (config): JsonValue => (config.mode === 'stringify' ? { json: '{}' } : { data: {} }),
  summary: (config) => (config.mode === 'stringify' ? 'Data → JSON text' : 'JSON text → data'),
  async execute(ctx): Promise<NodeExecutionResult> {
    const source = ctx.config.source;
    if (str(ctx.config.mode, 'parse') === 'stringify') {
      return { output: { json: JSON.stringify(source, null, bool(ctx.config.pretty) ? 2 : 0) } };
    }
    let parsed: JsonValue;
    if (typeof source === 'string') {
      try {
        parsed = JSON.parse(source) as JsonValue;
      } catch (err) {
        throw new Error(`Invalid JSON: ${(err as Error).message}`);
      }
    } else {
      parsed = source; // Already structured data.
    }
    const path = str(ctx.config.path).trim();
    if (path) {
      const extracted = getPath(parsed, path);
      if (extracted === undefined) throw new Error(`Path "${path}" was not found in the parsed JSON`);
      parsed = extracted;
    }
    return { output: { data: parsed } };
  },
};

const MATH_OPS = [
  { value: 'add', label: 'Add (A + B)', binary: true },
  { value: 'subtract', label: 'Subtract (A − B)', binary: true },
  { value: 'multiply', label: 'Multiply (A × B)', binary: true },
  { value: 'divide', label: 'Divide (A ÷ B)', binary: true },
  { value: 'modulo', label: 'Remainder (A mod B)', binary: true },
  { value: 'power', label: 'Power (A ^ B)', binary: true },
  { value: 'percentage', label: 'A percent of B', binary: true },
  { value: 'min', label: 'Smallest of A and B', binary: true },
  { value: 'max', label: 'Largest of A and B', binary: true },
  { value: 'round', label: 'Round A', binary: false },
  { value: 'abs', label: 'Absolute value of A', binary: false },
  { value: 'sum', label: 'Sum of list A', binary: false },
  { value: 'average', label: 'Average of list A', binary: false },
] as const;

function toNumberStrict(value: JsonValue, label: string): number {
  const n = typeof value === 'number' ? value : Number(typeof value === 'string' ? value.trim() : NaN);
  if (!Number.isFinite(n) || (typeof value === 'string' && value.trim() === '')) {
    throw new Error(`${label} is not a number (got ${JSON.stringify(value)})`);
  }
  return n;
}

export const mathOperation: NodeDefinition = {
  type: 'mathOperation',
  category: 'data',
  label: 'Math Operation',
  description: 'Calculates a number and adds it to the data.',
  icon: Calculator,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'operation', label: 'Operation', type: 'select', options: MATH_OPS.map(({ value, label }) => ({ value, label })) },
    { key: 'a', label: 'A', type: 'expression', placeholder: '{{trigger.order.total}}', required: true },
    {
      key: 'b',
      label: 'B',
      type: 'expression',
      placeholder: '0.25',
      showWhen: { field: 'operation', equals: MATH_OPS.filter((o) => o.binary).map((o) => o.value) },
    },
    { key: 'decimals', label: 'Decimal places', type: 'number', min: 0, max: 10 },
    { key: 'resultField', label: 'Result field', type: 'text', placeholder: 'result', required: true },
  ],
  defaults: () => ({ operation: 'multiply', a: '{{input.amount}}', b: '1', decimals: 2, resultField: 'result' }),
  sampleOutput: (config) => ({ [str(config.resultField as JsonValue, 'result')]: 0 }),
  summary: (config) => MATH_OPS.find((o) => o.value === config.operation)?.label ?? 'Calculate',
  async execute(ctx) {
    const op = str(ctx.config.operation, 'add');
    const a = ctx.config.a;
    const b = ctx.config.b;
    let result: number;
    if (op === 'sum' || op === 'average') {
      if (!Array.isArray(a)) throw new Error('A must be a list for this operation');
      const nums = a.map((v, i) => toNumberStrict(v, `A[${i}]`));
      const total = nums.reduce((s, n) => s + n, 0);
      result = op === 'sum' ? total : nums.length ? total / nums.length : 0;
    } else {
      const x = toNumberStrict(a, 'A');
      const meta = MATH_OPS.find((o) => o.value === op);
      const y = meta?.binary ? toNumberStrict(b, 'B') : 0;
      switch (op) {
        case 'add': result = x + y; break;
        case 'subtract': result = x - y; break;
        case 'multiply': result = x * y; break;
        case 'divide':
          if (y === 0) throw new Error('Division by zero');
          result = x / y;
          break;
        case 'modulo':
          if (y === 0) throw new Error('Division by zero');
          result = x % y;
          break;
        case 'power': result = x ** y; break;
        case 'percentage': result = (x / 100) * y; break;
        case 'min': result = Math.min(x, y); break;
        case 'max': result = Math.max(x, y); break;
        case 'round': result = x; break;
        case 'abs': result = Math.abs(x); break;
        default: throw new Error(`Unknown operation "${op}"`);
      }
    }
    const decimals = Math.max(0, Math.min(10, num(ctx.config.decimals, 2)));
    const f = 10 ** decimals;
    result = Math.round(result * f) / f;
    const field = str(ctx.config.resultField, 'result') || 'result';
    return { output: setPath(baseObject(ctx.input), field, result), decision: `${field} = ${result}` };
  },
};

export const textFormatter: NodeDefinition = {
  type: 'textFormatter',
  category: 'data',
  label: 'Text Formatter',
  description: 'Writes text from a template and formats it.',
  icon: Type,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'template', label: 'Template', type: 'textarea', placeholder: 'Hi {{trigger.customer.name}}, your order is on its way.', required: true },
    {
      key: 'transform',
      label: 'Format',
      type: 'select',
      options: [
        { value: 'none', label: 'Keep as written' },
        { value: 'upper', label: 'UPPERCASE' },
        { value: 'lower', label: 'lowercase' },
        { value: 'title', label: 'Title Case' },
        { value: 'trim', label: 'Trim whitespace' },
        { value: 'slug', label: 'url-slug' },
      ],
    },
    { key: 'maxLength', label: 'Maximum length (0 = no limit)', type: 'number', min: 0 },
    { key: 'resultField', label: 'Result field', type: 'text', placeholder: 'text', required: true },
  ],
  defaults: () => ({ template: '', transform: 'none', maxLength: 0, resultField: 'text' }),
  sampleOutput: (config) => ({ [str(config.resultField as JsonValue, 'text')]: 'Formatted text' }),
  summary: (config) => truncate(str(config.template as JsonValue) || 'Empty template', 44),
  async execute(ctx) {
    let text = stringify(ctx.config.template);
    switch (str(ctx.config.transform, 'none')) {
      case 'upper': text = text.toUpperCase(); break;
      case 'lower': text = text.toLowerCase(); break;
      case 'title': text = text.toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase()); break;
      case 'trim': text = text.trim().replace(/\s+/g, ' '); break;
      case 'slug': text = text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); break;
      default: break;
    }
    const max = num(ctx.config.maxLength, 0);
    if (max > 0 && text.length > max) text = `${text.slice(0, Math.max(0, max - 1))}…`;
    const field = str(ctx.config.resultField, 'text') || 'text';
    return { output: setPath(baseObject(ctx.input), field, text) };
  },
};

export const dataNodes = [setVariable, transformData, jsonParser, mathOperation, textFormatter];
