import { Check, CircleDashed, Hand, LoaderCircle, Pause, Square, X } from 'lucide-react';
import type { NodeRunStatus, WorkflowRunStatus } from '../../types/workflow';

type AnyStatus = NodeRunStatus | WorkflowRunStatus;

export const STATUS_META: Record<AnyStatus, { label: string; color: string; Icon: typeof Check; spin?: boolean }> = {
  idle: { label: 'Idle', color: 'var(--color-faint)', Icon: CircleDashed },
  running: { label: 'Running', color: 'var(--color-run)', Icon: LoaderCircle, spin: true },
  success: { label: 'Success', color: 'var(--color-ok)', Icon: Check },
  failed: { label: 'Failed', color: 'var(--color-bad)', Icon: X },
  skipped: { label: 'Skipped', color: 'var(--color-faint)', Icon: CircleDashed },
  awaitingApproval: { label: 'Awaiting approval', color: 'var(--color-wait)', Icon: Hand },
  paused: { label: 'Paused', color: 'var(--color-wait)', Icon: Pause },
  stopped: { label: 'Stopped', color: 'var(--color-muted)', Icon: Square },
};

export function StatusIcon({ status, size = 14 }: { status: AnyStatus; size?: number }) {
  const meta = STATUS_META[status];
  const { Icon } = meta;
  return <Icon size={size} strokeWidth={2.4} style={{ color: meta.color }} className={meta.spin ? 'spin' : undefined} aria-label={meta.label} />;
}

export function StatusPill({ status }: { status: AnyStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className="inline-flex h-6 items-center gap-1.5 rounded-full border px-2 text-[12px] font-medium"
      style={{ color: meta.color, borderColor: `color-mix(in oklab, ${meta.color} 35%, transparent)`, background: `color-mix(in oklab, ${meta.color} 10%, transparent)` }}
    >
      <StatusIcon status={status} size={12} />
      {meta.label}
    </span>
  );
}
