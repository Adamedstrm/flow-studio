import { BellRing, DatabaseZap, Globe, Mail, MessageSquareText, Reply, ShieldCheck, Ticket } from 'lucide-react';
import type { JsonObject, JsonValue } from '../../types/workflow';
import { bool, isObject, num, rows, str, truncate } from '../../lib/config';
import { simulatedId } from '../../lib/ids';
import type { NodeDefinition } from '../types';

const OUT = [{ id: 'out' }];

function seed(ctx: { node: { key: string }; config: JsonObject }): string {
  return `${ctx.node.key}:${JSON.stringify(ctx.config)}`;
}

function rowsToObject(value: JsonValue | undefined): JsonObject {
  const out: JsonObject = {};
  for (const row of rows(value)) if (row.key) out[row.key] = row.value as JsonValue;
  return out;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9][0-9 ()-]{6,}$/;

export const httpRequest: NodeDefinition = {
  type: 'httpRequest',
  category: 'action',
  label: 'HTTP Request',
  description: 'Simulates calling an API and returns the mock response you define. No request is sent.',
  icon: Globe,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'method', label: 'Method', type: 'select', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => ({ value: m, label: m })) },
    { key: 'url', label: 'URL', type: 'expression', placeholder: 'https://api.example.com/orders/{{trigger.order.id}}', required: true },
    { key: 'headers', label: 'Headers', type: 'keyValue', keyLabel: 'Header', valueLabel: 'Value', addLabel: 'Add header' },
    { key: 'query', label: 'Query parameters', type: 'keyValue', keyLabel: 'Name', valueLabel: 'Value', addLabel: 'Add parameter' },
    { key: 'body', label: 'Body', type: 'json', showWhen: { field: 'method', equals: ['POST', 'PUT', 'PATCH'] } },
    { key: 'mockStatus', label: 'Simulated status code', type: 'number', min: 100, max: 599 },
    { key: 'mockResponse', label: 'Simulated response body', type: 'json' },
    { key: 'failOnError', label: 'Fail the step on 4xx/5xx', type: 'boolean' },
  ],
  defaults: () => ({
    method: 'GET',
    url: 'https://api.example.com/status',
    headers: [],
    query: [],
    body: '{}',
    mockStatus: 200,
    mockResponse: '{\n  "ok": true\n}',
    failOnError: true,
  }),
  sampleOutput: () => ({ status: 200, ok: true, body: {}, simulated: true }),
  summary: (config) => truncate(`${str(config.method as JsonValue)} ${str(config.url as JsonValue)}`, 44),
  async execute(ctx) {
    const url = str(ctx.config.url);
    if (!/^https?:\/\//i.test(url)) throw new Error(`URL must start with http:// or https:// (got "${url}")`);
    const status = Math.round(num(ctx.config.mockStatus, 200));
    const request = {
      method: str(ctx.config.method, 'GET'),
      url,
      headers: rowsToObject(ctx.config.headers),
      query: rowsToObject(ctx.config.query),
      body: ['POST', 'PUT', 'PATCH'].includes(str(ctx.config.method)) ? (ctx.config.body ?? null) : null,
    };
    ctx.log(`Simulated ${request.method} ${url} — no network request was made`);
    await ctx.wait(250);
    if (status >= 400 && bool(ctx.config.failOnError, true)) {
      throw new Error(`Simulated request failed with status ${status}`);
    }
    return {
      output: { status, ok: status < 400, headers: { 'content-type': 'application/json' }, body: ctx.config.mockResponse ?? null, request, simulated: true },
    };
  },
};

