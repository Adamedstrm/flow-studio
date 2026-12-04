import { describe, expect, it } from 'vitest';
import { validateWorkflow } from '../engine/validation';
import { wouldCreateCycle } from '../engine/graph';
import { cond, edge, ifNode, node, trigger, workflow } from './helpers';

const codes = (wf: Parameters<typeof validateWorkflow>[0]) => {
  const r = validateWorkflow(wf);
  return { errors: r.errors.map((e) => e.code), warnings: r.warnings.map((w) => w.code), result: r };
};

describe('workflow validation', () => {
  it('accepts a valid workflow', () => {
    const wf = workflow([trigger({ a: 1 }), node('t', 'textFormatter', { template: '{{trigger.a}}' })], [edge('trigger_node', 't')]);
    expect(validateWorkflow(wf)).toMatchObject({ valid: true, errors: [], warnings: [] });
  });

  it('flags an empty workflow and a missing trigger', () => {
    expect(codes(workflow([], [])).errors).toEqual(['emptyWorkflow']);
    expect(codes(workflow([node('a', 'setVariable')], [])).errors).toContain('noTrigger');
  });

  it('warns about multiple triggers and unreachable nodes', () => {
    const wf = workflow([trigger({}), node('t2', 'webhookTrigger'), node('orphan', 'setVariable')], []);
    const { warnings, result } = codes(wf);
    expect(warnings).toContain('multipleTriggers');
    expect(result.warnings.find((w) => w.code === 'unreachable')?.nodeId).toBe('orphan');
  });

  it('detects circular dependencies', () => {
    const wf = workflow([trigger({}), node('a', 'setVariable'), node('b', 'setVariable')], [edge('trigger_node', 'a'), edge('a', 'b'), edge('b', 'a')]);
    expect(codes(wf).errors).toContain('cycle');
    expect(wouldCreateCycle(wf, 'b', 'a')).toBe(true);
    expect(wouldCreateCycle(workflow(wf.nodes, [edge('trigger_node', 'a')]), 'a', 'b')).toBe(false);
  });

  it('detects invalid connections', () => {
    const wf = workflow(
      [trigger({}), node('a', 'setVariable'), node('check', 'ifElse')],
      [edge('a', 'trigger_node'), edge('trigger_node', 'ghost'), edge('trigger_node', 'a', 'nope'), edge('trigger_node', 'check')],
    );
    const { result } = codes(wf);
    const messages = result.errors.filter((e) => e.code === 'invalidConnection').map((e) => e.message);
    expect(messages.some((m) => m.includes('is a trigger'))).toBe(true);
    expect(messages.some((m) => m.includes('no longer exists'))).toBe(true);
    expect(messages.some((m) => m.includes('has no output "nope"'))).toBe(true);
  });

  it('reports missing required configuration', () => {
    const wf = workflow([trigger({}), node('mail', 'sendEmail', { to: '', subject: '', body: 'x' })], [edge('trigger_node', 'mail')]);
    const { result } = codes(wf);
    const fields = result.errors.filter((e) => e.code === 'missingConfig').map((e) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['to', 'subject']));
  });

  it('requires at least one condition with a value on IF / ELSE', () => {
    const wf = workflow([trigger({}), ifNode('check', [cond('', 'equals', '')])], [edge('trigger_node', 'check')]);
    expect(codes(wf).result.errors.some((e) => e.field === 'conditions')).toBe(true);
  });

  it('hides required checks for fields that are not shown', () => {
    // Record ID is only needed for update / upsert.
    const wf = workflow([trigger({}), node('r', 'updateRecord', { operation: 'create', recordType: 'Lead', recordId: '', fields: [{ id: '1', key: 'a', value: 'b' }] })], [edge('trigger_node', 'r')]);
    expect(validateWorkflow(wf).valid).toBe(true);
  });

  it('flags invalid JSON and expression syntax', () => {
    const wf = workflow([node('trigger_node', 'manualTrigger', { payload: '{ nope' }), node('t', 'textFormatter', { template: 'Hi {{trigger.name' })], [edge('trigger_node', 't')]);
    const { errors } = codes(wf);
    expect(errors).toContain('invalidJson');
    expect(errors).toContain('invalidExpression');
  });

  it('accepts JSON with bare expressions', () => {
    const wf = workflow([trigger({}), node('r', 'returnResponse', { body: '{"tags": {{trigger.tags}}}' })], [edge('trigger_node', 'r')]);
    expect(validateWorkflow(wf).errors).toEqual([]);
  });

  it('warns about references to unknown or later steps', () => {
    const wf = workflow(
      [trigger({}), node('a', 'textFormatter', { template: '{{nodes.b.output.text}} {{nodes.ghost.output}} {{oops.x}}' }), node('b', 'textFormatter', { template: 'x' })],
      [edge('trigger_node', 'a'), edge('a', 'b')],
    );
    const messages = validateWorkflow(wf).warnings.map((w) => w.message);
    expect(messages.some((m) => m.includes('"b", which does not run before it'))).toBe(true);
    expect(messages.some((m) => m.includes('"ghost" that does not exist'))).toBe(true);
    expect(messages.some((m) => m.includes('Expressions start with'))).toBe(true);
  });

  it('flags duplicate node keys', () => {
    const a = node('a', 'setVariable');
    const b = { ...node('b', 'setVariable'), key: 'a' };
    expect(codes(workflow([trigger({}), a, b], [edge('trigger_node', 'a'), edge('trigger_node', 'b')])).errors).toContain('duplicateKey');
  });
});
