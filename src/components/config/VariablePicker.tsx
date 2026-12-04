import { Braces, ChevronRight, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES } from '../../nodes/registry';
import type { VariableGroup } from '../../lib/variables';

interface VariablePickerProps {
  groups: VariableGroup[];
  onPick: (expression: string) => void;
}

/** Button + popover listing the outputs of earlier steps. */
export function VariablePicker({ groups, onPick }: VariablePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    window.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({ ...g, options: g.options.filter((o) => o.path.toLowerCase().includes(q) || g.label.toLowerCase().includes(q)) }))
      .filter((g) => g.options.length > 0);
  }, [groups, query]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setExpanded(new Set(groups.slice(0, 3).map((g) => g.id)));
        }}
        className={`flex h-[30px] items-center gap-1 rounded-md border px-1.5 text-[11.5px] transition-colors ${open ? 'border-brand text-brand' : 'border-line text-muted hover:border-line-strong hover:text-fg'}`}
        aria-label="Insert variable"
        title="Insert a value from an earlier step"
        aria-expanded={open}
      >
        <Braces size={13} />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-30 mt-1 w-[330px] rounded-xl border border-line-strong bg-panel shadow-[0_18px_50px_-12px_rgba(0,0,0,0.75)]" role="dialog" aria-label="Insert variable">
          <div className="border-b border-line p-2">
            <label className="relative block">
              <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
              <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search values" className="field-input !py-1.5 !pl-8" />
            </label>
          </div>
          <div className="max-h-[320px] overflow-y-auto p-1">
            {filtered.length === 0 && <p className="px-3 py-5 text-center text-[12.5px] text-muted">{groups.length ? 'Nothing matches.' : 'Connect this step to earlier steps to use their data.'}</p>}
            {filtered.map((g) => {
              const isOpen = expanded.has(g.id) || !!query;
              const color = CATEGORIES.find((c) => c.id === g.color)?.color;
              return (
                <div key={g.id} className="mb-0.5">
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-raised"
                    onClick={() => setExpanded((s) => {
                      const n = new Set(s);
                      if (n.has(g.id)) n.delete(g.id);
                      else n.add(g.id);
                      return n;
                    })}
                  >
                    <ChevronRight size={13} className={`text-faint transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                    {color && <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />}
                    <span className="flex-1 truncate text-[12.5px] font-medium text-fg">{g.label}</span>
                    {g.hint && <span className="truncate text-[11px] text-faint">{g.hint}</span>}
                  </button>
                  {isOpen && (
                    <ul className="pb-1">
                      {g.options.map((o) => (
                        <li key={o.expression}>
                          <button
                            type="button"
                            onClick={() => {
                              onPick(o.expression);
                              setOpen(false);
                            }}
                            className="flex w-full items-center gap-2 rounded-md py-1 pr-2 pl-7 text-left hover:bg-raised"
                          >
                            <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-[#c4cdfc]">{o.path}</code>
                            <span className="max-w-[110px] truncate text-[11px] text-faint">{o.preview}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
