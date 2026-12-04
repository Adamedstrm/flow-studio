import { useReactFlow } from '@xyflow/react';
import { ChevronDown, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORIES, listNodeDefinitions } from '../../nodes/registry';
import { useEditor } from '../../store/editorStore';
import { useRuns } from '../../store/runStore';
import type { NodeCategory } from '../../types/workflow';
import { DRAG_MIME } from '../canvas/FlowCanvas';
import { NodeIcon } from '../ui/NodeIcon';

export function NodeLibrary() {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<NodeCategory>>(new Set());
  const addNode = useEditor((s) => s.addNode);
  const rf = useReactFlow();
  const open = useRuns((s) => s.prefs.libraryOpen);
  const setPrefs = useRuns((s) => s.setPrefs);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const defs = listNodeDefinitions().filter((d) => !q || d.label.toLowerCase().includes(q) || d.description.toLowerCase().includes(q) || d.category.includes(q));
    return CATEGORIES.map((c) => ({ ...c, items: defs.filter((d) => d.category === c.id) })).filter((g) => g.items.length > 0);
  }, [query]);

  const addAtCenter = (type: Parameters<typeof addNode>[0]) => {
    const el = document.querySelector('[data-testid="canvas"]')?.getBoundingClientRect();
    const center = el ? rf.screenToFlowPosition({ x: el.left + el.width / 2, y: el.top + el.height / 2 }) : { x: 0, y: 0 };
    const jitter = (useEditor.getState().workflow?.nodes.length ?? 0) % 5;
    addNode(type, { x: center.x - 118 + jitter * 24, y: center.y - 30 + jitter * 24 });
  };

  if (!open) {
    return (
      <aside className="flex h-full w-[52px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-line bg-panel py-2" aria-label="Step library (collapsed)">
        <button type="button" onClick={() => setPrefs({ libraryOpen: true })} className="mb-1 rounded-lg p-2 text-muted hover:bg-raised hover:text-fg" aria-label="Show step library" title="Show step library">
          <PanelLeftOpen size={16} />
        </button>
        {listNodeDefinitions().map((def) => (
          <div
            key={def.type}
            role="button"
            tabIndex={0}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_MIME, def.type);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => addAtCenter(def.type)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && addAtCenter(def.type)}
            title={`${def.label}: ${def.description}`}
            aria-label={`Add ${def.label}`}
            className="cursor-grab rounded-lg p-0.5 hover:bg-raised"
          >
            <NodeIcon type={def.type} size={26} />
          </div>
        ))}
      </aside>
    );
  }

  return (
    <aside className="flex h-full w-[264px] shrink-0 flex-col border-r border-line bg-panel" aria-label="Step library">
      <div className="flex items-center gap-1.5 px-3 pt-3 pb-2">
        <label className="relative block flex-1">
          <span className="sr-only">Search steps</span>
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search steps" className="field-input !pl-8" data-testid="library-search" />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-faint hover:text-fg" aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </label>
        <button type="button" onClick={() => setPrefs({ libraryOpen: false })} className="rounded-lg p-2 text-muted hover:bg-raised hover:text-fg" aria-label="Hide step library" title="Hide step library">
          <PanelLeftClose size={16} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {groups.length === 0 && <p className="px-2 py-6 text-center text-[13px] text-muted">No steps match “{query}”.</p>}
        {groups.map((group) => {
          const isCollapsed = collapsed.has(group.id) && !query;
          return (
            <section key={group.id} className="mt-2">
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] font-semibold text-muted hover:text-fg"
                onClick={() => setCollapsed((s) => {
                  const next = new Set(s);
                  if (next.has(group.id)) next.delete(group.id);
                  else next.add(group.id);
                  return next;
                })}
                aria-expanded={!isCollapsed}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: group.color }} />
                <span className="flex-1">{group.label}</span>
                <span className="font-normal text-faint">{group.items.length}</span>
                <ChevronDown size={14} className={`transition-transform ${isCollapsed ? '-rotate-90' : ''}`} />
              </button>
              {!isCollapsed && (
                <ul className="mt-0.5 space-y-0.5">
                  {group.items.map((def) => (
                    <li key={def.type}>
                      <div
                        role="button"
                        tabIndex={0}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(DRAG_MIME, def.type);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onClick={() => addAtCenter(def.type)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            addAtCenter(def.type);
                          }
                        }}
                        className="group flex cursor-grab items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-raised active:cursor-grabbing"
                        title={`${def.description}\nDrag onto the canvas, or click to add.`}
                        data-testid={`library-${def.type}`}
                      >
                        <NodeIcon type={def.type} size={28} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5 text-[13px] font-medium text-fg">
                            {def.label}
                            {def.simulated && <span className="rounded bg-canvas px-1 text-[10px] font-normal text-faint">Simulated</span>}
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-faint group-hover:text-muted">{def.description}</span>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </aside>
  );
}
