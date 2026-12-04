import { CalendarClock, MousePointerClick, RadioTower, Webhook } from 'lucide-react';
import type { JsonValue } from '../../types/workflow';
import { isObject, str } from '../../lib/config';
import type { NodeDefinition } from '../types';

const OUT = [{ id: 'out' }];

function payloadOf(value: JsonValue | undefined): JsonValue {
  return value === undefined ? {} : value;
}

function parseSample(text: unknown): JsonValue {
  if (typeof text !== 'string') return {};
  try {
    return JSON.parse(text) as JsonValue;
  } catch {
    return {};
  }
}

export const manualTrigger: NodeDefinition = {
  type: 'manualTrigger',
  category: 'trigger',
  label: 'Manual Trigger',
  description: 'Starts the workflow when you press Run, with a test payload.',
  icon: MousePointerClick,
  inputs: 0,
  outputs: OUT,
  fields: [
    {
      key: 'payload',
      label: 'Test payload',
      type: 'json',
      help: 'Available to later steps as {{trigger.…}}.',
    },
  ],
  defaults: () => ({ payload: '{\n  "message": "Hello from Flow Studio"\n}' }),
  sampleOutput: (config) => parseSample(config.payload),
  summary: () => 'Runs when you press Run',
  async execute(ctx) {
    // Payload passed in at run time (e.g. from the Run dialog) wins over the configured sample.
    const runtime = ctx.input;
    const configured = payloadOf(ctx.config.payload);
    const output = isObject(runtime) && Object.keys(runtime).length > 0 ? runtime : configured;
    return { output };
  },
};

export const webhookTrigger: NodeDefinition = {
  type: 'webhookTrigger',
  category: 'trigger',
  label: 'Webhook Trigger',
  description: 'Simulates an incoming HTTP request. No endpoint is exposed.',
  icon: Webhook,
  simulated: true,
  inputs: 0,
  outputs: OUT,
  fields: [
    {
      key: 'method',
      label: 'Method',
      type: 'select',
      options: ['POST', 'GET', 'PUT', 'PATCH', 'DELETE'].map((m) => ({ value: m, label: m })),
    },
    { key: 'path', label: 'Path', type: 'text', placeholder: '/orders/created', required: true },
    { key: 'headers', label: 'Headers', type: 'keyValue', keyLabel: 'Header', valueLabel: 'Value', addLabel: 'Add header' },
    { key: 'payload', label: 'Simulated request body', type: 'json' },
  ],
  defaults: () => ({ method: 'POST', path: '/incoming', headers: [], payload: '{\n  "id": "evt_1001"\n}' }),
  sampleOutput: (config) => ({
    method: str(config.method as JsonValue),
    path: str(config.path as JsonValue),
    headers: {},
    body: parseSample(config.payload),
    receivedAt: '2026-01-01T09:00:00.000Z',
  }),
  summary: (config) => `${str(config.method as JsonValue)} ${str(config.path as JsonValue)}`,
  async execute(ctx) {
    const headers: Record<string, JsonValue> = {};
    for (const row of (ctx.config.headers as Array<{ key: string; value: string }>) ?? []) {
      if (row.key) headers[row.key] = row.value;
    }
    const body = isObject(ctx.input) && Object.keys(ctx.input).length > 0 ? ctx.input : payloadOf(ctx.config.payload);
    return {
      output: {
        method: str(ctx.config.method),
        path: str(ctx.config.path),
        headers,
        body,
        receivedAt: ctx.now().toISOString(),
      },
    };
  },
};

export const scheduleTrigger: NodeDefinition = {
  type: 'scheduleTrigger',
  category: 'trigger',
  label: 'Scheduled Trigger',
  description: 'Simulates a timer firing on a schedule. Run it manually to test.',
  icon: CalendarClock,
  simulated: true,
  inputs: 0,
  outputs: OUT,
  fields: [
    {
      key: 'mode',
      label: 'Repeat',
      type: 'select',
      options: [
        { value: 'interval', label: 'Every N minutes' },
        { value: 'daily', label: 'Every day at' },
        { value: 'cron', label: 'Cron expression' },
      ],
    },
    { key: 'intervalMinutes', label: 'Minutes', type: 'number', min: 1, showWhen: { field: 'mode', equals: ['interval'] } },
    { key: 'time', label: 'Time of day', type: 'text', placeholder: '08:00', showWhen: { field: 'mode', equals: ['daily'] } },
    { key: 'cron', label: 'Cron', type: 'text', placeholder: '0 8 * * 1-5', showWhen: { field: 'mode', equals: ['cron'] } },
    { key: 'timezone', label: 'Time zone', type: 'text', placeholder: 'Europe/Stockholm' },
    { key: 'payload', label: 'Static data', type: 'json' },
  ],
  defaults: () => ({ mode: 'daily', intervalMinutes: 15, time: '08:00', cron: '0 8 * * 1-5', timezone: 'Europe/Stockholm', payload: '{}' }),
  sampleOutput: (config) => ({ firedAt: '2026-01-01T08:00:00.000Z', schedule: str(config.mode as JsonValue), timezone: str(config.timezone as JsonValue), data: parseSample(config.payload) }),
  summary: (config) => {
    if (config.mode === 'interval') return `Every ${String(config.intervalMinutes)} min`;
    if (config.mode === 'cron') return `Cron ${str(config.cron as JsonValue)}`;
    return `Daily at ${str(config.time as JsonValue)}`;
  },
  async execute(ctx) {
    const mode = str(ctx.config.mode);
    const schedule = mode === 'interval' ? `every ${str(ctx.config.intervalMinutes)} minutes` : mode === 'cron' ? str(ctx.config.cron) : `daily at ${str(ctx.config.time)}`;
    return {
      output: { firedAt: ctx.now().toISOString(), schedule, timezone: str(ctx.config.timezone), data: payloadOf(ctx.config.payload) },
    };
  },
};

export const eventTrigger: NodeDefinition = {
  type: 'eventTrigger',
  category: 'trigger',
  label: 'Event Trigger',
  description: 'Simulates an event from another system, such as a new order.',
  icon: RadioTower,
  simulated: true,
  inputs: 0,
  outputs: OUT,
  fields: [
    {
      key: 'source',
      label: 'Source system',
      type: 'select',
      options: [
        { value: 'shop', label: 'Web shop' },
        { value: 'crm', label: 'CRM' },
        { value: 'helpdesk', label: 'Helpdesk' },
        { value: 'erp', label: 'ERP' },
      ],
    },
    { key: 'event', label: 'Event name', type: 'text', placeholder: 'order.created', required: true },
    { key: 'payload', label: 'Simulated event data', type: 'json' },
  ],
  defaults: () => ({ source: 'shop', event: 'order.created', payload: '{\n  "orderId": "SO-20418"\n}' }),
  sampleOutput: (config) => ({ event: str(config.event as JsonValue), source: str(config.source as JsonValue), occurredAt: '2026-01-01T09:00:00.000Z', data: parseSample(config.payload) }),
  summary: (config) => `On ${str(config.event as JsonValue)}`,
  async execute(ctx) {
    const data = isObject(ctx.input) && Object.keys(ctx.input).length > 0 ? ctx.input : payloadOf(ctx.config.payload);
    return { output: { event: str(ctx.config.event), source: str(ctx.config.source), occurredAt: ctx.now().toISOString(), data } };
  },
};

export const triggerNodes = [manualTrigger, webhookTrigger, scheduleTrigger, eventTrigger];
