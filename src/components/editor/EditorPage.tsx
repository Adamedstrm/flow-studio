import { ReactFlowProvider } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { validateWorkflow } from '../../engine/validation';
import { useEditorShortcuts } from '../../hooks/useEditorShortcuts';
import { isTriggerType } from '../../nodes/registry';
import { navigate } from '../../lib/router';
import { storage } from '../../persistence/storage';
import { useEditor } from '../../store/editorStore';
import { isActive, useRuns } from '../../store/runStore';
import { toast } from '../../store/toastStore';
import { FlowCanvas } from '../canvas/FlowCanvas';
import { ConfigPanel } from '../config/ConfigPanel';
import { LogPanel } from '../execution/LogPanel';
import { Button } from '../ui/Button';
import { NodeLibrary } from './NodeLibrary';
import { ShortcutsDialog } from './ShortcutsDialog';
import { TopBar } from './TopBar';

export function EditorPage({ workflowId }: { workflowId: string }) {
  const workflow = useEditor((s) => s.workflow);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    const stored = storage.getWorkflow(workflowId);
    if (!stored) {
      setMissing(true);
      return;
    }
    setMissing(false);
    useEditor.getState().load(stored);
    useRuns.getState().loadHistory(stored.id);
    document.title = `${stored.name} · Flow Studio`;
    return () => {
      useEditor.getState().close();
      useRuns.getState().reset();
      document.title = 'Flow Studio';
    };
  }, [workflowId]);

  if (missing) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <p className="text-[15px] font-semibold">This workflow doesn’t exist in this browser</p>
        <p className="max-w-sm text-[13px] text-muted">Workflows are stored locally. It may have been deleted, or created in another browser.</p>
        <Button variant="primary" onClick={() => navigate({ name: 'overview' })}>Go to all workflows</Button>
      </div>
    );
  }
  if (!workflow || workflow.id !== workflowId) return null;

  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  );
}

function Editor() {
  const workflow = useEditor((s) => s.workflow)!;
  const [helpOpen, setHelpOpen] = useState(false);
  const validation = useMemo(() => validateWorkflow(workflow), [workflow]);
  const issues = useMemo(() => [...validation.errors, ...validation.warnings], [validation]);

  const run = useCallback(() => {
    const runs = useRuns.getState();
    if (isActive(runs.liveRun)) return;
    const editor = useEditor.getState();
    const current = editor.workflow!;
    const result = validateWorkflow(current);
    if (!result.valid) {
      runs.setLogTab('problems');
      toast({ tone: 'bad', title: `Fix ${result.errors.length} problem${result.errors.length === 1 ? '' : 's'} before running`, message: result.errors[0].message });
      return;
    }
    editor.saveNow();
    const selectedTrigger = editor.selectedNodeIds.map((id) => current.nodes.find((n) => n.id === id)).find((n) => n && isTriggerType(n.type));
    void runs.start(current, selectedTrigger?.id);
  }, []);

  const handlers = useMemo(() => ({ run, toggleHelp: () => setHelpOpen((o) => !o) }), [run]);
  useEditorShortcuts(handlers);

  return (
    <div className="flex h-full flex-col">
      <TopBar onRun={run} onShowShortcuts={() => setHelpOpen(true)} />
      <div className="flex min-h-0 flex-1">
        <NodeLibrary />
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <FlowCanvas issues={issues} />
          </div>
          <LogPanel workflowId={workflow.id} issues={issues} />
        </main>
        <ConfigPanel issues={issues} />
      </div>
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
