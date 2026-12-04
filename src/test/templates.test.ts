import { describe, expect, it, vi } from 'vitest';
import { WorkflowExecution, executeWorkflow } from '../engine/executor';
import { validateWorkflow } from '../engine/validation';
import { TEMPLATES, getTemplate } from '../templates';
import type { Workflow } from '../types/workflow';
import { executedKeys, fast } from './helpers';

function withPayload(wf: Workflow, key: string, mutate: (payload: Record<string, any>) => void): Workflow {
  const node = wf.nodes.find((n) => n.key === key)!;
  const payload = JSON.parse(String(node.config.payload));
  mutate(payload);
  node.config.payload = JSON.stringify(payload);
  return wf;
}

async function runWithDecision(wf: Workflow, decision: 'approved' | 'rejected') {
  const exec = new WorkflowExecution(wf, fast);
  const promise = exec.start();
  await vi.waitFor(() => expect(exec.getPendingApprovals().length + (exec.run.status === 'success' ? 1 : 0)).toBeGreaterThan(0));
  for (const pending of exec.getPendingApprovals()) exec.resolveApproval(pending.nodeId, decision);
  return promise;
}

describe('templates', () => {
  it('ships at least five templates that validate cleanly', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(5);
    for (const t of TEMPLATES) {
      const result = validateWorkflow(t.build());
      expect({ id: t.id, errors: result.errors, warnings: result.warnings }).toEqual({ id: t.id, errors: [], warnings: [] });
    }
  });

  describe('order approval', () => {
    it('asks for approval above 5 000 SEK, then processes the order', async () => {
      const run = await runWithDecision(getTemplate('order-approval')!.build(), 'approved');
      expect(run.status).toBe('success');
      expect(executedKeys(run)).toEqual(['new_order', 'over_threshold', 'finance_approval', 'process_order', 'confirm_customer']);
      const processed = run.steps.find((s) => s.nodeKey === 'process_order')!;
      expect(processed.output).toMatchObject({ recordId: 'SO-20418', fields: { status: 'processing', approval: 'approved' } });
    });

    it('notifies sales when finance rejects', async () => {
      const run = await runWithDecision(getTemplate('order-approval')!.build(), 'rejected');
      expect(executedKeys(run)).toEqual(['new_order', 'over_threshold', 'finance_approval', 'notify_rejected']);
      expect(run.nodeStatus.n_process_order).toBe('skipped');
    });

    it('bypasses approval for small orders', async () => {
      const wf = withPayload(getTemplate('order-approval')!.build(), 'new_order', (p) => (p.order.total = 1200));
      const run = await executeWorkflow(wf, fast);
      expect(executedKeys(run)).toEqual(['new_order', 'over_threshold', 'process_order', 'confirm_customer']);
      expect(run.nodeStatus.n_finance_approval).toBe('skipped');
      expect(run.steps.find((s) => s.nodeKey === 'process_order')!.output).toMatchObject({ fields: { approval: 'not required' } });
    });
  });

  describe('customer service routing', () => {
    const route = async (message: string) => {
      const wf = withPayload(getTemplate('customer-service-routing')!.build(), 'incoming_message', (p) => (p.message = message));
      const run = await executeWorkflow(wf, fast);
      expect(run.status).toBe('success');
      return executedKeys(run).at(-1);
    };
    it('routes each intent to its queue', async () => {
      expect(await route("My parcel hasn't arrived and tracking is stuck")).toBe('ticket_delivery');
      expect(await route('I was charged twice on my invoice')).toBe('ticket_economy');
      expect(await route('I want to return the jacket, wrong size')).toBe('ticket_returns');
      expect(await route('Do you sell gift cards?')).toBe('ticket_general');
    });
    it('creates a ticket with deterministic simulated data', async () => {
      const a = await executeWorkflow(getTemplate('customer-service-routing')!.build(), fast);
      const b = await executeWorkflow(getTemplate('customer-service-routing')!.build(), fast);
      expect(a.steps.at(-1)!.output).toEqual(b.steps.at(-1)!.output);
      expect(a.steps.at(-1)!.output).toMatchObject({ queue: 'Delivery', status: 'open', simulated: true });
    });
  });

  describe('refund processing', () => {
    it('requires approval above 1 000 SEK', async () => {
      const run = await runWithDecision(getTemplate('refund-processing')!.build(), 'approved');
      expect(executedKeys(run)).toEqual(['refund_request', 'validate_amount', 'needs_approval', 'refund_approval', 'book_refund', 'notify_customer']);
    });
    it('books small refunds without approval', async () => {
      const wf = withPayload(getTemplate('refund-processing')!.build(), 'refund_request', (p) => (p.refund.amount = 300));
      const run = await executeWorkflow(wf, fast);
      expect(executedKeys(run)).toEqual(['refund_request', 'validate_amount', 'needs_approval', 'book_refund', 'notify_customer']);
    });
    it('flags invalid amounts', async () => {
      const wf = withPayload(getTemplate('refund-processing')!.build(), 'refund_request', (p) => (p.refund.amount = -50));
      const run = await executeWorkflow(wf, fast);
      expect(executedKeys(run)).toEqual(['refund_request', 'validate_amount', 'flag_invalid']);
    });
  });

  describe('lead qualification', () => {
    it('creates an opportunity and emails qualified leads', async () => {
      const run = await executeWorkflow(getTemplate('lead-qualification')!.build(), fast);
      expect(executedKeys(run)).toEqual(['new_lead', 'lead_score', 'is_qualified', 'create_opportunity', 'welcome_email']);
      expect(run.steps[1].output).toMatchObject({ leadScore: 84 });
      expect(run.steps[3].output).toMatchObject({ operation: 'created', fields: { score: 84, company: 'Kustlinje Logistik AB' } });
    });
    it('sends low scores to nurturing', async () => {
      const wf = withPayload(getTemplate('lead-qualification')!.build(), 'new_lead', (p) => (p.lead.engagementScore = 5));
      const run = await executeWorkflow(wf, fast);
      expect(executedKeys(run)).toEqual(['new_lead', 'lead_score', 'is_qualified', 'nurture']);
    });
  });

  describe('AI knowledge assistant', () => {
    it('returns a grounded, deterministic answer', async () => {
      const run = await executeWorkflow(getTemplate('ai-knowledge-assistant')!.build(), fast);
      expect(run.status).toBe('success');
      expect(run.steps[1].output).toMatchObject({ intent: 'refund' });
      expect(run.steps[2].output).toMatchObject({ topResult: { id: 'KB-103' } });
      const response = run.response as { statusCode: number; body: { reply: string; sources: string[] } };
      expect(response.statusCode).toBe(200);
      expect(response.body.reply).toMatch(/^Hi Maja,/);
      expect(response.body.reply).toMatch(/5 business days/);
      expect(response.body.sources[0]).toBe('KB-103');
    });
  });

  describe('low stock purchase requests', () => {
    it('opens one purchase request per low-stock product', async () => {
      const run = await executeWorkflow(getTemplate('low-stock-alerts')!.build(), fast);
      expect(run.status).toBe('success');
      const tickets = run.steps.filter((s) => s.nodeKey === 'purchase_request');
      expect(tickets).toHaveLength(2);
      expect(tickets[0].output).toMatchObject({ title: 'Reorder 24 × Oak dining chair (CH-OAK-02)' });
      expect(run.steps.at(-1)!.output).toMatchObject({ message: '2 purchase requests created this morning.' });
    });
  });
});
