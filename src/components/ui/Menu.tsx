import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}

/** Small dropdown menu. `trigger` receives props to spread on the opening button. */
export function Menu({ trigger, items, align = 'right' }: { trigger: (props: { onClick: () => void; 'aria-expanded': boolean; 'aria-haspopup': 'menu' }) => ReactNode; items: MenuItem[]; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', key);
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      {trigger({ onClick: () => setOpen((o) => !o), 'aria-expanded': open, 'aria-haspopup': 'menu' })}
      {open && (
        <div
          role="menu"
          className={`absolute top-full z-40 mt-1 min-w-[180px] rounded-xl border border-line-strong bg-panel p-1 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.65)] ${align === 'right' ? 'right-0' : 'left-0'}`}
          onKeyDown={(e) => {
            const items_ = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
            const i = items_.indexOf(document.activeElement as HTMLElement);
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              items_[(i + 1) % items_.length]?.focus();
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              items_[(i - 1 + items_.length) % items_.length]?.focus();
            }
          }}
        >
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              type="button"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] outline-none disabled:opacity-40 ${item.danger ? 'text-bad hover:bg-bad/10 focus:bg-bad/10' : 'text-fg hover:bg-raised focus:bg-raised'}`}
            >
              <span className="text-muted">{item.icon}</span>
              <span className="flex-1">{item.label}</span>
              {item.hint && <span className="text-[11px] text-faint">{item.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
