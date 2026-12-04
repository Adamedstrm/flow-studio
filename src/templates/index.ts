/**
 * Prebuilt workflow templates. All people, companies and data are fictional,
 * and every external action is simulated.
 */
import { requireNodeDefinition } from '../nodes/registry';
import '../nodes';
import type { ConditionGroup, NodeConfig, NodeType, Workflow, WorkflowEdge, WorkflowNode } from '../types/workflow';
import { uid } from '../lib/ids';

interface NodeSpec {
  key: string;
  type: NodeType;
  label: string;
  x: number;
  y: number;
  config?: NodeConfig;
  notes?: string;
}

type EdgeSpec = [from: string, handle: string, to: string];

export interface TemplateDefinition {
  id: string;
  name: string;
  description: string;
  highlights: string[];
  build: () => Workflow;
}

function cond(left: string, operator: ConditionGroup['conditions'][number]['operator'], right = '', id = uid('c_')) {
  return { id, left, operator, right };
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function buildWorkflow(templateId: string, name: string, description: string, nodes: NodeSpec[], edges: EdgeSpec[]): Workflow {
  const now = new Date().toISOString();
  const workflowNodes: WorkflowNode[] = nodes.map((spec) => ({
    id: `n_${spec.key}`,
    type: spec.type,
    key: spec.key,
    label: spec.label,
    position: { x: spec.x, y: spec.y },
    config: { ...requireNodeDefinition(spec.type).defaults(), ...(spec.config ?? {}) },
    ...(spec.notes ? { notes: spec.notes } : {}),
  }));
  const workflowEdges: WorkflowEdge[] = edges.map(([from, handle, to]) => ({
    id: `e_${from}_${handle}_${to}`,
    source: `n_${from}`,
    sourceHandle: handle,
    target: `n_${to}`,
    targetHandle: 'in',
  }));
  return { id: uid('wf_'), name, description, schemaVersion: 1, nodes: workflowNodes, edges: workflowEdges, createdAt: now, updatedAt: now, templateId };
}

/* -------------------------------------------------------------- 1. Orders */

const orderApproval: TemplateDefinition = {
  id: 'order-approval',
  name: 'Order approval',
  description: 'Orders above 5 000 SEK wait for a finance approval before they are processed. Smaller orders go straight through.',
  highlights: ['IF / ELSE', 'Require Approval', 'Two paths into one step'],
  build: () =>
    buildWorkflow(
      'order-approval',
      'Order approval',
      'Orders above 5 000 SEK need finance approval before processing.',
      [
        {
          key: 'new_order',
          type: 'manualTrigger',
          label: 'New order',
          x: 0,
          y: 160,
          config: {
            payload: json({
              order: { id: 'SO-20418', total: 7450, currency: 'SEK', lines: [{ sku: 'CH-OAK-02', name: 'Oak dining chair', qty: 6, price: 1150 }, { sku: 'CU-LIN-01', name: 'Linen cushion', qty: 2, price: 275 }] },
              customer: { name: 'Astrid Lindqvist', email: 'astrid.lindqvist@example.se', segment: 'retail' },
            }),
          },
        },
        {
          key: 'over_threshold',
          type: 'ifElse',
          label: 'Over 5 000 SEK?',
          x: 320,
          y: 160,
          config: { conditions: { combinator: 'and', conditions: [cond('{{trigger.order.total}}', 'greaterThan', '5000', 'c_total')] } },
        },
        {
          key: 'finance_approval',
          type: 'requireApproval',
          label: 'Finance approval',
          x: 640,
          y: 40,
          config: {
            approver: 'finance.lead@northwind.example',
            title: 'Approve order {{trigger.order.id}} ({{trigger.order.total}} SEK)',
            message: '{{trigger.customer.name}} ordered {{trigger.order.lines | length}} lines for {{trigger.order.total}} SEK.',
            mode: 'manual',
          },
        },
        {
          key: 'process_order',
          type: 'updateRecord',
          label: 'Process order',
          x: 980,
          y: 180,
          config: {
            system: 'orders',
            operation: 'update',
            recordType: 'Order',
            recordId: '{{trigger.order.id}}',
            fields: [
              { id: 'f1', key: 'status', value: 'processing' },
              { id: 'f2', key: 'approval', value: '{{input.approval.decision | default:"not required"}}' },
            ],
          },
        },
        {
          key: 'confirm_customer',
          type: 'sendEmail',
          label: 'Confirm to customer',
          x: 1300,
          y: 180,
          config: {
            to: '{{trigger.customer.email}}',
            subject: 'Your order {{trigger.order.id}} is being prepared',
            body: 'Hi {{trigger.customer.name}},\n\nThanks for your order of {{trigger.order.total}} SEK. We are packing it now.\n\nNorthwind Goods',
          },
        },
        {
          key: 'notify_rejected',
          type: 'sendNotification',
          label: 'Tell sales: rejected',
          x: 980,
          y: -60,
          config: { channel: 'chat', recipient: '#sales-orders', title: 'Order {{trigger.order.id}} rejected', message: 'Finance rejected order {{trigger.order.id}} for {{trigger.customer.name}}.', urgency: 'warning' },
        },
      ],
      [
        ['new_order', 'out', 'over_threshold'],
        ['over_threshold', 'true', 'finance_approval'],
        ['over_threshold', 'false', 'process_order'],
        ['finance_approval', 'approved', 'process_order'],
        ['finance_approval', 'rejected', 'notify_rejected'],
        ['process_order', 'out', 'confirm_customer'],
      ],
    ),
};

/* ------------------------------------------------------ 2. Service routing */

const serviceRouting: TemplateDefinition = {
  id: 'customer-service-routing',
  name: 'Customer service routing',
  description: 'Classifies an incoming message and opens a ticket in the right queue: Economy, Delivery or Returns.',
  highlights: ['Intent Classification', 'Switch', 'Create Ticket'],
  build: () =>
    buildWorkflow(
      'customer-service-routing',
      'Customer service routing',
      'Route customer messages to the right support queue.',
      [
        {
          key: 'incoming_message',
          type: 'manualTrigger',
          label: 'Incoming message',
          x: 0,
          y: 200,
          config: {
            payload: json({
              channel: 'email',
              customer: { name: 'Johan Berg', email: 'johan.berg@example.se', customerId: 'C-88213' },
              message: "Hi, my parcel for order SO-20577 still hasn't arrived and the tracking has not updated since Monday. When will it be delivered?",
            }),
          },
        },
        {
          key: 'classify_intent',
          type: 'intentClassification',
          label: 'Classify intent',
          x: 320,
          y: 200,
          config: {
            text: '{{trigger.message}}',
            intents: [
              { id: 'i_econ', key: 'economy', value: 'invoice, payment, billing, charged, refund, price, receipt, pay' },
              { id: 'i_del', key: 'delivery', value: 'delivery, delivered, parcel, tracking, shipping, arrived, late, courier' },
              { id: 'i_ret', key: 'returns', value: 'return, exchange, send back, wrong size, damaged, broken' },
            ],
            fallbackIntent: 'other',
            minConfidence: 0.5,
          },
        },
        {
          key: 'route_by_intent',
          type: 'switch',
          label: 'Route by intent',
          x: 640,
          y: 200,
          config: {
            value: '{{nodes.classify_intent.output.intent}}',
            matchMode: 'equals',
            cases: [
              { id: 'case_economy', key: 'Economy', value: 'economy' },
              { id: 'case_delivery', key: 'Delivery', value: 'delivery' },
              { id: 'case_returns', key: 'Returns', value: 'returns' },
            ],
          },
        },
        ...(
          [
            ['ticket_economy', 'Economy ticket', 'Economy', 0],
            ['ticket_delivery', 'Delivery ticket', 'Delivery', 140],
            ['ticket_returns', 'Returns ticket', 'Returns', 280],
            ['ticket_general', 'General ticket', 'General', 420],
          ] as const
        ).map(([key, label, queue, y]) => ({
          key,
          type: 'createTicket' as const,
          label,
          x: 980,
          y: y - 10,
          config: {
            system: 'support',
            queue,
            title: '{{trigger.customer.name}}: {{nodes.classify_intent.output.intent}} enquiry',
            description: '{{trigger.message}}\n\nClassified as {{nodes.classify_intent.output.intent}} ({{nodes.classify_intent.output.confidence}}).',
            priority: queue === 'Delivery' ? 'high' : 'normal',
            requester: '{{trigger.customer.email}}',
          },
        })),
      ],
      [
        ['incoming_message', 'out', 'classify_intent'],
        ['classify_intent', 'out', 'route_by_intent'],
        ['route_by_intent', 'case_economy', 'ticket_economy'],
        ['route_by_intent', 'case_delivery', 'ticket_delivery'],
        ['route_by_intent', 'case_returns', 'ticket_returns'],
        ['route_by_intent', 'default', 'ticket_general'],
      ],
    ),
};

/* --------------------------------------------------------------- 3. Refund */

const refundProcessing: TemplateDefinition = {
  id: 'refund-processing',
  name: 'Refund processing',
  description: 'Checks the refund amount, asks for approval above 1 000 SEK, updates the finance record and notifies the customer.',
  highlights: ['Validation branch', 'Approval threshold', 'Update Record'],
  build: () =>
    buildWorkflow(
      'refund-processing',
      'Refund processing',
      'Validate, approve and book customer refunds.',
      [
        {
          key: 'refund_request',
          type: 'manualTrigger',
          label: 'Refund request',
          x: 0,
          y: 200,
          config: {
            payload: json({
              refund: { id: 'RF-3381', orderId: 'SO-19022', amount: 2450, currency: 'SEK', reason: 'Arrived damaged' },
              customer: { name: 'Sofia Ek', email: 'sofia.ek@example.se', phone: '+46 70 123 45 67' },
            }),
          },
        },
        {
          key: 'validate_amount',
          type: 'ifElse',
          label: 'Valid amount?',
          x: 300,
          y: 200,
          config: {
            conditions: {
              combinator: 'and',
              conditions: [cond('{{trigger.refund.amount}}', 'greaterThan', '0', 'c_pos'), cond('{{trigger.refund.amount}}', 'lessThanOrEqual', '50000', 'c_max'), cond('{{trigger.refund.orderId}}', 'isNotEmpty', '', 'c_order')],
            },
          },
        },
        {
          key: 'needs_approval',
          type: 'ifElse',
          label: 'Approval required?',
          x: 600,
          y: 120,
          config: { conditions: { combinator: 'or', conditions: [cond('{{trigger.refund.amount}}', 'greaterThan', '1000', 'c_amt')] } },
        },
        {
          key: 'refund_approval',
          type: 'requireApproval',
          label: 'Approve refund',
          x: 900,
          y: 20,
          config: {
            approver: 'refunds@northwind.example',
            title: 'Refund {{trigger.refund.id}}: {{trigger.refund.amount}} SEK',
            message: 'Reason: {{trigger.refund.reason}}. Order {{trigger.refund.orderId}}.',
            mode: 'manual',
          },
        },
        {
          key: 'book_refund',
          type: 'updateRecord',
          label: 'Book refund',
          x: 1220,
          y: 140,
          config: {
            system: 'finance',
            operation: 'update',
            recordType: 'Refund',
            recordId: '{{trigger.refund.id}}',
            fields: [
              { id: 'f1', key: 'status', value: 'paid' },
              { id: 'f2', key: 'amount', value: '{{trigger.refund.amount}}' },
            ],
          },
        },
        {
          key: 'notify_customer',
          type: 'sendNotification',
          label: 'Notify customer',
          x: 1520,
          y: 140,
          config: {
            channel: 'push',
            recipient: '{{trigger.customer.phone}}',
            title: 'Refund on its way',
            message: 'Hi {{trigger.customer.name}}, your refund of {{trigger.refund.amount}} SEK for order {{trigger.refund.orderId}} has been approved.',
            urgency: 'info',
          },
        },
        {
          key: 'refund_declined',
          type: 'sendEmail',
          label: 'Explain decline',
          x: 1220,
          y: -80,
          config: { to: '{{trigger.customer.email}}', subject: 'About your refund {{trigger.refund.id}}', body: 'Hi {{trigger.customer.name}},\n\nWe could not approve this refund. A colleague will contact you within two business days.' },
        },
        {
          key: 'flag_invalid',
          type: 'sendNotification',
          label: 'Flag invalid request',
          x: 600,
          y: 360,
          config: { channel: 'chat', recipient: '#refunds', title: 'Invalid refund request', message: 'Refund {{trigger.refund.id}} has an invalid amount ({{trigger.refund.amount}}).', urgency: 'warning' },
        },
      ],
      [
        ['refund_request', 'out', 'validate_amount'],
        ['validate_amount', 'true', 'needs_approval'],
        ['validate_amount', 'false', 'flag_invalid'],
        ['needs_approval', 'true', 'refund_approval'],
        ['needs_approval', 'false', 'book_refund'],
        ['refund_approval', 'approved', 'book_refund'],
        ['refund_approval', 'rejected', 'refund_declined'],
        ['book_refund', 'out', 'notify_customer'],
      ],
    ),
};

/* ----------------------------------------------------------------- 4. Lead */

const leadQualification: TemplateDefinition = {
  id: 'lead-qualification',
  name: 'Lead qualification',
  description: 'Scores a new lead. Qualified leads become CRM opportunities with a welcome email; the rest go to nurturing.',
  highlights: ['Math Operation', 'AND conditions', 'Create Record'],
  build: () =>
    buildWorkflow(
      'lead-qualification',
      'Lead qualification',
      'Score inbound leads and hand qualified ones to sales.',
      [
        {
          key: 'new_lead',
          type: 'manualTrigger',
          label: 'New lead',
          x: 0,
          y: 160,
          config: {
            payload: json({
              lead: { name: 'Elin Karlsson', company: 'Kustlinje Logistik AB', email: 'elin.karlsson@kustlinje.example', employees: 240, source: 'webinar', fitScore: 46, engagementScore: 38 },
            }),
          },
        },
        {
          key: 'lead_score',
          type: 'mathOperation',
          label: 'Evaluate lead score',
          x: 300,
          y: 160,
          config: { operation: 'add', a: '{{trigger.lead.fitScore}}', b: '{{trigger.lead.engagementScore}}', decimals: 0, resultField: 'leadScore' },
        },
        {
          key: 'is_qualified',
          type: 'ifElse',
          label: 'Qualified?',
          x: 600,
          y: 160,
          config: {
            conditions: {
              combinator: 'and',
              conditions: [cond('{{input.leadScore}}', 'greaterThanOrEqual', '70', 'c_score'), cond('{{trigger.lead.email}}', 'isNotEmpty', '', 'c_email'), cond('{{trigger.lead.employees}}', 'greaterThanOrEqual', '20', 'c_size')],
            },
          },
        },
        {
          key: 'create_opportunity',
          type: 'updateRecord',
          label: 'Create opportunity',
          x: 920,
          y: 60,
          config: {
            system: 'crm',
            operation: 'create',
            recordType: 'Opportunity',
            fields: [
              { id: 'f1', key: 'company', value: '{{trigger.lead.company}}' },
              { id: 'f2', key: 'contact', value: '{{trigger.lead.name}}' },
              { id: 'f3', key: 'score', value: '{{nodes.lead_score.output.leadScore}}' },
              { id: 'f4', key: 'stage', value: 'Discovery' },
            ],
          },
        },
        {
          key: 'welcome_email',
          type: 'sendEmail',
          label: 'Send welcome email',
          x: 1240,
          y: 60,
          config: {
            to: '{{trigger.lead.email}}',
            cc: 'sales@northwind.example',
            subject: 'Next steps for {{trigger.lead.company}}',
            body: 'Hi {{trigger.lead.name}},\n\nThanks for joining our {{trigger.lead.source}}. I would love to show you how teams like yours automate order handling. Does Thursday work for a 20-minute call?\n\nViktor Holm\nNorthwind Goods',
          },
        },
        {
          key: 'nurture',
          type: 'updateRecord',
          label: 'Add to nurture list',
          x: 920,
          y: 280,
          config: {
            system: 'crm',
            operation: 'upsert',
            recordType: 'Lead',
            recordId: '{{trigger.lead.email}}',
            fields: [
              { id: 'f1', key: 'status', value: 'nurture' },
              { id: 'f2', key: 'score', value: '{{input.leadScore}}' },
            ],
          },
        },
      ],
      [
        ['new_lead', 'out', 'lead_score'],
        ['lead_score', 'out', 'is_qualified'],
        ['is_qualified', 'true', 'create_opportunity'],
        ['is_qualified', 'false', 'nurture'],
        ['create_opportunity', 'out', 'welcome_email'],
      ],
    ),
};

/* ------------------------------------------------------------ 5. Knowledge */

const knowledgeAssistant: TemplateDefinition = {
  id: 'ai-knowledge-assistant',
  name: 'AI knowledge assistant',
  description: 'Understands a customer question, finds the relevant help article and drafts a grounded reply.',
  highlights: ['Intent Classification', 'Knowledge Lookup', 'AI Agent', 'Return Response'],
  build: () =>
    buildWorkflow(
      'ai-knowledge-assistant',
      'AI knowledge assistant',
      'Answer customer questions from the help centre.',
      [
        {
          key: 'question',
          type: 'manualTrigger',
          label: 'Customer question',
          x: 0,
          y: 160,
          config: {
            payload: json({ customer: { name: 'Maja Nilsson', email: 'maja.nilsson@example.se' }, message: 'Hello! I returned a jacket last week. When will I get my refund?' }),
          },
        },
        {
          key: 'classify_intent',
          type: 'intentClassification',
          label: 'Classify intent',
          x: 300,
          y: 160,
          config: {
            text: '{{trigger.message}}',
            intents: [
              { id: 'i1', key: 'refund', value: 'refund, money back, reimbursed, credit' },
              { id: 'i2', key: 'delivery', value: 'delivery, parcel, tracking, shipping, arrive' },
              { id: 'i3', key: 'returns', value: 'return label, exchange, send back' },
              { id: 'i4', key: 'billing', value: 'invoice, payment, charged, billing' },
            ],
            fallbackIntent: 'general',
            minConfidence: 0,
          },
        },
        {
          key: 'knowledge_lookup',
          type: 'knowledgeLookup',
          label: 'Find help articles',
          x: 600,
          y: 160,
          config: { query: '{{trigger.message}} {{nodes.classify_intent.output.intent}}', knowledgeBase: 'support', topK: 2, minScore: 0.1 },
        },
        {
          key: 'ai_agent',
          type: 'aiAgent',
          label: 'Draft answer',
          x: 900,
          y: 160,
          config: {
            instructions: 'You are Northwind Goods customer service. Answer briefly and only from the provided articles. If unsure, hand over to a colleague.',
            message: '{{trigger.message}}',
            context: '{{nodes.knowledge_lookup.output.results}}',
            customerName: '{{trigger.customer.name}}',
            tone: 'friendly',
          },
        },
        {
          key: 'respond',
          type: 'returnResponse',
          label: 'Return response',
          x: 1200,
          y: 160,
          config: {
            statusCode: 200,
            body: json({
              reply: '{{nodes.ai_agent.output.reply}}',
              intent: '{{nodes.classify_intent.output.intent}}',
              confidence: '{{nodes.classify_intent.output.confidence}}',
              sources: '{{nodes.ai_agent.output.sources}}',
            }),
          },
        },
      ],
      [
        ['question', 'out', 'classify_intent'],
        ['classify_intent', 'out', 'knowledge_lookup'],
        ['knowledge_lookup', 'out', 'ai_agent'],
        ['ai_agent', 'out', 'respond'],
      ],
    ),
};

/* ------------------------------------------------------------- 6. Stock */

const lowStockAlerts: TemplateDefinition = {
  id: 'low-stock-alerts',
  name: 'Low stock purchase requests',
  description: 'Every morning, finds products below their reorder point and opens one purchase request per product.',
  highlights: ['Scheduled Trigger', 'Filter', 'Loop'],
  build: () =>
    buildWorkflow(
      'low-stock-alerts',
      'Low stock purchase requests',
      'Daily stock check with one purchase request per low item.',
      [
        {
          key: 'every_morning',
          type: 'scheduleTrigger',
          label: 'Every weekday 07:30',
          x: 0,
          y: 160,
          config: {
            mode: 'cron',
            cron: '30 7 * * 1-5',
            timezone: 'Europe/Stockholm',
            payload: json({
              warehouse: 'Göteborg',
              products: [
                { sku: 'CH-OAK-02', name: 'Oak dining chair', stock: 4, reorderPoint: 12, supplier: 'Snickeri Norr' },
                { sku: 'TB-ASH-01', name: 'Ash side table', stock: 31, reorderPoint: 10, supplier: 'Snickeri Norr' },
                { sku: 'LA-BRS-04', name: 'Brass reading lamp', stock: 2, reorderPoint: 8, supplier: 'Ljusverkstan' },
                { sku: 'RU-WOL-07', name: 'Wool rug 160×230', stock: 9, reorderPoint: 6, supplier: 'Väveriet' },
              ],
            }),
          },
        },
        {
          key: 'low_stock',
          type: 'filter',
          label: 'Below reorder point',
          x: 300,
          y: 160,
          config: {
            items: '{{trigger.data.products}}',
            conditions: { combinator: 'and', conditions: [cond('{{item.stock}}', 'lessThan', '{{item.reorderPoint}}', 'c_low')] },
          },
        },
        { key: 'each_product', type: 'loop', label: 'For each product', x: 600, y: 160, config: { items: '{{nodes.low_stock.output.items}}', maxIterations: 50 } },
        {
          key: 'reorder_qty',
          type: 'mathOperation',
          label: 'Reorder quantity',
          x: 900,
          y: 40,
          config: { operation: 'multiply', a: '{{loop.item.reorderPoint}}', b: '2', decimals: 0, resultField: 'quantity' },
        },
        {
          key: 'purchase_request',
          type: 'createTicket',
          label: 'Purchase request',
          x: 1200,
          y: 40,
          config: {
            system: 'it',
            queue: 'Purchasing',
            title: 'Reorder {{input.quantity}} × {{loop.item.name}} ({{loop.item.sku}})',
            description: 'Stock in {{trigger.data.warehouse}}: {{loop.item.stock}} (reorder point {{loop.item.reorderPoint}}). Supplier: {{loop.item.supplier}}.',
            priority: 'high',
          },
        },
        {
          key: 'summary',
          type: 'sendNotification',
          label: 'Post summary',
          x: 900,
          y: 300,
          config: { channel: 'chat', recipient: '#purchasing', title: 'Stock check {{trigger.data.warehouse}}', message: '{{input.count}} purchase requests created this morning.', urgency: 'info' },
        },
      ],
      [
        ['every_morning', 'out', 'low_stock'],
        ['low_stock', 'out', 'each_product'],
        ['each_product', 'item', 'reorder_qty'],
        ['reorder_qty', 'out', 'purchase_request'],
        ['each_product', 'done', 'summary'],
      ],
    ),
};

export const TEMPLATES: TemplateDefinition[] = [orderApproval, serviceRouting, refundProcessing, leadQualification, knowledgeAssistant, lowStockAlerts];

export function getTemplate(id: string): TemplateDefinition | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
