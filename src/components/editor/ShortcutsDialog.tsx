import { SHORTCUTS } from '../../hooks/useEditorShortcuts';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Kbd, MOD } from '../ui/Kbd';

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" width={460} footer={<Button onClick={onClose} data-autofocus>Close</Button>}>
      <ul className="divide-y divide-line">
        {SHORTCUTS.map((s) => (
          <li key={s.label} className="flex items-center justify-between py-1.5 text-[13px]">
            <span className="text-muted">{s.label}</span>
            <span className="flex gap-1">
              {s.keys.map((k) => (
                <Kbd key={k}>{k === 'Mod' ? MOD : k}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
