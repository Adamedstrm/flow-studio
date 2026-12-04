import { useEditor } from '../../store/editorStore';
import type { ValidationIssue } from '../../types/workflow';
import { Button } from '../ui/Button';
import { NodeConfig } from './NodeConfig';
import { WorkflowSettings } from './WorkflowSettings';

export function ConfigPanel({ issues }: { issues: ValidationIssue[] }) {
  const workflow = useEditor((s) => s.workflow)!;
  const selected = useEditor((s) => s.selectedNodeIds);
  const { duplicateSelection, deleteSelection } = useEditor.getState();
  const node = selected.length === 1 ? workflow.nodes.find((n) => n.id === selected[0]) : undefined;

  return (
    <aside className="h-full w-[340px] shrink-0 border-l border-line bg-panel" aria-label="Configuration">
      {node ? (
        <NodeConfig key={node.id} node={node} issues={issues} />
      ) : selected.length > 1 ? (
        <div className="px-4 py-4">
          <h2 className="text-[13px] font-semibold text-fg">{selected.length} steps selected</h2>
          <p className="mt-1 text-[12.5px] text-muted">Move them together, duplicate them or delete them.</p>
          <div className="mt-4 flex gap-2">
            <Button size="sm" onClick={duplicateSelection}>Duplicate</Button>
            <Button size="sm" variant="danger" onClick={deleteSelection}>Delete</Button>
          </div>
        </div>
      ) : (
        <WorkflowSettings issues={issues} />
      )}
    </aside>
  );
}
