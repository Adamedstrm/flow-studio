/**
 * Local persistence in the browser's localStorage. All reads are defensive:
 * corrupt or foreign data is ignored rather than crashing the app.
 */
import type { ExecutionRun, Workflow } from '../types/workflow';
import { importWorkflow } from '../io/importExport';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const WORKFLOWS_KEY = 'flowstudio.workflows.v1';
const RUNS_KEY = 'flowstudio.runs.v1';
const PREFS_KEY = 'flowstudio.prefs.v1';
export const MAX_RUNS_PER_WORKFLOW = 25;

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function defaultStorage(): KeyValueStorage {
  try {
    if (typeof localStorage !== 'undefined') {
      const probe = '__flowstudio_probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return localStorage;
    }
  } catch {
    /* private mode or disabled storage */
  }
  return memoryStorage();
}

export interface Preferences {
  logPanelOpen: boolean;
  logPanelHeight: number;
  runSpeed: 'fast' | 'normal' | 'slow';
  seenWelcome: boolean;
  libraryOpen: boolean;
}

export const DEFAULT_PREFS: Preferences = { logPanelOpen: true, logPanelHeight: 280, runSpeed: 'normal', seenWelcome: false, libraryOpen: true };

export class WorkflowStorage {
  constructor(private readonly storage: KeyValueStorage = defaultStorage()) {}

  private read<T>(key: string, fallback: T): T {
    try {
      const raw = this.storage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private write(key: string, value: unknown): void {
    this.storage.setItem(key, JSON.stringify(value));
  }

  listWorkflows(): Workflow[] {
    const raw = this.read<unknown>(WORKFLOWS_KEY, []);
    if (!Array.isArray(raw)) return [];
    const out: Workflow[] = [];
    for (const item of raw) {
      // Reuse the import validator so stored data always meets the same contract.
      const result = importWorkflow(JSON.stringify(item), { keepId: true });
      if (result.ok) {
        const w = item as Workflow;
        out.push({ ...result.workflow, updatedAt: typeof w.updatedAt === 'string' ? w.updatedAt : result.workflow.updatedAt });
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getWorkflow(id: string): Workflow | undefined {
    return this.listWorkflows().find((w) => w.id === id);
  }

  saveWorkflow(workflow: Workflow): void {
    const all = this.read<Workflow[]>(WORKFLOWS_KEY, []);
    const list = Array.isArray(all) ? all.filter((w) => w && w.id !== workflow.id) : [];
    list.push(workflow);
    this.write(WORKFLOWS_KEY, list);
  }

  deleteWorkflow(id: string): void {
    const all = this.read<Workflow[]>(WORKFLOWS_KEY, []);
    this.write(WORKFLOWS_KEY, (Array.isArray(all) ? all : []).filter((w) => w && w.id !== id));
    const runs = this.read<ExecutionRun[]>(RUNS_KEY, []);
    this.write(RUNS_KEY, (Array.isArray(runs) ? runs : []).filter((r) => r && r.workflowId !== id));
  }

  listRuns(workflowId?: string): ExecutionRun[] {
    const runs = this.read<ExecutionRun[]>(RUNS_KEY, []);
    if (!Array.isArray(runs)) return [];
    return runs
      .filter((r) => r && typeof r.id === 'string' && Array.isArray(r.steps) && (!workflowId || r.workflowId === workflowId))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  saveRun(run: ExecutionRun): void {
    const runs = this.listRuns().filter((r) => r.id !== run.id);
    runs.unshift(run);
    // Keep the newest runs per workflow.
    const counts = new Map<string, number>();
    const kept = runs.filter((r) => {
      const c = (counts.get(r.workflowId) ?? 0) + 1;
      counts.set(r.workflowId, c);
      return c <= MAX_RUNS_PER_WORKFLOW;
    });
    try {
      this.write(RUNS_KEY, kept);
    } catch {
      // Storage full: drop the oldest half and retry once.
      this.write(RUNS_KEY, kept.slice(0, Math.ceil(kept.length / 2)));
    }
  }

  clearRuns(workflowId: string): void {
    this.write(RUNS_KEY, this.listRuns().filter((r) => r.workflowId !== workflowId));
  }

  getPrefs(): Preferences {
    return { ...DEFAULT_PREFS, ...this.read<Partial<Preferences>>(PREFS_KEY, {}) };
  }

  savePrefs(prefs: Preferences): void {
    this.write(PREFS_KEY, prefs);
  }
}

export const storage = new WorkflowStorage();
export { memoryStorage };
