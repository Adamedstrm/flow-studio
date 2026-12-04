import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { TriangleAlert } from 'lucide-react';
import { memo } from 'react';
import { categoryMeta, getNodeDefinition, getOutputHandles } from '../../nodes/registry';
import type { HandleDefinition, NodeRunStatus, WorkflowNode } from '../../types/workflow';
import { NodeIcon } from '../ui/NodeIcon';
import { STATUS_META, StatusIcon } from '../ui/StatusBadge';

export interface FlowNodeData extends Record<string, unknown> {
  node: WorkflowNode;
  status?: NodeRunStatus;
  issues: string[];
  executions: number;
}

export type FlowNodeType = Node<FlowNodeData, 'flow'>;

const TONE: Record<NonNullable<HandleDefinition['tone']>, string> = {
  default: 'var(--color-line-strong)',
  success: 'var(--color-ok)',
  danger: 'var(--color-bad)',
  muted: 'var(--color-faint)',
};

function FlowNodeComponent({ data, selected }: NodeProps<FlowNodeType>) {
  const { node, status, issues, executions } = data;
  const def = getNodeDefinition(node.type);
  if (!def) {
    return <div className="rounded-xl border border-bad bg-panel px-3 py-2 text-[12px] text-bad">Unknown step “{node.type}”</div>;
  }
  const meta = categoryMeta(def.category);
  const outputs = getOutputHandles(node);
  const branched = outputs.length > 1 || (outputs.length === 1 && outputs[0].label);
  const summary = def.summary?.(node.config);
  const statusColor = status && status !== 'idle' ? STATUS_META[status].color : undefined;
  const dim = status === 'skipped' || node.disabled;
  const pulsing = status === 'running' || status === 'awaitingApproval';

  return (
    <div
      className={`group relative w-[236px] rounded-[var(--radius-node)] border bg-panel transition-[border-color,opacity,box-shadow] duration-150 ${pulsing ? 'node-pulse' : ''}`}
      style={{
        borderColor: selected ? 'var(--color-brand)' : statusColor && status !== 'skipped' ? `color-mix(in oklab, ${statusColor} 70%, transparent)` : 'var(--color-line)',
        boxShadow: selected ? '0 0 0 3px color-mix(in oklab, var(--color-brand) 25%, transparent), 0 10px 30px -12px rgba(0,0,0,.6)' : '0 8px 24px -14px rgba(0,0,0,.7)',
        opacity: dim ? 0.45 : 1,
        ['--pulse' as string]: statusColor ?? 'transparent',
      }}
      data-testid={`node-${node.key}`}
      data-status={status ?? 'idle'}
    >
      {/* Category spine */}
      <span className="absolute top-3 bottom-3 left-0 w-[3px] rounded-r-full" style={{ background: meta.color }} />

      {def.inputs > 0 && (
        <Handle type="target" position={Position.Left} id="in" className="flow-handle" style={{ top: 28, ['--handle-color' as string]: meta.color }} aria-label="Input" />
      )}

      <div className="flex items-start gap-2.5 px-3.5 pt-3 pb-2.5">
        <NodeIcon type={node.type} size={30} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-[13px] leading-tight font-semibold text-fg">{node.label}</p>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-faint">
            <span>{def.label}</span>
            {def.simulated && <span className="rounded bg-raised px-1 text-[10px] font-medium text-muted" title="Simulated: no real external action">Simulated</span>}
            {node.disabled && <span className="rounded bg-raised px-1 text-[10px] font-medium text-muted">Off</span>}
          </p>
        </div>
        <div className="flex h-5 items-center gap-1">
          {issues.length > 0 && (
            <span title={issues.join('\n')} className="text-bad">
              <TriangleAlert size={14} />
            </span>
          )}
          {status && status !== 'idle' && <StatusIcon status={status} size={14} />}
          {executions > 1 && <span className="rounded-full bg-raised px-1.5 text-[10.5px] font-medium text-muted" title={`Ran ${executions} times`}>×{executions}</span>}
        </div>
      </div>

      {summary && <p className="truncate border-t border-line px-3.5 py-2 text-[11.5px] text-muted">{summary}</p>}

      {branched ? (
        <div className="border-t border-line py-1">
          {outputs.map((h) => (
            <div key={h.id} className="relative flex h-[26px] items-center justify-end pr-4 text-[11.5px] text-muted">
              <span className="truncate pl-3.5" style={{ color: h.tone && h.tone !== 'default' ? TONE[h.tone] : undefined }}>
                {h.label ?? h.id}
              </span>
              <Handle type="source" position={Position.Right} id={h.id} className="flow-handle" style={{ ['--handle-color' as string]: h.tone ? TONE[h.tone] : meta.color }} aria-label={`Output ${h.label ?? h.id}`} />
            </div>
          ))}
        </div>
      ) : (
        outputs.map((h) => <Handle key={h.id} type="source" position={Position.Right} id={h.id} className="flow-handle" style={{ top: 28, ['--handle-color' as string]: meta.color }} aria-label="Output" />)
      )}
    </div>
  );
}

export const FlowNode = memo(FlowNodeComponent);
