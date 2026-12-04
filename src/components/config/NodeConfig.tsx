import { Copy, Power, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildVariableGroups, previewScope } from '../../lib/variables';
import { isFieldVisible } from '../../engine/validation';
import { categoryMeta, getNodeDefinition } from '../../nodes/registry';
import { useEditor } from '../../store/editorStore';
import { useDisplayedRun } from '../../store/runStore';
import type { ValidationIssue, WorkflowNode } from '../../types/workflow';
import { IconButton } from '../ui/Button';
import { NodeIcon } from '../ui/NodeIcon';
import { FieldRenderer } from './FieldRenderer';
import { FieldContext } from './fieldContext';
import { RunDataView } from './RunDataView';

export function NodeConfig({ node, issues }: { node: WorkflowNode; issues: ValidationIssue[] }) {
  const workflow = useEditor((s) => s.workflow)!;
  const { updateNode, setConfigValue, deleteNode, duplicateSelection } = useEditor.getState();
  const run = useDisplayedRun();
  const [tab, setTab] = useState<'settings' | 'data'>('settings');
  const activeTab = tab;
  const def = getNodeDefinition(node.type)!;
  const meta = categoryMeta(def.category);

  const context = useMemo(
    () => ({
      groups: buildVariableGroups(workflow, node.id, run),
      itemGroups: buildVariableGroups(workflow, node.id, run, { item: true }).filter((g) => g.id === 'item'),
      scope: previewScope(workflow, node.id, run),
    }),
    [workflow, node.id, run],
  );

  const nodeIssues = issues.filter((i) => i.nodeId === node.id);
  const fieldErrors = new Map(nodeIssues.filter((i) => i.field && i.severity === 'error').map((i) => [i.field!, i.message.replace(/^".*?": /, '')]));
  const otherIssues = nodeIssues.filter((i) => !i.field);
  const [keyDraft, setKeyDraft] = useState<string | null>(null);

  return (
    <div className="flex h-full flex-col" data-testid="node-config">
      <header className="border-b border-line px-4 pt-4 pb-3">
        <div className="flex items-start gap-3">
          <NodeIcon type={node.type} size={36} />
          <div className="min-w-0 flex-1">
            <input
              value={node.label}
              onChange={(e) => updateNode(node.id, { label: e.target.value }, 'label')}
              onBlur={(e) => !e.target.value.trim() && updateNode(node.id, { label: def.label })}
              className="-mx-1.5 w-[calc(100%+12px)] rounded-md bg-transparent px-1.5 py-0.5 text-[15px] font-semibold text-fg hover:bg-raised focus:bg-canvas focus:outline-none"
              aria-label="Step name"
            />
            <p className="mt-0.5 text-[12px] text-faint">
              <span style={{ color: meta.color }}>{meta.label.replace(/s$/, '')}</span> · {def.label}
            </p>
          </div>
          <div className="flex gap-0.5">
            <IconButton size="sm" label={node.disabled ? 'Turn step on' : 'Turn step off (passes data through)'} active={node.disabled} onClick={() => updateNode(node.id, { disabled: !node.disabled })}>
              <Power size={14} />
            </IconButton>
            <IconButton size="sm" label="Duplicate step" onClick={() => duplicateSelection()}>
              <Copy size={14} />
            </IconButton>
            <IconButton size="sm" label="Delete step" onClick={() => deleteNode(node.id)} className="hover:!text-bad">
              <Trash2 size={14} />
            </IconButton>
          </div>
        </div>
        <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted">{def.description}</p>
        {def.simulated && (
          <p className="mt-2 rounded-md border border-wait/25 bg-wait/8 px-2.5 py-1.5 text-[11.5px] text-wait">
            Simulated step. Flow Studio never contacts external services; results are generated locally.
          </p>
        )}
        <div className="mt-3 flex gap-1 text-[12.5px]" role="tablist">
          {(['settings', 'data'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={activeTab === t} type="button" onClick={() => setTab(t)} className={`rounded-md px-2.5 py-1 ${activeTab === t ? 'bg-raised font-medium text-fg' : 'text-muted hover:text-fg'}`}>
              {t === 'settings' ? 'Settings' : 'Run data'}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {activeTab === 'data' ? (
          <RunDataView node={node} />
        ) : (
          <FieldContext.Provider value={context}>
            <div className="space-y-4">
              {otherIssues.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-bad/30 bg-bad/8 px-3 py-2 text-[12px] text-bad">
                  {otherIssues.map((i) => (
                    <li key={i.id}>{i.message}</li>
                  ))}
                </ul>
              )}
              {def.fields.filter((f) => isFieldVisible(f, node.config)).map((field) => (
                <FieldRenderer key={field.key} field={field} value={node.config[field.key]} error={fieldErrors.get(field.key)} onChange={(value, coalesce) => setConfigValue(node.id, field.key, value, coalesce)} />
              ))}

              <div className="border-t border-line pt-4">
                <label className="mb-1.5 block text-[12.5px] font-medium text-fg" htmlFor="node-key">
                  Reference key
                </label>
                <input
                  id="node-key"
                  value={keyDraft ?? node.key}
                  onChange={(e) => setKeyDraft(e.target.value.replace(/[^A-Za-z0-9_]/g, '_'))}
                  onBlur={() => {
                    const k = (keyDraft ?? node.key).trim();
                    if (k && k !== node.key && /^[A-Za-z_]\w*$/.test(k) && !workflow.nodes.some((n) => n.key === k)) updateNode(node.id, { key: k });
                    setKeyDraft(null);
                  }}
                  className="field-input field-mono"
                />
                <p className="mt-1 text-[11.5px] text-faint">
                  Later steps read this step's output with <code className="font-mono text-muted">{`{{nodes.${node.key}.output}}`}</code>. Renaming does not update existing references.
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-[12.5px] font-medium text-fg" htmlFor="node-notes">
                  Notes
                </label>
                <textarea id="node-notes" value={node.notes ?? ''} onChange={(e) => updateNode(node.id, { notes: e.target.value }, 'notes')} rows={2} placeholder="What this step is for" className="field-input resize-y" />
              </div>
            </div>
          </FieldContext.Provider>
        )}
      </div>
    </div>
  );
}
