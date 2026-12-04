import { Funnel, GitBranch, Hourglass, Merge, Repeat, Split } from 'lucide-react';
import { OPERATOR_SYMBOL, describeTraces, evaluateCondition, evaluateGroup } from '../../engine/conditions';
import type { JsonObject, JsonValue } from '../../types/workflow';
import { group, isObject, num, rows, str, truncate } from '../../lib/config';
import type { NodeDefinition } from '../types';

export const ifElse: NodeDefinition = {
  type: 'ifElse',
  category: 'logic',
  label: 'IF / ELSE',
  description: 'Sends data down the TRUE or FALSE branch based on conditions.',
  icon: GitBranch,
  inputs: 1,
  outputs: [
    { id: 'true', label: 'True', tone: 'success' },
    { id: 'false', label: 'False', tone: 'danger' },
  ],
  fields: [{ key: 'conditions', label: 'Conditions', type: 'conditions', required: true, resolve: false }],
  defaults: () => ({ conditions: { combinator: 'and', conditions: [{ id: 'c1', left: '', operator: 'equals', right: '' }] } }),
  sampleOutput: () => ({}),
  summary: (config) => {
    const g = group(config.conditions);
    if (g.conditions.length === 0) return 'No conditions';
    const first = g.conditions[0];
    const text = `${first.left} ${OPERATOR_SYMBOL[first.operator]} ${first.right}`.replace(/\{\{\s*|\s*\}\}/g, '');
    return truncate(g.conditions.length > 1 ? `${text} +${g.conditions.length - 1}` : text, 44);
  },
  async execute(ctx) {
    const g = group(ctx.rawConfig.conditions);
    const { result, traces } = evaluateGroup(g, (raw) => ctx.resolve(raw));
    return {
      output: ctx.input,
      branches: [result ? 'true' : 'false'],
      decision: `${result ? 'TRUE' : 'FALSE'} branch: ${describeTraces(traces, g.combinator)}`,
    };
  },
};

function switchHandles(config: Record<string, unknown>) {
  const cases = rows(config.cases);
  return [
    ...cases.map((c, i) => ({ id: c.id, label: c.key || c.value || `Case ${i + 1}` })),
    { id: 'default', label: 'Default', tone: 'muted' as const },
  ];
}

export const switchNode: NodeDefinition = {
  type: 'switch',
  category: 'logic',
  label: 'Switch',
  description: 'Routes data to the first case whose value matches.',
  icon: Split,
  inputs: 1,
  outputs: (config) => switchHandles(config),
  fields: [
    { key: 'value', label: 'Value to match', type: 'expression', placeholder: '{{nodes.classify.output.intent}}', required: true },
    {
      key: 'matchMode',
      label: 'Match when',
      type: 'select',
      options: [
        { value: 'equals', label: 'Value equals case' },
        { value: 'contains', label: 'Value contains case' },
      ],
    },
    {
      key: 'cases',
      label: 'Cases',
      type: 'keyValue',
      keyLabel: 'Output label',
      addLabel: 'Add case',
      valueLabel: 'Matches',
      keyPlaceholder: 'Delivery',
      valuePlaceholder: 'delivery',
      required: true,
      help: 'Each case adds an output. Unmatched data goes to Default.',
    },
  ],
  defaults: () => ({
    value: '',
    matchMode: 'equals',
    cases: [
      { id: 'case_a', key: 'Case A', value: 'a' },
      { id: 'case_b', key: 'Case B', value: 'b' },
    ],
  }),
  summary: (config) => `${rows(config.cases).length} cases + default`,
  async execute(ctx) {
    const value = ctx.config.value;
    const cases = rows(ctx.config.cases);
    const mode = str(ctx.config.matchMode, 'equals');
    const match = cases.find((c) => evaluateCondition(value, mode === 'contains' ? 'contains' : 'equals', c.value));
    const handle = match ? match.id : 'default';
    return {
      output: ctx.input,
      branches: [handle],
      decision: match ? `Matched case "${match.key || match.value}" (${JSON.stringify(value)})` : `No case matched ${JSON.stringify(value)} → Default`,
    };
  },
};

export const filter: NodeDefinition = {
  type: 'filter',
  category: 'logic',
  label: 'Filter',
  description: 'Keeps only the list items that match the conditions.',
  icon: Funnel,
  inputs: 1,
  outputs: [{ id: 'out' }],
  fields: [
    { key: 'items', label: 'List to filter', type: 'expression', placeholder: '{{input.items}}', required: true },
    {
      key: 'conditions',
      label: 'Keep items where',
      type: 'conditions',
      resolve: false,
      required: true,
      help: 'Refer to the current item with {{item.field}}.',
    },
  ],
  defaults: () => ({ items: '{{input.items}}', conditions: { combinator: 'and', conditions: [{ id: 'c1', left: '{{item.status}}', operator: 'equals', right: 'active' }] } }),
  sampleOutput: () => ({ items: [], count: 0, removed: 0 }),
  summary: (config) => `Filter ${str(config.items as JsonValue).replace(/\{\{\s*|\s*\}\}/g, '')}`,
  async execute(ctx) {
    const list = ctx.config.items;
    if (!Array.isArray(list)) throw new Error(`"List to filter" must resolve to a list, got ${list === null ? 'nothing' : typeof list}`);
    const g = group(ctx.rawConfig.conditions);
    const kept = list.filter((item) => evaluateGroup(g, (raw) => ctx.resolve(raw, { item })).result);
    return {
      output: { items: kept, count: kept.length, removed: list.length - kept.length },
      decision: `Kept ${kept.length} of ${list.length} items`,
    };
  },
};

