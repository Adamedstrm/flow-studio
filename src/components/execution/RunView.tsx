import { formatMs, useRuns } from '../../store/runStore';
import type { ExecutionRun } from '../../types/workflow';
import { JsonView } from '../ui/JsonView';
import { StatusPill } from '../ui/StatusBadge';
import { ApprovalCard } from './ApprovalCard';
import { StepList, clock } from './StepList';

export function RunView({ run, isLive }: { run: ExecutionRun; isLive: boolean }) {
  const pending = useRuns((s) => s.pending);
  const started = new Date(run.startedAt);
  const facts: Array<[string, React.ReactNode]> = [
    ['Execution ID', <code key="id" className="font-mono text-[11.5px] text-fg">{run.id}</code>],
    ['Status', <StatusPill key="s" status={run.status} />],
    ['Started', `${started.toLocaleDateString()} ${clock(run.startedAt)}`],
    ['Ended', clock(run.finishedAt)],
    ['Duration', run.durationMs !== undefined ? formatMs(run.durationMs) : 'Running…'],
    ['Steps run', String(run.steps.length)],
  ];
  return (
    <div className="flex h-full min-h-0">
      <aside className="w-[250px] shrink-0 overflow-y-auto border-r border-line px-4 py-3">
        <dl className="space-y-2 text-[12px]">
          {facts.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3">
              <dt className="text-faint">{k}</dt>
              <dd className="truncate text-right text-fg">{v}</dd>
            </div>
          ))}
        </dl>
        {run.error && <p className="mt-3 rounded-lg border border-bad/30 bg-bad/10 px-2.5 py-2 text-[12px] text-bad">{run.error}</p>}
        {run.warnings.length > 0 && (
          <details className="mt-3 text-[11.5px] text-wait">
            <summary className="cursor-pointer">{run.warnings.length} warning{run.warnings.length === 1 ? '' : 's'} at start</summary>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-muted">
              {run.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </details>
        )}
        {run.response !== undefined && (
          <div className="mt-3">
            <p className="mb-1 text-[11.5px] text-faint">Response</p>
            <JsonView value={run.response} maxHeight={160} />
          </div>
        )}
      </aside>
      <div className="min-w-0 flex-1 overflow-y-auto">
        {isLive && pending.length > 0 && (
          <div className="space-y-2 border-b border-line p-3">
            {pending.map((p) => (
              <ApprovalCard key={p.nodeId} approval={p} />
            ))}
          </div>
        )}
        <StepList run={run} />
      </div>
    </div>
  );
}
