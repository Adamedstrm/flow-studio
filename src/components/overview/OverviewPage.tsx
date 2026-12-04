import { Copy, Download, FilePlus2, MoreHorizontal, Pencil, Play, Trash2, Upload } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { createBlankWorkflow } from '../../store/editorStore';
import { navigate } from '../../lib/router';
import { duplicateWorkflow, exportToFile, importFromFile } from '../../lib/workflowActions';
import { storage } from '../../persistence/storage';
import { TEMPLATES, type TemplateDefinition } from '../../templates';
import { toast } from '../../store/toastStore';
import type { ExecutionRun, Workflow } from '../../types/workflow';
import { Button, IconButton } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Wordmark } from '../ui/Logo';
import { Menu } from '../ui/Menu';
import { STATUS_META, StatusIcon } from '../ui/StatusBadge';
import { WorkflowSchematic } from './WorkflowSchematic';

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString();
}

export function OverviewPage() {
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const workflows = useMemo(() => storage.listWorkflows(), [version]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lastRuns = useMemo(() => {
    const map = new Map<string, ExecutionRun>();
    for (const r of storage.listRuns()) if (!map.has(r.workflowId)) map.set(r.workflowId, r);
    return map;
  }, [version]);

  const [renaming, setRenaming] = useState<Workflow | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deleting, setDeleting] = useState<Workflow | null>(null);

  const create = () => {
    const wf = createBlankWorkflow();
    storage.saveWorkflow(wf);
    navigate({ name: 'editor', workflowId: wf.id });
  };

  const useTemplate = (t: TemplateDefinition) => {
    const wf = t.build();
    storage.saveWorkflow(wf);
    navigate({ name: 'editor', workflowId: wf.id });
  };

  return (
    <div className="h-full overflow-y-auto" data-testid="overview">
      <header className="sticky top-0 z-20 border-b border-line bg-app/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-4 px-6">
          <Wordmark />
          <span className="hidden text-[13px] text-faint sm:block">Build. Connect. Automate.</span>
          <div className="ml-auto flex gap-2">
            <Button
              variant="ghost"
              icon={<Upload size={14} />}
              onClick={async () => {
                const wf = await importFromFile();
                if (wf) refresh();
              }}
            >
              Import
            </Button>
            <Button variant="primary" icon={<FilePlus2 size={14} />} onClick={create} data-testid="new-workflow">
              New workflow
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1180px] px-6 pt-8 pb-16">
        <section aria-labelledby="your-workflows">
          <div className="flex items-baseline justify-between">
            <h1 id="your-workflows" className="text-[22px] font-semibold tracking-[-0.015em]">
              Workflows
            </h1>
            <p className="text-[12.5px] text-faint">Saved in this browser · {workflows.length} total</p>
          </div>

          {workflows.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-line-strong px-6 py-12 text-center">
              <p className="text-[15px] font-medium">No workflows yet</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] text-muted">Start from a blank canvas, or pick one of the ready-made workflows below and adapt it.</p>
              <Button className="mt-5" variant="primary" icon={<FilePlus2 size={14} />} onClick={create}>
                New workflow
              </Button>
            </div>
          ) : (
            <ul className="mt-5 overflow-hidden rounded-2xl border border-line bg-panel" data-testid="workflow-list">
              {workflows.map((w, i) => {
                const last = lastRuns.get(w.id);
                return (
                  <li key={w.id} className={`group flex items-center gap-5 px-4 py-3 hover:bg-raised/50 ${i > 0 ? 'border-t border-line' : ''}`}>
                    <button type="button" onClick={() => navigate({ name: 'editor', workflowId: w.id })} className="shrink-0 rounded-lg border border-line bg-canvas" aria-label={`Open ${w.name}`} tabIndex={-1}>
                      <WorkflowSchematic workflow={w} width={150} height={64} />
                    </button>
                    <button type="button" onClick={() => navigate({ name: 'editor', workflowId: w.id })} className="min-w-0 flex-1 text-left" data-testid="open-workflow">
                      <p className="truncate text-[14px] font-semibold text-fg group-hover:text-brand">{w.name}</p>
                      <p className="mt-0.5 truncate text-[12.5px] text-muted">{w.description || 'No description'}</p>
                    </button>
                    <div className="hidden w-[72px] text-[12.5px] text-muted md:block">
                      {w.nodes.length} step{w.nodes.length === 1 ? '' : 's'}
                    </div>
                    <div className="hidden w-[150px] text-[12.5px] md:block">
                      {last ? (
                        <span className="flex items-center gap-1.5" style={{ color: STATUS_META[last.status].color }}>
                          <StatusIcon status={last.status} size={13} />
                          <span>{STATUS_META[last.status].label}</span>
                          <span className="text-faint">· {relativeTime(last.startedAt)}</span>
                        </span>
                      ) : (
                        <span className="text-faint">Never run</span>
                      )}
                    </div>
                    <div className="hidden w-[100px] text-right text-[12.5px] text-faint sm:block">{relativeTime(w.updatedAt)}</div>
                    <Menu
                      trigger={(props) => (
                        <IconButton label={`Actions for ${w.name}`} {...props}>
                          <MoreHorizontal size={16} />
                        </IconButton>
                      )}
                      items={[
                        { label: 'Open', icon: <Play size={14} />, onSelect: () => navigate({ name: 'editor', workflowId: w.id }) },
                        {
                          label: 'Rename',
                          icon: <Pencil size={14} />,
                          onSelect: () => {
                            setRenameDraft(w.name);
                            setRenaming(w);
                          },
                        },
                        {
                          label: 'Duplicate',
                          icon: <Copy size={14} />,
                          onSelect: () => {
                            duplicateWorkflow(w);
                            toast({ tone: 'ok', title: 'Workflow duplicated', message: `${w.name} (copy)` });
                            refresh();
                          },
                        },
                        { label: 'Export JSON', icon: <Download size={14} />, onSelect: () => exportToFile(w) },
                        { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onSelect: () => setDeleting(w) },
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="mt-12" aria-labelledby="templates">
          <h2 id="templates" className="text-[16px] font-semibold">
            Start from a template
          </h2>
          <p className="mt-1 max-w-2xl text-[13px] text-muted">Complete workflows with fictional customer data. External actions and AI steps are simulated, so you can run them safely and watch every branch.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATES.map((t) => {
              const preview = t.build();
              return (
                <button key={t.id} type="button" onClick={() => useTemplate(t)} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-panel text-left transition-colors hover:border-line-strong" data-testid={`template-${t.id}`}>
                  <div className="border-b border-line bg-canvas [background-image:radial-gradient(#2a3142_1px,transparent_1px)] [background-size:14px_14px]">
                    <WorkflowSchematic workflow={preview} width={360} height={130} />
                  </div>
                  <div className="flex flex-1 flex-col px-4 py-3.5">
                    <p className="text-[14px] font-semibold text-fg group-hover:text-brand">{t.name}</p>
                    <p className="mt-1 flex-1 text-[12.5px] leading-relaxed text-muted">{t.description}</p>
                    <p className="mt-3 text-[11.5px] text-faint">{t.highlights.join(' + ')}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>

      <Dialog
        open={!!renaming}
        title="Rename workflow"
        onClose={() => setRenaming(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!renameDraft.trim()}
              onClick={() => {
                if (renaming) storage.saveWorkflow({ ...renaming, name: renameDraft.trim(), updatedAt: new Date().toISOString() });
                setRenaming(null);
                refresh();
              }}
            >
              Rename
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (renaming && renameDraft.trim()) {
              storage.saveWorkflow({ ...renaming, name: renameDraft.trim(), updatedAt: new Date().toISOString() });
              setRenaming(null);
              refresh();
            }
          }}
        >
          <label htmlFor="rename-input" className="mb-1.5 block text-[12.5px] font-medium">Name</label>
          <input id="rename-input" value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} className="field-input" />
        </form>
      </Dialog>

      <Dialog
        open={!!deleting}
        title={`Delete “${deleting?.name ?? ''}”?`}
        description="The workflow and its run history are removed from this browser. Export it first if you want to keep a copy."
        onClose={() => setDeleting(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(null)} data-autofocus>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (deleting) storage.deleteWorkflow(deleting.id);
                toast({ tone: 'info', title: 'Workflow deleted', message: deleting?.name });
                setDeleting(null);
                refresh();
              }}
            >
              Delete workflow
            </Button>
          </>
        }
      />
    </div>
  );
}