export const delay: NodeDefinition = {
  type: 'delay',
  category: 'logic',
  label: 'Delay',
  description: 'Pauses this branch. Simulated: long waits are shortened on the canvas.',
  icon: Hourglass,
  simulated: true,
  inputs: 1,
  outputs: [{ id: 'out' }],
  fields: [
    { key: 'amount', label: 'Wait for', type: 'number', min: 0, required: true },
    {
      key: 'unit',
      label: 'Unit',
      type: 'select',
      options: [
        { value: 'seconds', label: 'Seconds' },
        { value: 'minutes', label: 'Minutes' },
        { value: 'hours', label: 'Hours' },
        { value: 'days', label: 'Days' },
      ],
    },
  ],
  defaults: () => ({ amount: 2, unit: 'seconds' }),
  summary: (config) => `Wait ${String(config.amount)} ${str(config.unit as JsonValue)}`,
  async execute(ctx) {
    const factor: Record<string, number> = { seconds: 1000, minutes: 60_000, hours: 3_600_000, days: 86_400_000 };
    const ms = Math.max(0, num(ctx.config.amount)) * (factor[str(ctx.config.unit, 'seconds')] ?? 1000);
    ctx.log(`Simulated wait of ${ms} ms`);
    await ctx.wait(ms);
    return { output: ctx.input, decision: `Waited ${num(ctx.config.amount)} ${str(ctx.config.unit)} (simulated)` };
  },
};

export const merge: NodeDefinition = {
  type: 'merge',
  category: 'logic',
  label: 'Merge',
  description: 'Waits for every incoming branch that runs, then combines their data.',
  icon: Merge,
  inputs: 1,
  waitForAllInputs: true,
  outputs: [{ id: 'out' }],
  fields: [
    {
      key: 'mode',
      label: 'Combine as',
      type: 'select',
      options: [
        { value: 'object', label: 'One object (later keys win)' },
        { value: 'array', label: 'List of inputs' },
        { value: 'first', label: 'First input only' },
      ],
    },
  ],
  defaults: () => ({ mode: 'object' }),
  summary: (config) => (config.mode === 'array' ? 'Combine into a list' : config.mode === 'first' ? 'Keep first input' : 'Combine into one object'),
  async execute(ctx) {
    const inputs = Array.isArray(ctx.input) ? ctx.input : [ctx.input];
    const mode = str(ctx.config.mode, 'object');
    if (mode === 'array') return { output: { items: inputs, count: inputs.length } };
    if (mode === 'first') return { output: inputs[0] ?? null };
    const merged: JsonObject = {};
    inputs.forEach((value, i) => {
      if (isObject(value)) Object.assign(merged, value);
      else merged[`input_${i + 1}`] = value;
    });
    return { output: merged, decision: `Merged ${inputs.length} input${inputs.length === 1 ? '' : 's'}` };
  },
};

export const loop: NodeDefinition = {
  type: 'loop',
  category: 'logic',
  label: 'Loop',
  description: 'Runs the "Each item" branch once per list item, then continues from "Done".',
  icon: Repeat,
  inputs: 1,
  outputs: [
    { id: 'item', label: 'Each item' },
    { id: 'done', label: 'Done', tone: 'success' },
  ],
  subflowHandles: ['item'],
  fields: [
    { key: 'items', label: 'List to loop over', type: 'expression', placeholder: '{{trigger.order.lines}}', required: true },
    { key: 'maxIterations', label: 'Maximum iterations', type: 'number', min: 1, max: 1000, help: 'The run fails instead of looping past this limit.' },
  ],
  defaults: () => ({ items: '{{input.items}}', maxIterations: 100 }),
  sampleOutput: () => ({ results: [], count: 0 }),
  summary: (config) => `For each in ${str(config.items as JsonValue).replace(/\{\{\s*|\s*\}\}/g, '')}`,
  async execute(ctx) {
    const list = ctx.config.items;
    if (!Array.isArray(list)) throw new Error(`"List to loop over" must resolve to a list, got ${list === null ? 'nothing' : typeof list}`);
    const limit = Math.min(num(ctx.config.maxIterations, 100), ctx.limits.maxLoopIterations);
    if (list.length > limit) {
      throw new Error(`Loop limit exceeded: ${list.length} items but the limit is ${limit} iterations`);
    }
    const results: JsonValue[] = [];
    for (let index = 0; index < list.length; index += 1) {
      const item = list[index];
      const outputs = await ctx.runSubflow('item', item, { item, index, count: list.length });
      results.push(outputs.length === 1 ? outputs[0] : outputs);
    }
    return { output: { results, count: list.length }, branches: ['done'], decision: `Ran ${list.length} iteration${list.length === 1 ? '' : 's'}` };
  },
};

export const logicNodes = [ifElse, switchNode, filter, delay, merge, loop];
