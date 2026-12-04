/**
 * Run state: the active execution, pending approvals and execution history.
 */
import { create } from 'zustand';
import { WorkflowExecution } from '../engine/executor';
import { storage, type Preferences } from '../persistence/storage';
import type { ApprovalDecision, ExecutionRun, PendingApproval, Workflow } from '../types/workflow';
import { toast } from './toastStore';

export const SPEED_DELAY: Record<Preferences['runSpeed'], number> = { fast: 60, normal: 380, slow: 900 };

interface RunState {
  /** The latest run started in this session for the open workflow (may still be running). */
  liveRun: ExecutionRun | null;
  /** Run shown on the canvas and in the log; null = the live run. */
  viewRunId: string | null;
  history: ExecutionRun[];
  pending: PendingApproval[];
  selectedStepId: string | null;
  paused: boolean;
  prefs: Preferences;
  logTab: 'run' | 'history' | 'problems';
  setLogTab: (tab: 'run' | 'history' | 'problems') => void;

  loadHistory: (workflowId: string) => void;
  reset: () => void;
  start: (workflow: Workflow, triggerNodeId?: string) => Promise<ExecutionRun | null>;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  decide: (nodeId: string, decision: ApprovalDecision) => void;
  viewRun: (runId: string | null) => void;
  selectStep: (stepId: string | null) => void;
  clearHistory: (workflowId: string) => void;
  setPrefs: (patch: Partial<Preferences>) => void;
}

let execution: WorkflowExecution | null = null;

export const useRuns = create<RunState>((set, get) => ({
  liveRun: null,
  viewRunId: null,
  history: [],
  pending: [],
  selectedStepId: null,
  paused: false,
  prefs: storage.getPrefs(),
  logTab: 'run',
  setLogTab: (logTab) => {
    set({ logTab });
    if (!get().prefs.logPanelOpen) get().setPrefs({ logPanelOpen: true });
  },

  loadHistory: (workflowId) => {
    const history = storage.listRuns(workflowId);
    set({ history, liveRun: null, viewRunId: history[0]?.id ?? null, pending: [], selectedStepId: null, paused: false });
  },

  reset: () => {
    execution?.stop();
    execution = null;
    set({ liveRun: null, viewRunId: null, history: [], pending: [], selectedStepId: null, paused: false });
  },

  start: async (workflow, triggerNodeId) => {
    if (execution && get().liveRun && ['running', 'paused', 'awaitingApproval'].includes(get().liveRun!.status)) return null;
    const exec = new WorkflowExecution(workflow, {
      triggerNodeId,
      stepDelayMs: SPEED_DELAY[get().prefs.runSpeed],
      delayScale: 0.25,
      maxWaitMs: 1500,
      onUpdate: (run) => {
        if (execution !== exec) return;
        set({ liveRun: run, pending: exec.getPendingApprovals() });
      },
      onApprovalRequested: (approval) => {
        toast({ tone: 'wait', title: 'Approval needed', message: approval.title });
      },
    });
    execution = exec;
    set({ liveRun: structuredClone(exec.run), viewRunId: null, selectedStepId: null, pending: [], paused: false, logTab: 'run' });
    const run = await exec.start();
    if (execution !== exec) return run;
    storage.saveRun(run);
    set({ liveRun: run, history: storage.listRuns(workflow.id), pending: [], paused: false });
    if (run.status === 'success') toast({ tone: 'ok', title: 'Run finished', message: `${run.steps.length} steps in ${formatMs(run.durationMs ?? 0)}` });
    else if (run.status === 'failed') toast({ tone: 'bad', title: 'Run failed', message: run.error ?? 'Unknown error' });
    else if (run.status === 'stopped') toast({ tone: 'info', title: 'Run stopped' });
    return run;
  },

  pause: () => {
    execution?.pause();
    set({ paused: true });
  },
  resume: () => {
    execution?.resume();
    set({ paused: false });
  },
  stop: () => execution?.stop(),

  decide: (nodeId, decision) => {
    if (execution?.resolveApproval(nodeId, decision)) {
      set({ pending: execution.getPendingApprovals() });
    }
  },

  viewRun: (runId) => set({ viewRunId: runId, selectedStepId: null }),
  selectStep: (stepId) => set({ selectedStepId: stepId }),

  clearHistory: (workflowId) => {
    storage.clearRuns(workflowId);
    set({ history: [], viewRunId: null });
  },

  setPrefs: (patch) => {
    const prefs = { ...get().prefs, ...patch };
    storage.savePrefs(prefs);
    set({ prefs });
  },
}));

/** The run currently shown on the canvas. */
export function useDisplayedRun(): ExecutionRun | null {
  return useRuns((s) => {
    if (s.viewRunId) return s.history.find((r) => r.id === s.viewRunId) ?? (s.liveRun?.id === s.viewRunId ? s.liveRun : null);
    return s.liveRun ?? s.history[0] ?? null;
  });
}

export function isActive(run: ExecutionRun | null): boolean {
  return !!run && ['running', 'paused', 'awaitingApproval'].includes(run.status);
}

export function formatMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
  const m = Math.floor(ms / 60_000);
  return `${m} min ${Math.round((ms % 60_000) / 1000)} s`;
}
