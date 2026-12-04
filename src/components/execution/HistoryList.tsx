import { Trash2 } from 'lucide-react';
import { formatMs, useRuns } from '../../store/runStore';
import { Button } from '../ui/Button';
import { StatusIcon, STATUS_META } from '../ui/StatusBadge';

export function HistoryList({ workflowId, onOpen }: { workflowId: string; onOpen: () => void }) {
  const { history, viewRunId, liveRun, viewRun, clearHistory } = useRuns();
  const shownId = viewRunId ?? liveRun?.id ?? history[0]?.id;
  if (history.length === 0) return <p className="px-4 py-6 text-[12.5px] text-muted">No runs yet. Press Run to execute this workflow; each run is kept here.</p>;
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <table className="w-full text-left text-[12.5px]" data-testid="history-table">
          <thead className="sticky top-0 bg-panel text-[11.5px] text-faint">
            <tr>
              <th className="px-4 py-1.5 font-medium">Status</th>
              <th className="px-2 py-1.5 font-medium">Started</th>
              <th className="px-2 py-1.5 font-medium">Duration</th>
              <th className="px-2 py-1.5 font-medium">Steps</th>
              <th className="px-2 py-1.5 font-medium">Execution ID</th>
              <th className="px-2 py-1.5 font-medium">Result</th>
            </tr>
          </thead>
          <tbody>
            {history.map((r) => (
              <tr
                key={r.id}
                onClick={() => {
                  viewRun(r.id);
                  onOpen();
                }}
                className={`cursor-pointer border-t border-line/60 hover:bg-raised/60 ${shownId === r.id ? 'bg-raised/60' : ''}`}
              >
                <td className="px-4 py-1.5">
                  <span className="flex items-center gap-2" style={{ color: STATUS_META[r.status].color }}>
                    <StatusIcon status={r.status} size={13} />
                    {STATUS_META[r.status].label}
                  </span>
                </td>
                <td className="px-2 py-1.5 text-muted tabular-nums">{new Date(r.startedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'medium' })}</td>
                <td className="px-2 py-1.5 text-muted tabular-nums">{r.durationMs !== undefined ? formatMs(r.durationMs) : '—'}</td>
                <td className="px-2 py-1.5 text-muted tabular-nums">{r.steps.length}</td>
                <td className="px-2 py-1.5 font-mono text-[11.5px] text-faint">{r.id}</td>
                <td className="max-w-[320px] truncate px-2 py-1.5 text-muted">{r.error ?? r.steps.at(-1)?.decision ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-end border-t border-line px-3 py-1.5">
        <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => clearHistory(workflowId)}>
          Clear history
        </Button>
      </div>
    </div>
  );
}
