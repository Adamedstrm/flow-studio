import { describe, expect, it } from 'vitest';
import { EXPORT_FORMAT, exportFileName, exportWorkflow, importWorkflow } from '../io/importExport';
import { WorkflowStorage, memoryStorage, MAX_RUNS_PER_WORKFLOW } from '../persistence/storage';
import { TEMPLATES } from '../templates';
import type { ExecutionRun } from '../types/workflow';

describe('import and export', () => {
  const original = TEMPLATES[0].build();

  it('round-trips a workflow', () => {
    const text = exportWorkflow(original);
    expect(JSON.parse(text).format).toBe(EXPORT_FORMAT);
    const result = importWorkflow(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.workflow.id).not.toBe(original.id);
    expect(result.workflow.name).toBe(original.name);
    expect(result.workflow.nodes).toEqual(original.nodes);
    expect(result.workflow.edges).toEqual(original.edges);
  });

  it('keeps the id when asked', () => {
    const result = importWorkflow(exportWorkflow(original), { keepId: true });
    expect(result.ok && result.workflow.id).toBe(original.id);
  });

  it('accepts a bare workflow object', () => {
    const result = importWorkflow(JSON.stringify(original));
    expect(result.ok).toBe(true);
  });

  it('rejects malformed files with clear errors', () => {
    expect(importWorkflow('not json')).toMatchObject({ ok: false, errors: [expect.stringMatching(/not valid JSON/)] });
    expect(importWorkflow('{"format":"other"}')).toMatchObject({ ok: false, errors: [expect.stringMatching(/Unsupported file format/)] });
    expect(importWorkflow(JSON.stringify({ format: EXPORT_FORMAT, version: 99, workflow: {} }))).toMatchObject({ ok: false, errors: [expect.stringMatching(/newer version/)] });
    expect(importWorkflow('{"name":"x"}')).toMatchObject({ ok: false });
    expect(importWorkflow('[]')).toMatchObject({ ok: false });
  });

  it('rejects unknown node types, bad positions and dangling connections', () => {
    const bad = {
      name: 'Bad',
      nodes: [
        { id: 'a', type: 'manualTrigger', key: 'a', label: 'A', position: { x: 0, y: 0 }, config: {} },
        { id: 'b', type: 'rocketLauncher', key: 'b', label: 'B', position: { x: 0, y: 0 } },
        { id: 'c', type: 'setVariable', key: 'c', label: 'C', position: { x: 'left', y: 0 } },
      ],
      edges: [{ id: 'e', source: 'a', target: 'zzz', sourceHandle: 'out' }],
    };
    const result = importWorkflow(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(' ')).toMatch(/unknown type "rocketLauncher"/);
    expect(result.errors.join(' ')).toMatch(/invalid position/);
    expect(result.errors.join(' ')).toMatch(/not in the file/);
  });

  it('repairs duplicate keys and drops connections to missing handles with warnings', () => {
    const data = {
      name: 'Fixable',
      nodes: [
        { id: 'a', type: 'manualTrigger', key: 'start', label: 'A', position: { x: 0, y: 0 } },
        { id: 'b', type: 'setVariable', key: 'start', label: 'B', position: { x: 10, y: 0 } },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b', sourceHandle: 'out' },
        { id: 'e2', source: 'a', target: 'b', sourceHandle: 'missing' },
      ],
    };
    const result = importWorkflow(JSON.stringify(data));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.workflow.nodes.map((n) => n.key)).toEqual(['start', 'start_2']);
    expect(result.workflow.edges).toHaveLength(1);
    expect(result.warnings.length).toBe(2);
    // Defaults are filled in for missing configuration.
    expect(result.workflow.nodes[1].config.keepInput).toBe(true);
  });

  it('rejects non-JSON-safe configuration', () => {
    const data = { name: 'x', nodes: [{ id: 'a', type: 'manualTrigger', key: 'a', label: 'A', position: { x: 0, y: 0 }, config: 'oops' }], edges: [] };
    expect(importWorkflow(JSON.stringify(data)).ok).toBe(false);
  });

  it('builds a safe file name', () => {
    expect(exportFileName({ name: 'Order approval / v2' })).toBe('order-approval-v2.flow.json');
  });
});

describe('local persistence', () => {
  it('saves, lists and deletes workflows', () => {
    const store = new WorkflowStorage(memoryStorage());
    const wf = TEMPLATES[1].build();
    store.saveWorkflow(wf);
    expect(store.listWorkflows().map((w) => w.id)).toEqual([wf.id]);
    store.saveWorkflow({ ...wf, name: 'Renamed' });
    expect(store.getWorkflow(wf.id)?.name).toBe('Renamed');
    store.deleteWorkflow(wf.id);
    expect(store.listWorkflows()).toEqual([]);
  });

  it('ignores corrupt storage', () => {
    const mem = memoryStorage();
    mem.setItem('flowstudio.workflows.v1', '{broken');
    expect(new WorkflowStorage(mem).listWorkflows()).toEqual([]);
    mem.setItem('flowstudio.workflows.v1', JSON.stringify([{ id: 'x', nodes: 'nope' }]));
    expect(new WorkflowStorage(mem).listWorkflows()).toEqual([]);
  });

  it('keeps a bounded execution history per workflow', () => {
    const store = new WorkflowStorage(memoryStorage());
    for (let i = 0; i < MAX_RUNS_PER_WORKFLOW + 5; i += 1) {
      const run: ExecutionRun = { id: `r${i}`, workflowId: 'w1', workflowName: 'W', status: 'success', startedAt: new Date(2026, 0, 1, 0, i).toISOString(), steps: [], nodeStatus: {}, edgeStatus: {}, warnings: [] };
      store.saveRun(run);
    }
    const runs = store.listRuns('w1');
    expect(runs).toHaveLength(MAX_RUNS_PER_WORKFLOW);
    expect(runs[0].id).toBe(`r${MAX_RUNS_PER_WORKFLOW + 4}`);
    store.clearRuns('w1');
    expect(store.listRuns('w1')).toEqual([]);
  });
});
