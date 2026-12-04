import { ChevronDown, ChevronUp, History, ListTree, TriangleAlert } from 'lucide-react';
import { useCallback, type PointerEvent as RPointerEvent } from 'react';
import { useDisplayedRun, useRuns } from '../../store/runStore';
import type { ValidationIssue } from '../../types/workflow';
import { StatusPill } from '../ui/StatusBadge';
import { HistoryList } from './HistoryList';
import { ProblemsList } from './ProblemsList';
import { RunView } from './RunView';

type Tab = 'run' | 'history' | 'problems';

export function LogPanel({ workflowId, issues }: { workflowId: string; issues: ValidationIssue[] }) {
  const run = useDisplayedRun();
  const { liveRun, viewRunId, history, viewRun, prefs, setPrefs, logTab: tab, setLogTab: setTab } = useRuns();
  const open = prefs.logPanelOpen;
  const height = prefs.logPanelHeight;
  const errors = issues.filter((i) => i.severity === 'error').length;
  const isLive = !!liveRun && run?.id === liveRun.id;
  const viewingOld = !!viewRunId && viewRunId !== liveRun?.id && viewRunId !== history[0]?.id;

  const startResize = useCallback(
    (e: RPointerEvent) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = height;
      const move = (ev: PointerEvent) => setPrefs({ logPanelHeight: Math.min(window.innerHeight - 220, Math.max(160, startH + (startY - ev.clientY))), logPanelOpen: true });
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    },
    [height, setPrefs],
  );

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'run', label: 'Execution', icon: <ListTree size={13} /> },
    { id: 'history', label: 'History', icon: <History size={13} />, count: history.length },
    { id: 'problems', label: 'Problems', icon: <TriangleAlert size={13} />, count: issues.length },
  ];

  return (
    <section className="relative flex shrink-0 flex-col border-t border-line bg-panel" style={{ height: open ? height : 38 }} aria-label="Execution log" data-testid="log-panel">
      {open && <div onPointerDown={startResize} className="absolute -top-1 right-0 left-0 z-10 h-2 cursor-row-resize" role="separator" aria-orientation="horizontal" aria-label="Resize execution log" />}
      <div className="flex h-[38px] shrink-0 items-center gap-1 border-b border-line px-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              if (!open) setPrefs({ logPanelOpen: true });
            }}
            className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] ${tab === t.id && open ? 'bg-raised font-medium text-fg' : 'text-muted hover:text-fg'}`}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined && t.count > 0 && <span className={`rounded-full px-1.5 text-[10.5px] ${t.id === 'problems' && errors ? 'bg-bad/15 text-bad' : 'bg-canvas text-muted'}`}>{t.count}</span>}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-3">
          {viewingOld && (
            <button type="button" onClick={() => viewRun(null)} className="text-[12px] text-brand hover:underline">
              Showing an earlier run · back to latest
            </button>
          )}
          {run && <StatusPill status={run.status} />}
          <label className="flex items-center gap-1.5 text-[12px] text-faint">
            Speed
            <select value={prefs.runSpeed} onChange={(e) => setPrefs({ runSpeed: e.target.value as typeof prefs.runSpeed })} className="field-input !h-7 !w-auto !py-0 !pr-7 !text-[12px]" aria-label="Run speed">
              <option value="slow">Slow</option>
              <option value="normal">Normal</option>
              <option value="fast">Fast</option>
            </select>
          </label>
          <button type="button" onClick={() => setPrefs({ logPanelOpen: !open })} className="rounded-md p-1 text-muted hover:bg-raised hover:text-fg" aria-label={open ? 'Collapse execution log (L)' : 'Expand execution log (L)'} title={open ? 'Collapse (L)' : 'Expand (L)'}>
            {open ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
        </div>
      </div>
      {open && (
        <div className="min-h-0 flex-1">
          {tab === 'run' && (run ? <RunView run={run} isLive={isLive} /> : <p className="px-4 py-6 text-[12.5px] text-muted">Press Run to execute the workflow. Each step's input, output, timing and branch decisions appear here.</p>)}
          {tab === 'history' && <HistoryList workflowId={workflowId} onOpen={() => setTab('run')} />}
          {tab === 'problems' && <ProblemsList issues={issues} />}
        </div>
      )}
    </section>
  );
}
