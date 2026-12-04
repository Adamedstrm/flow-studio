import { CircleAlert, TriangleAlert } from 'lucide-react';
import { useEditor } from '../../store/editorStore';
import type { ValidationIssue } from '../../types/workflow';

export function ProblemsList({ issues }: { issues: ValidationIssue[] }) {
  const select = useEditor((s) => s.select);
  if (issues.length === 0) return <p className="px-4 py-6 text-[12.5px] text-ok">No problems found. The workflow is ready to run.</p>;
  const sorted = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
  return (
    <ul className="divide-y divide-line/60 overflow-y-auto" data-testid="problems-list">
      {sorted.map((i) => (
        <li key={i.id}>
          <button type="button" disabled={!i.nodeId && !i.edgeId} onClick={() => (i.nodeId ? select([i.nodeId]) : i.edgeId ? select([], [i.edgeId]) : undefined)} className="flex w-full items-start gap-2.5 px-4 py-2 text-left text-[12.5px] enabled:hover:bg-raised/60">
            {i.severity === 'error' ? <CircleAlert size={14} className="mt-0.5 shrink-0 text-bad" /> : <TriangleAlert size={14} className="mt-0.5 shrink-0 text-wait" />}
            <span className="text-fg">{i.message}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
