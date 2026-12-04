import { BaseEdge, EdgeLabelRenderer, getBezierPath, type Edge, type EdgeProps } from '@xyflow/react';
import { X } from 'lucide-react';
import { memo, useState } from 'react';
import { useEditor } from '../../store/editorStore';

export interface FlowEdgeData extends Record<string, unknown> {
  status?: 'taken' | 'skipped';
  live?: boolean;
  invalid?: boolean;
}

export type FlowEdgeType = Edge<FlowEdgeData, 'flow'>;

function FlowEdgeComponent({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<FlowEdgeType>) {
  const [hover, setHover] = useState(false);
  const deleteEdges = useEditor((s) => s.deleteEdges);
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, curvature: 0.35 });

  const status = data?.status;
  const stroke = data?.invalid ? 'var(--color-bad)' : selected ? 'var(--color-brand)' : status === 'taken' ? 'var(--color-ok)' : status === 'skipped' ? 'var(--color-line)' : '#4a5470';

  return (
    <>
      <g onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        <BaseEdge
          id={id}
          path={path}
          interactionWidth={22}
          className={`flow-edge-path ${status === 'taken' && data?.live ? 'edge-live' : ''}`}
          style={{ stroke, strokeWidth: selected || status === 'taken' ? 2.25 : 1.75, strokeDasharray: status === 'skipped' ? '4 5' : undefined, transition: 'stroke 150ms' }}
        />
      </g>
      {(selected || hover) && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="nodrag nopan absolute flex h-6 w-6 items-center justify-center rounded-full border border-line-strong bg-panel text-muted shadow-lg hover:border-bad hover:text-bad"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: 'all' }}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onClick={(e) => {
              e.stopPropagation();
              deleteEdges([id]);
            }}
            aria-label="Delete connection"
            title="Delete connection"
          >
            <X size={12} strokeWidth={2.5} />
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const FlowEdge = memo(FlowEdgeComponent);
