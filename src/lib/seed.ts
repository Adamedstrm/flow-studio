import { storage } from '../persistence/storage';
import { getTemplate } from '../templates';

/** On the very first visit, add two example workflows so the overview is not empty. */
export function seedOnFirstLaunch() {
  const prefs = storage.getPrefs();
  if (prefs.seenWelcome) return;
  if (storage.listWorkflows().length === 0) {
    for (const id of ['ai-knowledge-assistant', 'order-approval']) {
      const t = getTemplate(id);
      if (t) storage.saveWorkflow(t.build());
    }
  }
  storage.savePrefs({ ...prefs, seenWelcome: true });
}
