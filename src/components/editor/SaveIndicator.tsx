import { Check, CircleAlert, LoaderCircle } from 'lucide-react';
import { useEditor } from '../../store/editorStore';

export function SaveIndicator() {
  const status = useEditor((s) => s.saveStatus);
  const at = useEditor((s) => s.lastSavedAt);
  const time = at ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  const content = {
    saved: [<Check key="i" size={13} />, `Saved${time ? ` ${time}` : ''}`],
    saving: [<LoaderCircle key="i" size={13} className="spin" />, 'Saving…'],
    unsaved: [<span key="i" className="h-1.5 w-1.5 rounded-full bg-wait" />, 'Unsaved changes'],
    error: [<CircleAlert key="i" size={13} />, 'Couldn’t save: storage is full'],
  }[status];
  return (
    <span className={`flex items-center gap-1.5 text-[12px] ${status === 'error' ? 'text-bad' : 'text-faint'}`} aria-live="polite" data-testid="save-status">
      {content}
    </span>
  );
}