export const sendEmail: NodeDefinition = {
  type: 'sendEmail',
  category: 'action',
  label: 'Send Email',
  description: 'Simulates sending an email. Nothing leaves your browser.',
  icon: Mail,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'to', label: 'To', type: 'expression', placeholder: '{{trigger.customer.email}}', required: true },
    { key: 'cc', label: 'Cc', type: 'expression' },
    { key: 'subject', label: 'Subject', type: 'expression', required: true },
    { key: 'body', label: 'Message', type: 'textarea', required: true },
  ],
  defaults: () => ({ to: '', cc: '', subject: '', body: '' }),
  sampleOutput: () => ({ messageId: 'MSG-000000', to: 'name@example.com', status: 'delivered', simulated: true }),
  summary: (config) => truncate(str(config.subject as JsonValue) || 'No subject', 44),
  async execute(ctx) {
    const to = str(ctx.config.to).split(',').map((s) => s.trim()).filter(Boolean);
    if (to.length === 0) throw new Error('No recipient: "To" resolved to an empty value');
    const invalid = to.filter((a) => !EMAIL_RE.test(a));
    if (invalid.length) throw new Error(`Invalid email address: ${invalid.join(', ')}`);
    await ctx.wait(200);
    return {
      output: {
        messageId: simulatedId('MSG', seed(ctx)),
        to,
        cc: str(ctx.config.cc) || null,
        subject: str(ctx.config.subject),
        preview: truncate(str(ctx.config.body), 120),
        status: 'delivered',
        simulated: true,
      },
      decision: `Email to ${to.join(', ')} (simulated)`,
    };
  },
};

export const sendSms: NodeDefinition = {
  type: 'sendSms',
  category: 'action',
  label: 'Send SMS',
  description: 'Simulates sending a text message. No message is sent.',
  icon: MessageSquareText,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'to', label: 'Phone number', type: 'expression', placeholder: '{{trigger.customer.phone}}', required: true },
    { key: 'message', label: 'Message', type: 'textarea', required: true, help: 'Messages longer than 160 characters count as several segments.' },
  ],
  defaults: () => ({ to: '', message: '' }),
  sampleOutput: () => ({ messageId: 'SMS-000000', segments: 1, status: 'delivered', simulated: true }),
  summary: (config) => truncate(str(config.message as JsonValue) || 'Empty message', 44),
  async execute(ctx) {
    const to = str(ctx.config.to).trim();
    if (!PHONE_RE.test(to)) throw new Error(`Invalid phone number: "${to}"`);
    const message = str(ctx.config.message);
    await ctx.wait(200);
    return {
      output: { messageId: simulatedId('SMS', seed(ctx)), to, segments: Math.max(1, Math.ceil(message.length / 160)), length: message.length, status: 'delivered', simulated: true },
      decision: `SMS to ${to} (simulated)`,
    };
  },
};

export const createTicket: NodeDefinition = {
  type: 'createTicket',
  category: 'action',
  label: 'Create Ticket',
  description: 'Simulates opening a ticket in a support or service desk.',
  icon: Ticket,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    {
      key: 'system',
      label: 'Desk',
      type: 'select',
      options: [
        { value: 'support', label: 'Customer support desk' },
        { value: 'it', label: 'IT service desk' },
        { value: 'engineering', label: 'Engineering backlog' },
      ],
    },
    { key: 'queue', label: 'Queue', type: 'expression', placeholder: 'Delivery', required: true },
    { key: 'title', label: 'Title', type: 'expression', required: true },
    { key: 'description', label: 'Description', type: 'textarea' },
    {
      key: 'priority',
      label: 'Priority',
      type: 'select',
      options: [
        { value: 'low', label: 'Low' },
        { value: 'normal', label: 'Normal' },
        { value: 'high', label: 'High' },
        { value: 'urgent', label: 'Urgent' },
      ],
    },
    { key: 'requester', label: 'Requester', type: 'expression', placeholder: '{{trigger.customer.email}}' },
  ],
  defaults: () => ({ system: 'support', queue: 'General', title: '', description: '', priority: 'normal', requester: '' }),
  sampleOutput: () => ({ ticketId: 'TCK-000000', queue: 'General', status: 'open', url: 'https://desk.example.com/tickets/TCK-000000', simulated: true }),
  summary: (config) => `Queue: ${str(config.queue as JsonValue) || '—'}`,
  async execute(ctx) {
    const ticketId = simulatedId('TCK', seed(ctx));
    await ctx.wait(200);
    return {
      output: {
        ticketId,
        system: str(ctx.config.system),
        queue: str(ctx.config.queue),
        title: str(ctx.config.title),
        priority: str(ctx.config.priority, 'normal'),
        requester: str(ctx.config.requester) || null,
        status: 'open',
        url: `https://desk.example.com/tickets/${ticketId}`,
        simulated: true,
      },
      decision: `Opened ${ticketId} in queue "${str(ctx.config.queue)}" (simulated)`,
    };
  },
};

