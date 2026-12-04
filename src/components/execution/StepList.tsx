import { ChevronRight } from 'lucide-react';
import { getNodeDefinition } from '../../nodes/registry';
import { useEditor } from '../../store/editorStore';
import { formatMs, useRuns } from '../../store/runStore';
import type { ExecutionRun, NodeExecutionRecord } from '../../types/workflow';
import { JsonView } from '../ui/JsonView';
import { NodeIcon } from '../ui/NodeIcon';
import { StatusIcon, StatusPill } from '../ui/StatusBadge';

function clock(iso?: string) {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

export function StepList({ run }: { run: ExecutionRun }) {
  const selectedStepId = useRuns((s) => s.selectedStepId);
  const selectStep = useRuns((s) => s.selectStep);
  const select = useEditor((s) => s.select);
  const maxDuration = Math.max(1, ...run.steps.map((s) => s.durationMs ?? 0));

  if (run.steps.length === 0) {
    return <p className="px-4 py-6 text-[12.5px] text-muted">{run.status === 'failed' ? 'The run stopped before any step ran.' : 'Waiting for the first step…'}</p>;
  }

  return (
    <ol className="divide-y divide-line/70" data-testid="step-list">
      {run.steps.map((step, i) => {
        const open = selectedStepId === step.id;
        return (
          <li key={step.id}>
            <button
              type="button"
              onClick={() => {
                selectStep(open ? null : step.id);
                select([step.nodeId]);
              }}
              aria-expanded={open}
              className={`grid w-full grid-cols-[18px_16px_minmax(140px,1.1fr)_minmax(0,2fr)_110px_64px] items-center gap-2.5 px-4 py-1.5 text-left text-[12.5px] hover:bg-raised/60 ${open ? 'bg-raised/60' : ''}`}
            >
              <ChevronRight size={13} className={`text-faint transition-transform ${open ? 'rotate-90' : ''}`} />
              <StatusIcon status={step.status} size={13} />
              <span className="flex min-w-0 items-center gap-2">
                <span className="w-5 shrink-0 text-right text-[11px] text-faint tabular-nums">{i + 1}</span>
                <NodeIcon type={step.nodeType} size={20} />
                <span className="truncate font-medium text-fg">{step.nodeLabel}</span>
                {step.iteration !== undefined && <span className="shrink-0 rounded bg-canvas px-1 text-[10.5px] text-muted">item {step.iteration + 1}</span>}
              </span>
              <span className={`truncate ${step.error ? 'text-bad' : 'text-muted'}`}>{step.error ?? step.decision ?? getNodeDefinition(step.nodeType)?.label}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-canvas" aria-hidden="true">
                <span className="block h-full rounded-full bg-brand/60" style={{ width: `${Math.max(3, ((step.durationMs ?? 0) / maxDuration) * 100)}%` }} />
              </span>
              <span className="text-right text-[11.5px] text-muted tabular-nums">{step.durationMs !== undefined ? formatMs(step.durationMs) : '…'}</span>
            </button>
            {open && <StepDetail step={step} />}
          </li>
        );
      })}
    </ol>
  );
}

function StepDetail({ step }: { step: NodeExecutionRecord }) {
  return (
    <div className="border-t border-line/70 bg-app/60 px-4 pt-3 pb-4" data-testid="step-detail">
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11.5px] text-muted">
        <StatusPill status={step.status} />
        <span>Started {clock(step.startedAt)}</span>
        <span>Ended {clock(step.finishedAt)}</span>
        <span>Key <code className="font-mono text-fg">{step.nodeKey}</code></span>
        {step.branches && step.branches.length > 0 && <span>Output → {step.branches.join(', ')}</span>}
        {step.simulated && <span className="rounded bg-raised px-1.5 text-[10.5px]">Simulated</span>}
      </div>
      {step.decision && <p className="mb-3 rounded-lg border border-cat-logic/25 bg-cat-logic/8 px-3 py-2 text-[12px] text-fg">{step.decision}</p>}
      {step.error && <p className="mb-3 rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-[12px] text-bad">{step.error}</p>}
      {step.logs && step.logs.length > 0 && (
        <ul className="mb-3 space-y-0.5 font-mono text-[11px] text-faint">
          {step.logs.map((l, i) => (
            <li key={i}>› {l}</li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 lg:grid-cols-3">
        <div>
          <p className="mb-1 text-[11.5px] text-faint">Input</p>
          <JsonView value={step.input} maxHeight={200} />
        </div>
        <div>
          <p className="mb-1 text-[11.5px] text-faint">Output</p>
          <JsonView value={step.output} maxHeight={200} />
        </div>
        <div>
          <p className="mb-1 text-[11.5px] text-faint">Settings used</p>
          <JsonView value={step.resolvedConfig} maxHeight={200} />
        </div>
      </div>
    </div>
  );
}

export { clock };
