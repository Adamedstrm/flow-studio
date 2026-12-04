import { CircleAlert, TriangleAlert } from 'lucide-react';
import { getNodeDefinition } from '../../nodes/registry';
import { useEditor } from '../../store/editorStore';
import type { ValidationIssue } from '../../types/workflow';
import { Kbd, MOD } from '../ui/Kbd';

export function WorkflowSettings({ issues }: { issues: ValidationIssue[] }) {
  const workflow = useEditor((s) => s.workflow)!;
  const { rename, setDescription, select } = useEditor.getState();
  const triggers = workflow.nodes.filter((n) => getNodeDefinition(n.type)?.category === 'trigger');
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 py-4" data-testid="workflow-settings">
      <h2 className="text-[13px] font-semibold text-fg">Workflow</h2>
      <div className="mt-3 space-y-3">
        <div>
          <label htmlFor="wf-name" className="mb-1.5 block text-[12.5px] font-medium text-fg">Name</label>
          <input id="wf-name" value={workflow.name} onChange={(e) => rename(e.target.value)} className="field-input" />
        </div>
        <div>
          <label htmlFor="wf-desc" className="mb-1.5 block text-[12.5px] font-medium text-fg">Description</label>
          <textarea id="wf-desc" value={workflow.description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="What this workflow does and who relies on it" className="field-input resize-y" />
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          ['Steps', workflow.nodes.length],
          ['Connections', workflow.edges.length],
          ['Triggers', triggers.length],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-line bg-app py-2">
            <dd className="text-[16px] font-semibold text-fg tabular-nums">{value}</dd>
            <dt className="text-[11px] text-faint">{label}</dt>
          </div>
        ))}
      </dl>

      <h3 className="mt-6 text-[12.5px] font-semibold text-fg">Checks</h3>
      {issues.length === 0 ? (
        <p className="mt-2 rounded-lg border border-ok/25 bg-ok/8 px-3 py-2 text-[12.5px] text-ok">Ready to run. No problems found.</p>
      ) : (
        <ul className="mt-2 space-y-1.5">
          {[...errors, ...warnings].map((i) => (
            <li key={i.id}>
              <button
                type="button"
                disabled={!i.nodeId}
                onClick={() => i.nodeId && select([i.nodeId])}
                className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-[12px] ${i.severity === 'error' ? 'border-bad/25 bg-bad/8 text-bad' : 'border-wait/25 bg-wait/8 text-wait'} enabled:hover:brightness-125`}
              >
                {i.severity === 'error' ? <CircleAlert size={13} className="mt-0.5 shrink-0" /> : <TriangleAlert size={13} className="mt-0.5 shrink-0" />}
                <span>{i.message}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-6 text-[12.5px] font-semibold text-fg">Using data from earlier steps</h3>
      <div className="mt-2 space-y-1.5 text-[12px] text-muted">
        <p>Type an expression or use the <span className="font-mono text-fg">{'{ }'}</span> button next to a field.</p>
        <ul className="space-y-1 font-mono text-[11.5px] text-[#c4cdfc]">
          <li>{'{{trigger.order.total}}'}</li>
          <li>{'{{trigger.customer.email}}'}</li>
          <li>{'{{nodes.classify_intent.output.intent}}'}</li>
          <li>{'{{input.amount | round:2}}'}</li>
        </ul>
        <p className="pt-1">Filters: upper, lower, trim, round, default, length, json, number, first, last.</p>
      </div>

      <p className="mt-auto pt-6 text-[11.5px] text-faint">
        Select a step to configure it. Press <Kbd>?</Kbd> for shortcuts, <Kbd>{MOD}</Kbd> <Kbd>↵</Kbd> to run.
      </p>
    </div>
  );
}
