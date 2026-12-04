import { X } from 'lucide-react';
import { useToasts, type ToastTone } from '../../store/toastStore';

const TONE: Record<ToastTone, string> = {
  ok: 'var(--color-ok)',
  bad: 'var(--color-bad)',
  wait: 'var(--color-wait)',
  info: 'var(--color-brand)',
};

export function Toasts() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[340px] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast-in pointer-events-auto flex items-start gap-3 rounded-xl border border-line-strong bg-panel px-3.5 py-3 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.7)]">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: TONE[t.tone] }} />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-fg">{t.title}</p>
            {t.message && <p className="mt-0.5 line-clamp-3 text-[12.5px] text-muted">{t.message}</p>}
          </div>
          <button type="button" onClick={() => dismiss(t.id)} className="rounded p-0.5 text-faint hover:text-fg" aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