export const updateRecord: NodeDefinition = {
  type: 'updateRecord',
  category: 'action',
  label: 'Update Record',
  description: 'Simulates creating or updating a record in a business system.',
  icon: DatabaseZap,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    {
      key: 'system',
      label: 'System',
      type: 'select',
      options: [
        { value: 'crm', label: 'CRM' },
        { value: 'orders', label: 'Order management' },
        { value: 'finance', label: 'Finance' },
        { value: 'inventory', label: 'Inventory' },
      ],
    },
    {
      key: 'operation',
      label: 'Operation',
      type: 'select',
      options: [
        { value: 'update', label: 'Update existing record' },
        { value: 'create', label: 'Create new record' },
        { value: 'upsert', label: 'Create or update' },
      ],
    },
    { key: 'recordType', label: 'Record type', type: 'text', placeholder: 'Order', required: true },
    { key: 'recordId', label: 'Record ID', type: 'expression', placeholder: '{{trigger.order.id}}', showWhen: { field: 'operation', equals: ['update', 'upsert'] } },
    { key: 'fields', label: 'Fields', type: 'keyValue', keyLabel: 'Field', valueLabel: 'Value', addLabel: 'Add field', required: true },
  ],
  defaults: () => ({ system: 'crm', operation: 'update', recordType: 'Contact', recordId: '', fields: [] }),
  sampleOutput: () => ({ recordId: 'REC-000000', operation: 'update', fields: {}, simulated: true }),
  summary: (config) => `${str(config.operation as JsonValue) === 'create' ? 'Create' : 'Update'} ${str(config.recordType as JsonValue)}`,
  async execute(ctx) {
    const operation = str(ctx.config.operation, 'update');
    let recordId = str(ctx.config.recordId).trim();
    if (operation === 'update' && !recordId) throw new Error('Record ID is required to update a record');
    if (!recordId) recordId = simulatedId(str(ctx.config.recordType, 'REC').slice(0, 3).toUpperCase(), seed(ctx));
    const fields = rowsToObject(ctx.config.fields);
    await ctx.wait(200);
    return {
      output: {
        recordId,
        system: str(ctx.config.system),
        recordType: str(ctx.config.recordType),
        operation: operation === 'upsert' ? 'updated' : operation === 'create' ? 'created' : 'updated',
        fields,
        updatedAt: ctx.now().toISOString(),
        simulated: true,
      },
      decision: `${operation === 'create' ? 'Created' : 'Updated'} ${str(ctx.config.recordType)} ${recordId} (simulated)`,
    };
  },
};

export const sendNotification: NodeDefinition = {
  type: 'sendNotification',
  category: 'action',
  label: 'Send Notification',
  description: 'Simulates a team chat, push or in-app notification.',
  icon: BellRing,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    {
      key: 'channel',
      label: 'Channel',
      type: 'select',
      options: [
        { value: 'chat', label: 'Team chat' },
        { value: 'push', label: 'Mobile push' },
        { value: 'inApp', label: 'In-app' },
        { value: 'oncall', label: 'On-call pager' },
      ],
    },
    { key: 'recipient', label: 'Recipient', type: 'expression', placeholder: '#finance-alerts', required: true },
    { key: 'title', label: 'Title', type: 'expression' },
    { key: 'message', label: 'Message', type: 'textarea', required: true },
    {
      key: 'urgency',
      label: 'Urgency',
      type: 'select',
      options: [
        { value: 'info', label: 'Info' },
        { value: 'warning', label: 'Warning' },
        { value: 'critical', label: 'Critical' },
      ],
    },
  ],
  defaults: () => ({ channel: 'chat', recipient: '', title: '', message: '', urgency: 'info' }),
  sampleOutput: () => ({ notificationId: 'NTF-000000', delivered: true, simulated: true }),
  summary: (config) => `To ${str(config.recipient as JsonValue) || '—'}`,
  async execute(ctx) {
    await ctx.wait(150);
    return {
      output: {
        notificationId: simulatedId('NTF', seed(ctx)),
        channel: str(ctx.config.channel),
        recipient: str(ctx.config.recipient),
        title: str(ctx.config.title) || null,
        message: str(ctx.config.message),
        urgency: str(ctx.config.urgency, 'info'),
        delivered: true,
        simulated: true,
      },
      decision: `Notified ${str(ctx.config.recipient)} via ${str(ctx.config.channel)} (simulated)`,
    };
  },
};

