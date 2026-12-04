import { exportFileName, exportWorkflow, importWorkflow } from '../io/importExport';
import { storage } from '../persistence/storage';
import { toast } from '../store/toastStore';
import type { Workflow } from '../types/workflow';
import { downloadText, pickTextFile } from './files';
import { uid } from './ids';

export function exportToFile(workflow: Workflow) {
  downloadText(exportFileName(workflow), exportWorkflow(workflow));
  toast({ tone: 'ok', title: 'Workflow exported', message: exportFileName(workflow) });
}

/** Lets the user pick a JSON file, validates it and stores it as a new workflow. */
export async function importFromFile(): Promise<Workflow | null> {
  const file = await pickTextFile();
  if (!file) return null;
  const result = importWorkflow(file.text);
  if (!result.ok) {
    toast({ tone: 'bad', title: `Couldn’t import ${file.name}`, message: result.errors.slice(0, 3).join(' ') + (result.errors.length > 3 ? ` (+${result.errors.length - 3} more)` : '') });
    return null;
  }
  storage.saveWorkflow(result.workflow);
  toast({ tone: 'ok', title: 'Workflow imported', message: result.warnings.length ? `${result.workflow.name} · ${result.warnings.length} connection${result.warnings.length === 1 ? '' : 's'} adjusted` : result.workflow.name });
  return result.workflow;
}

export function duplicateWorkflow(workflow: Workflow): Workflow {
  const now = new Date().toISOString();
  const copy: Workflow = { ...structuredClone(workflow), id: uid('wf_'), name: `${workflow.name} (copy)`, createdAt: now, updatedAt: now };
  storage.saveWorkflow(copy);
  return copy;
}
