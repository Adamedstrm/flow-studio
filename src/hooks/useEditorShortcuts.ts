import { useReactFlow } from '@xyflow/react';
import { useEffect } from 'react';
import { useEditor } from '../store/editorStore';
import { useRuns } from '../store/runStore';

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/** Global keyboard shortcuts for the editor. */
export function useEditorShortcuts(handlers: { run: () => void; toggleHelp: () => void }) {
  const rf = useReactFlow();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const editor = useEditor.getState();

      if (mod && key === 's') {
        e.preventDefault();
        editor.saveNow();
        return;
      }
      if (mod && key === 'enter') {
        e.preventDefault();
        handlers.run();
        return;
      }
      if (isTyping(e.target)) return;

      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        editor.undo();
      } else if ((mod && key === 'z' && e.shiftKey) || (mod && key === 'y')) {
        e.preventDefault();
        editor.redo();
      } else if (mod && key === 'd') {
        e.preventDefault();
        editor.duplicateSelection();
      } else if (mod && key === 'c') {
        editor.copySelection();
      } else if (mod && key === 'v') {
        e.preventDefault();
        editor.paste();
      } else if (mod && key === 'a') {
        e.preventDefault();
        editor.selectAll();
      } else if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        editor.deleteSelection();
      } else if (key === 'escape') {
        editor.clearSelection();
      } else if (!mod && key === 'f') {
        rf.fitView({ padding: 0.25, maxZoom: 1, duration: 250 });
      } else if (!mod && (key === '+' || key === '=')) {
        rf.zoomIn({ duration: 150 });
      } else if (!mod && key === '-') {
        rf.zoomOut({ duration: 150 });
      } else if (!mod && key === 'l') {
        const runs = useRuns.getState();
        runs.setPrefs({ logPanelOpen: !runs.prefs.logPanelOpen });
      } else if (e.key === '?') {
        handlers.toggleHelp();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rf, handlers]);
}

export const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['Mod', '↵'], label: 'Run workflow' },
  { keys: ['Mod', 'S'], label: 'Save now' },
  { keys: ['Mod', 'Z'], label: 'Undo' },
  { keys: ['Mod', 'Shift', 'Z'], label: 'Redo' },
  { keys: ['Mod', 'D'], label: 'Duplicate selection' },
  { keys: ['Mod', 'C'], label: 'Copy selection' },
  { keys: ['Mod', 'V'], label: 'Paste' },
  { keys: ['Mod', 'A'], label: 'Select all steps' },
  { keys: ['Delete'], label: 'Delete selection' },
  { keys: ['Shift', 'Drag'], label: 'Box-select steps' },
  { keys: ['F'], label: 'Fit workflow to screen' },
  { keys: ['+', '−'], label: 'Zoom in / out' },
  { keys: ['L'], label: 'Show or hide the execution log' },
  { keys: ['Esc'], label: 'Clear selection' },
  { keys: ['?'], label: 'Show shortcuts' },
];
