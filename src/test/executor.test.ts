import { describe, expect, it, vi } from 'vitest';
import { WorkflowExecution, executeWorkflow } from '../engine/executor';
import { cond, edge, executedKeys, fast, ifNode, node, trigger, workflow } from './helpers';

describe('execution order and data passing', () => {
  it('runs nodes in connection order and passes JSON between them', async () => {
    const wf = workflow(
      [
        trigger({ order: { total: 100 } }),
        node('double', 'mathOperation', { operation: 'multiply', a: '{{trigger.order.total}}', b: '2', resultField: 'doubled' }),
        node('label', 'textFormatter', { template: 'Total is {{input.doubled}}', resultField: 'text' }),
      ],
      [edge('trigger_node', 'double'), edge('double', 'label')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('success');
    expect(executedKeys(run)).toEqual(['trigger_node', 'double', 'label']);
    const label = run.steps.find((s) => s.nodeKey === 'label')!;
    expect(label.input).toEqual({ order: { total: 100 }, doubled: 200 });
    expect(label.output).toEqual({ order: { total: 100 }, doubled: 200, text: 'Total is 200' });
    expect(run.edgeStatus['double:out->label']).toBe('taken');
  });

  it('executes branches breadth-first and records durations', async () => {
    const wf = workflow(
      [trigger({}), node('a', 'setVariable'), node('b', 'setVariable'), node('a2', 'setVariable')],
      [edge('trigger_node', 'a'), edge('trigger_node', 'b'), edge('a', 'a2')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(executedKeys(run)).toEqual(['trigger_node', 'a', 'b', 'a2']);
    for (const step of run.steps) expect(typeof step.durationMs).toBe('number');
    expect(run.finishedAt).toBeDefined();
  });

  it('makes earlier outputs available as {{nodes.key.output}}', async () => {
    const wf = workflow(
      [
        trigger({ message: 'My parcel is late, where is the delivery?' }),
        node('classify', 'intentClassification', {
          text: '{{trigger.message}}',
          intents: [
            { id: 'a', key: 'delivery', value: 'parcel, delivery, late' },
            { id: 'b', key: 'billing', value: 'invoice' },
          ],
        }),
        node('t', 'textFormatter', { template: 'Intent={{nodes.classify.output.intent}}' }),
      ],
      [edge('trigger_node', 'classify'), edge('classify', 't')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.steps[2].output).toMatchObject({ text: 'Intent=delivery' });
  });

  it('uses a run-time payload instead of the configured sample', async () => {
    const wf = workflow([trigger({ a: 1 }), node('t', 'textFormatter', { template: '{{trigger.a}}' })], [edge('trigger_node', 't')]);
    const run = await executeWorkflow(wf, { ...fast, triggerPayload: { a: 42 } });
    expect(run.steps[1].output).toMatchObject({ text: '42' });
  });

  it('stores Set Variable values in {{vars}}', async () => {
    const wf = workflow(
      [trigger({}), node('set', 'setVariable', { variables: [{ id: '1', key: 'limit', value: '5000' }] }), node('t', 'mathOperation', { operation: 'add', a: '{{vars.limit}}', b: '1' })],
      [edge('trigger_node', 'set'), edge('set', 't')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.steps[2].output).toMatchObject({ result: 5001, limit: 5000 });
  });
});

describe('conditional branching', () => {
  const build = (total: number, combinator: 'and' | 'or' = 'and') =>
    workflow(
      [
        trigger({ order: { total, country: 'SE' } }),
        ifNode('check', [cond('{{trigger.order.total}}', 'greaterThan', '5000'), cond('{{trigger.order.country}}', 'equals', 'NO')], combinator),
        node('yes', 'setVariable'),
        node('no', 'setVariable'),
        node('after_yes', 'setVariable'),
      ],
      [edge('trigger_node', 'check'), edge('check', 'yes', 'true'), edge('check', 'no', 'false'), edge('yes', 'after_yes')],
    );

  it('follows the FALSE branch for AND when one condition fails and skips the other branch', async () => {
    const run = await executeWorkflow(build(7450, 'and'), fast);
    expect(executedKeys(run)).toEqual(['trigger_node', 'check', 'no']);
    expect(run.nodeStatus.yes).toBe('skipped');
    expect(run.nodeStatus.after_yes).toBe('skipped');
    expect(run.edgeStatus['check:true->yes']).toBe('skipped');
    expect(run.steps[1].decision).toMatch(/FALSE branch/);
  });

  it('follows the TRUE branch for OR when one condition passes', async () => {
    const run = await executeWorkflow(build(7450, 'or'), fast);
    expect(executedKeys(run)).toEqual(['trigger_node', 'check', 'yes', 'after_yes']);
    expect(run.steps[1].branches).toEqual(['true']);
  });

  it('routes Switch to the matching case or Default', async () => {
    const make = (intent: string) =>
      workflow(
        [
          trigger({ intent }),
          node('route', 'switch', {
            value: '{{trigger.intent}}',
            cases: [
              { id: 'c_del', key: 'Delivery', value: 'delivery' },
              { id: 'c_ret', key: 'Returns', value: 'returns' },
            ],
          }),
          node('del', 'setVariable'),
          node('ret', 'setVariable'),
          node('other', 'setVariable'),
        ],
        [edge('trigger_node', 'route'), edge('route', 'del', 'c_del'), edge('route', 'ret', 'c_ret'), edge('route', 'other', 'default')],
      );
    expect(executedKeys(await executeWorkflow(make('returns'), fast))).toEqual(['trigger_node', 'route', 'ret']);
    expect(executedKeys(await executeWorkflow(make('weather'), fast))).toEqual(['trigger_node', 'route', 'other']);
  });

  it('Merge waits for active branches and ignores skipped ones', async () => {
    const wf = workflow(
      [
        trigger({ v: 1 }),
        ifNode('check', [cond('{{trigger.v}}', 'equals', '1')]),
        node('a', 'setVariable', { variables: [{ id: '1', key: 'a', value: 'A' }], keepInput: false }),
        node('b', 'setVariable', { variables: [{ id: '1', key: 'b', value: 'B' }], keepInput: false }),
        node('c', 'setVariable', { variables: [{ id: '1', key: 'c', value: 'C' }], keepInput: false }),
        node('merge', 'merge', { mode: 'object' }),
      ],
      [edge('trigger_node', 'check'), edge('check', 'a', 'true'), edge('check', 'b', 'false'), edge('trigger_node', 'c'), edge('a', 'merge'), edge('b', 'merge'), edge('c', 'merge')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('success');
    const merge = run.steps.find((s) => s.nodeKey === 'merge')!;
    expect(merge.output).toEqual({ a: 'A', c: 'C' });
    expect(run.steps.filter((s) => s.nodeKey === 'merge')).toHaveLength(1);
    expect(run.nodeStatus.b).toBe('skipped');
  });

  it('a step reached by two exclusive branches runs once', async () => {
    const wf = workflow(
      [trigger({ v: 1 }), ifNode('check', [cond('{{trigger.v}}', 'equals', '2')]), node('approve', 'requireApproval', { approver: 'x', mode: 'autoApprove' }), node('process', 'setVariable')],
      [edge('trigger_node', 'check'), edge('check', 'approve', 'true'), edge('check', 'process', 'false'), edge('approve', 'process', 'approved')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(executedKeys(run)).toEqual(['trigger_node', 'check', 'process']);
    expect(run.nodeStatus.approve).toBe('skipped');
  });
});

describe('node input/output handling', () => {
  it('Filter keeps matching items using {{item}}', async () => {
    const wf = workflow(
      [trigger({ items: [{ s: 1 }, { s: 9 }, { s: 3 }] }), node('f', 'filter', { items: '{{trigger.items}}', conditions: { combinator: 'and', conditions: [cond('{{item.s}}', 'lessThan', '5')] } })],
      [edge('trigger_node', 'f')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.steps[1].output).toEqual({ items: [{ s: 1 }, { s: 3 }], count: 2, removed: 1 });
  });

  it('JSON fields resolve embedded expressions with their types', async () => {
    const wf = workflow(
      [trigger({ total: 10, tags: ['a'] }), node('r', 'returnResponse', { body: '{"total": "{{trigger.total}}", "tags": {{trigger.tags}}, "text": "T={{trigger.total}}"}' })],
      [edge('trigger_node', 'r')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.response).toEqual({ statusCode: 200, body: { total: 10, tags: ['a'], text: 'T=10' } });
  });

  it('JSON Parser parses text and extracts a path', async () => {
    const wf = workflow([trigger({ raw: '{"data":{"items":[1,2]}}' }), node('p', 'jsonParser', { source: '{{trigger.raw}}', path: 'data.items' })], [edge('trigger_node', 'p')]);
    const run = await executeWorkflow(wf, fast);
    expect(run.steps[1].output).toEqual({ data: [1, 2] });
  });

  it('Transform Data builds nested objects', async () => {
    const wf = workflow(
      [trigger({ c: { e: 'x@example.se' } }), node('t', 'transformData', { mappings: [{ id: '1', key: 'customer.email', value: '{{trigger.c.e}}' }, { id: '2', key: 'n', value: '7' }] })],
      [edge('trigger_node', 't')],
    );
    expect((await executeWorkflow(wf, fast)).steps[1].output).toEqual({ customer: { email: 'x@example.se' }, n: 7 });
  });

  it('simulated actions never call the network', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const wf = workflow(
      [trigger({}), node('h', 'httpRequest', { url: 'https://api.example.com/x', mockResponse: '{"ok":true}' }), node('m', 'sendEmail', { to: 'a@example.se', subject: 's', body: 'b' })],
      [edge('trigger_node', 'h'), edge('h', 'm')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('success');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(run.steps[1].output).toMatchObject({ status: 200, body: { ok: true }, simulated: true });
    expect(run.steps[2].output).toMatchObject({ status: 'delivered', simulated: true });
    vi.unstubAllGlobals();
  });

  it('a disabled node passes its input through', async () => {
    const wf = workflow([trigger({ a: 1 }), { ...node('m', 'mathOperation', { a: 'not a number' }), disabled: true }, node('t', 'setVariable')], [edge('trigger_node', 'm'), edge('m', 't')]);
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('success');
    expect(run.nodeStatus.m).toBe('skipped');
    expect(run.steps[2].input).toEqual({ a: 1 });
  });
});

describe('error handling', () => {
  it('fails the run with the node error and stops downstream nodes', async () => {
    const wf = workflow(
      [trigger({ a: 'abc' }), node('m', 'mathOperation', { operation: 'add', a: '{{trigger.a}}', b: '1' }), node('after', 'setVariable')],
      [edge('trigger_node', 'm'), edge('m', 'after')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('failed');
    expect(run.error).toMatch(/"m" failed: A is not a number/);
    expect(run.nodeStatus.m).toBe('failed');
    expect(run.nodeStatus.after).toBeUndefined();
    expect(run.steps.find((s) => s.nodeKey === 'm')!.error).toMatch(/not a number/);
  });

  it('fails on invalid email addresses in simulated actions', async () => {
    const wf = workflow([trigger({ email: 'nope' }), node('m', 'sendEmail', { to: '{{trigger.email}}', subject: 's', body: 'b' })], [edge('trigger_node', 'm')]);
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('failed');
    expect(run.error).toMatch(/Invalid email address/);
  });

  it('refuses to run an invalid workflow', async () => {
    const run = await executeWorkflow(workflow([node('m', 'setVariable')], []), fast);
    expect(run.status).toBe('failed');
    expect(run.error).toMatch(/Add a trigger/);
    expect(run.steps).toHaveLength(0);
  });

  it('reports simulated HTTP errors', async () => {
    const wf = workflow([trigger({}), node('h', 'httpRequest', { url: 'https://api.example.com', mockStatus: 503 })], [edge('trigger_node', 'h')]);
    const run = await executeWorkflow(wf, fast);
    expect(run.error).toMatch(/status 503/);
  });
});

describe('approval handling', () => {
  const approvalWorkflow = () =>
    workflow(
      [trigger({ amount: 9000 }), node('approve', 'requireApproval', { approver: 'boss@example.se', title: 'Pay {{trigger.amount}}', mode: 'manual' }), node('yes', 'setVariable'), node('no', 'setVariable')],
      [edge('trigger_node', 'approve'), edge('approve', 'yes', 'approved'), edge('approve', 'no', 'rejected')],
    );

  it('waits for a decision and follows the approved branch', async () => {
    const onApprovalRequested = vi.fn();
    const exec = new WorkflowExecution(approvalWorkflow(), { ...fast, onApprovalRequested });
    const promise = exec.start();
    await vi.waitFor(() => expect(onApprovalRequested).toHaveBeenCalled());
    expect(exec.run.status).toBe('awaitingApproval');
    expect(exec.run.nodeStatus.approve).toBe('awaitingApproval');
    expect(onApprovalRequested.mock.calls[0][0]).toMatchObject({ title: 'Pay 9000', approver: 'boss@example.se' });
    expect(exec.resolveApproval('approve', 'approved')).toBe(true);
    const run = await promise;
    expect(run.status).toBe('success');
    expect(executedKeys(run)).toEqual(['trigger_node', 'approve', 'yes']);
    expect(run.steps[1].output).toMatchObject({ approval: { decision: 'approved', approved: true } });
  });

  it('follows the rejected branch', async () => {
    const exec = new WorkflowExecution(approvalWorkflow(), fast);
    const promise = exec.start();
    await vi.waitFor(() => expect(exec.getPendingApprovals()).toHaveLength(1));
    exec.resolveApproval('approve', 'rejected');
    const run = await promise;
    expect(executedKeys(run)).toEqual(['trigger_node', 'approve', 'no']);
    expect(run.nodeStatus.yes).toBe('skipped');
  });

  it('can be stopped while waiting for approval', async () => {
    const exec = new WorkflowExecution(approvalWorkflow(), fast);
    const promise = exec.start();
    await vi.waitFor(() => expect(exec.getPendingApprovals()).toHaveLength(1));
    exec.stop();
    const run = await promise;
    expect(run.status).toBe('stopped');
    expect(run.nodeStatus.approve).toBe('skipped');
  });

  it('supports automatic decisions for test runs', async () => {
    const wf = approvalWorkflow();
    wf.nodes[1].config.mode = 'autoReject';
    const run = await executeWorkflow(wf, fast);
    expect(executedKeys(run)).toEqual(['trigger_node', 'approve', 'no']);
  });
});

describe('pause, resume and stop', () => {
  it('pauses between steps and resumes', async () => {
    const wf = workflow([trigger({}), node('a', 'setVariable'), node('b', 'setVariable')], [edge('trigger_node', 'a'), edge('a', 'b')]);
    const exec = new WorkflowExecution(wf, { stepDelayMs: 20, delayScale: 0 });
    const promise = exec.start();
    exec.pause();
    await new Promise((r) => setTimeout(r, 80));
    expect(exec.run.status).toBe('paused');
    expect(exec.run.steps.length).toBeLessThanOrEqual(1);
    exec.resume();
    const run = await promise;
    expect(run.status).toBe('success');
    expect(run.steps).toHaveLength(3);
  });

  it('stops a running workflow', async () => {
    const wf = workflow([trigger({}), node('d', 'delay', { amount: 10, unit: 'seconds' }), node('b', 'setVariable')], [edge('trigger_node', 'd'), edge('d', 'b')]);
    const exec = new WorkflowExecution(wf, { delayScale: 1, maxWaitMs: 5000 });
    const promise = exec.start();
    await vi.waitFor(() => expect(exec.run.nodeStatus.d).toBe('running'));
    exec.stop();
    const run = await promise;
    expect(run.status).toBe('stopped');
    expect(run.nodeStatus.b).toBeUndefined();
  });
});

describe('infinite loop prevention', () => {
  it('stops a circular graph at the step limit when validation is bypassed', async () => {
    const wf = workflow([trigger({}), node('a', 'setVariable'), node('b', 'setVariable')], [edge('trigger_node', 'a'), edge('a', 'b'), edge('b', 'a')]);
    const run = await executeWorkflow(wf, { ...fast, skipValidation: true, maxSteps: 50 });
    expect(run.status).toBe('failed');
    expect(run.error).toMatch(/Execution limit reached/);
    expect(run.steps.length).toBe(50);
  });

  it('validation blocks circular connections before running', async () => {
    const wf = workflow([trigger({}), node('a', 'setVariable'), node('b', 'setVariable')], [edge('trigger_node', 'a'), edge('a', 'b'), edge('b', 'a')]);
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('failed');
    expect(run.error).toMatch(/Circular connection/);
    expect(run.steps).toHaveLength(0);
  });

  it('runs a loop body once per item and continues from Done', async () => {
    const wf = workflow(
      [
        trigger({ items: [{ n: 1 }, { n: 2 }, { n: 3 }] }),
        node('each', 'loop', { items: '{{trigger.items}}' }),
        node('sq', 'mathOperation', { operation: 'power', a: '{{loop.item.n}}', b: '2', resultField: 'sq' }),
        node('total', 'mathOperation', { operation: 'add', a: '{{input.count}}', b: '0', resultField: 'iterations' }),
      ],
      [edge('trigger_node', 'each'), edge('each', 'sq', 'item'), edge('each', 'total', 'done')],
    );
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('success');
    expect(executedKeys(run)).toEqual(['trigger_node', 'each', 'sq', 'sq', 'sq', 'total']);
    expect(run.steps.filter((s) => s.nodeKey === 'sq').map((s) => s.iteration)).toEqual([0, 1, 2]);
    expect(run.steps.find((s) => s.nodeKey === 'each')!.output).toMatchObject({ count: 3, results: [{ sq: 1 }, { sq: 4 }, { sq: 9 }] });
    expect(run.steps.at(-1)!.output).toMatchObject({ iterations: 3 });
  });

  it('fails a loop that exceeds its iteration limit', async () => {
    const items = Array.from({ length: 500 }, (_, i) => i);
    const wf = workflow([trigger({ items }), node('each', 'loop', { items: '{{trigger.items}}', maxIterations: 100 }), node('x', 'setVariable')], [edge('trigger_node', 'each'), edge('each', 'x', 'item')]);
    const run = await executeWorkflow(wf, fast);
    expect(run.status).toBe('failed');
    expect(run.error).toMatch(/Loop limit exceeded/);
    expect(run.steps.filter((s) => s.nodeKey === 'x')).toHaveLength(0);
  });

  it('caps loops by the global step limit as well', async () => {
    const items = Array.from({ length: 80 }, (_, i) => i);
    const wf = workflow([trigger({ items }), node('each', 'loop', { items: '{{trigger.items}}', maxIterations: 1000 }), node('x', 'setVariable')], [edge('trigger_node', 'each'), edge('each', 'x', 'item')]);
    const run = await executeWorkflow(wf, { ...fast, maxSteps: 40 });
    expect(run.status).toBe('failed');
    expect(run.error).toMatch(/Execution limit reached/);
    expect(run.nodeStatus.each).toBe('failed');
  });
});
