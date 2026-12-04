import { Hand } from 'lucide-react';
import { useRuns } from '../../store/runStore';
import type { PendingApproval } from '../../types/workflow';
import { Button } from '../ui/Button';

export function ApprovalCard({ approval }: { approval: PendingApproval }) {
  const decide = useRuns((s) => s.decide);
  return (
    <div className="flex items-center gap-3 rounded-xl border border-wait/35 bg-wait/8 px-3.5 py-2.5" data-testid="approval-card">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-wait/15 text-wait">
        <Hand size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-fg">{approval.title}</p>
        <p className="truncate text-[12px] text-muted">
          Waiting for {approval.approver || 'an approver'}
          {approval.message ? ` · ${approval.message}` : ''}
        </p>
      </div>
      <span className="hidden text-[11px] text-faint 2xl:block">Simulated: you decide for the approver</span>
      <Button size="sm" variant="danger" onClick={() => decide(approval.nodeId, 'rejected')}>Reject</Button>
      <Button size="sm" variant="success" onClick={() => decide(approval.nodeId, 'approved')}>Approve</Button>
    </div>
  );
}