export const requireApproval: NodeDefinition = {
  type: 'requireApproval',
  category: 'action',
  label: 'Require Approval',
  description: 'Pauses the run until someone approves or rejects. You make the decision in the run panel.',
  icon: ShieldCheck,
  simulated: true,
  inputs: 1,
  outputs: [
    { id: 'approved', label: 'Approved', tone: 'success' },
    { id: 'rejected', label: 'Rejected', tone: 'danger' },
  ],
  fields: [
    { key: 'approver', label: 'Approver', type: 'expression', placeholder: 'finance.manager@northwind.example', required: true },
    { key: 'title', label: 'Request title', type: 'expression', required: true },
    { key: 'message', label: 'Details for the approver', type: 'textarea' },
    {
      key: 'mode',
      label: 'During test runs',
      type: 'select',
      options: [
        { value: 'manual', label: 'Ask me to decide' },
        { value: 'autoApprove', label: 'Approve automatically' },
        { value: 'autoReject', label: 'Reject automatically' },
      ],
    },
  ],
  defaults: () => ({ approver: '', title: 'Approval needed', message: '', mode: 'manual' }),
  sampleOutput: () => ({ approval: { decision: 'approved', approved: true, approver: 'name@example.com', decidedAt: '2026-01-01T09:00:00.000Z' } }),
  summary: (config) => `Approver: ${str(config.approver as JsonValue) || '—'}`,
  async execute(ctx) {
    const mode = str(ctx.config.mode, 'manual');
    const approver = str(ctx.config.approver);
    let decision: 'approved' | 'rejected';
    if (mode === 'autoApprove') decision = 'approved';
    else if (mode === 'autoReject') decision = 'rejected';
    else {
      decision = await ctx.requestApproval({ title: str(ctx.config.title, 'Approval needed'), message: str(ctx.config.message), approver });
    }
    const base = isObject(ctx.input) ? ctx.input : { input: ctx.input };
    return {
      output: { ...base, approval: { decision, approved: decision === 'approved', approver, decidedAt: ctx.now().toISOString(), mode } },
      branches: [decision],
      decision: `${decision === 'approved' ? 'Approved' : 'Rejected'}${mode === 'manual' ? '' : ' automatically'} by ${approver || 'approver'}`,
    };
  },
};

export const returnResponse: NodeDefinition = {
  type: 'returnResponse',
  category: 'action',
  label: 'Return Response',
  description: 'Sets the final result of the run, like a reply to the caller.',
  icon: Reply,
  inputs: 1,
  outputs: [],
  fields: [
    { key: 'statusCode', label: 'Status code', type: 'number', min: 100, max: 599 },
    { key: 'body', label: 'Response body', type: 'json', required: true },
  ],
  defaults: () => ({ statusCode: 200, body: '{\n  "ok": true\n}' }),
  summary: (config) => `Respond ${String(config.statusCode ?? 200)}`,
  async execute(ctx) {
    const response = { statusCode: num(ctx.config.statusCode, 200), body: ctx.config.body ?? null };
    return { output: response, response, decision: `Responded with status ${response.statusCode}` };
  },
};

export const actionNodes = [httpRequest, sendEmail, sendSms, createTicket, updateRecord, sendNotification, requireApproval, returnResponse];
