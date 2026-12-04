import { ChevronLeft, Download, Keyboard, Pause, Play, Redo2, Save, Square, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { navigate } from '../../lib/router';
import { exportToFile, importFromFile } from '../../lib/workflowActions';
import { useEditor } from '../../store/editorStore';
import { isActive, useRuns } from '../../store/runStore';
import { Button, IconButton } from '../ui/Button';
import { LogoMark } from '../ui/Logo';
import { MOD } from '../ui/Kbd';
import { SaveIndicator } from './SaveIndicator';
import { Undo2 } from 'lucide-react';

export function TopBar({ onRun, onShowShortcuts }: { onRun: () => void; onShowShortcuts: () => void }) {
  const workflow = useEditor((s) => s.workflow)!;
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const { rename, undo, redo, saveNow } = useEditor.getState();
  const liveRun = useRuns((s) => s.liveRun);
  const paused = useRuns((s) => s.paused);
  const { pause, resume, stop } = useRuns.getState();
  const running = isActive(liveRun);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(workflow.name);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const commit = () => {
    setEditing(false);
    if (draft.trim() && draft.trim() !== workflow.name) rename(draft.trim());
  };

  return (
    <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-line bg-panel px-3">
      <button type="button" onClick={() => navigate({ name: 'overview' })} className="flex items-center gap-1.5 rounded-lg py-1 pr-2 pl-1 text-muted hover:bg-raised hover:text-fg" title="All workflows">
        <ChevronLeft size={15} />
        <LogoMark size={20} />
      </button>
      <span className="h-5 w-px bg-line" />
      <div className="flex min-w-0 items-center gap-3">
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') {
                setDraft(workflow.name);
                setEditing(false);
              }
            }}
            className="field-input !h-8 !w-[280px] !text-[14px] font-semibold"
            aria-label="Workflow name"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft(workflow.name);
              setEditing(true);
            }}
            className="max-w-[340px] truncate rounded-md px-1.5 py-1 text-[14px] font-semibold text-fg hover:bg-raised"
            title="Rename workflow"
            data-testid="workflow-name"
          >
            {workflow.name}
          </button>
        )}
        <SaveIndicator />
      </div>

      <div className="ml-auto flex items-center gap-1">
        <IconButton label={`Undo (${MOD}+Z)`} disabled={!canUndo} onClick={undo}>
          <Undo2 size={16} />
        </IconButton>
        <IconButton label={`Redo (${MOD}+Shift+Z)`} disabled={!canRedo} onClick={redo}>
          <Redo2 size={16} />
        </IconButton>
        <IconButton label="Keyboard shortcuts (?)" onClick={onShowShortcuts}>
          <Keyboard size={16} />
        </IconButton>
        <span className="mx-1.5 h-5 w-px bg-line" />
        <Button
          variant="ghost"
          icon={<Upload size={14} />}
          onClick={async () => {
            const imported = await importFromFile();
            if (imported) navigate({ name: 'editor', workflowId: imported.id });
          }}
          title="Import a workflow from a JSON file (opens as a new workflow)"
        >
          Import
        </Button>
        <Button variant="ghost" icon={<Download size={14} />} onClick={() => exportToFile(workflow)} title="Download this workflow as JSON">
          Export
        </Button>
        <Button variant="ghost" icon={<Save size={14} />} onClick={saveNow} title={`Save (${MOD}+S)`}>
          Save
        </Button>
        <span className="mx-1.5 h-5 w-px bg-line" />
        {running ? (
          <div className="flex items-center gap-1">
            {paused ? (
              <Button variant="secondary" icon={<Play size={14} />} onClick={resume} data-testid="resume-run">
                Resume
              </Button>
            ) : (
              <Button variant="secondary" icon={<Pause size={14} />} onClick={pause} data-testid="pause-run">
                Pause
              </Button>
            )}
            <Button variant="danger" icon={<Square size={12} fill="currentColor" />} onClick={stop} data-testid="stop-run">
              Stop
            </Button>
          </div>
        ) : (
          <Button variant="primary" icon={<Play size={14} fill="currentColor" />} onClick={onRun} title={`Run workflow (${MOD}+Enter)`} data-testid="run-workflow">
            Run workflow
          </Button>
        )}
      </div>
    </header>
  );
}
