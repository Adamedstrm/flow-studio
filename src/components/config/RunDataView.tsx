import { formatMs, useDisplayedRun } from '../../store/runStore';
import type { WorkflowNode } from '../../types/workflow';
import { JsonView } from '../ui/JsonView';
import { StatusPill } from '../ui/StatusBadge';

/** Input and output of a node in the run shown on the canvas. */
export function RunDataView({ node }: { node: WorkflowNode }) {
  const run = useDisplayedRun();
  const steps = run?.steps.filter((s) => s.nodeId === node.id) ?? [];
  if (!run) return <Empty text="Run the workflow to see the data this step receives and produces." />;
  if (steps.length === 0) {
    const status = run.nodeStatus[node.id];
    return <Empty text={status === 'skipped' ? 'This step was skipped in the selected run: its branch was not taken.' : 'This step did not run in the selected run.'} />;
  }
  return (
    <div className="space-y-5">
      {steps.map((s, i) => (
        <section key={s.id} className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-medium text-fg">{steps.length > 1 ? `Execution ${i + 1}${s.iteration !== undefined ? ` · item ${s.iteration + 1}` : ''}` : 'Last execution'}</span>
            <span className="flex items-center gap-2 text-[11.5px] text-faint">
              {s.durationMs !== undefined && formatMs(s.durationMs)}
              <StatusPill status={s.status} />
            </span>
          </div>
          {s.decision && <p className="rounded-lg border border-line bg-app px-2.5 py-2 text-[12px] text-muted">{s.decision}</p>}
          {s.error && <p className="rounded-lg border border-bad/30 bg-bad/10 px-2.5 py-2 text-[12px] text-bad">{s.error}</p>}
          <div>
            <p className="mb-1 text-[11.5px] text-faint">Input</p>
            <JsonView value={s.input} maxHeight={180} />
          </div>
          <div>
            <p className="mb-1 text-[11.5px] text-faint">Output</p>
            <JsonView value={s.output} maxHeight={220} />
          </div>
        </section>
      ))}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-[12.5px] text-muted">{text}</p>;
}
