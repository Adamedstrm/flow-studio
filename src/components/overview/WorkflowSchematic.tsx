import { useMemo } from 'react';
import { categoryMeta, getNodeDefinition } from '../../nodes/registry';
import type { Workflow } from '../../types/workflow';

const W = 236;
const H = 70;

/** A miniature drawing of a workflow's steps and connections. */
export function WorkflowSchematic({ workflow, width = 220, height = 96 }: { workflow: Pick<Workflow, 'nodes' | 'edges'>; width?: number; height?: number }) {
  const shapes = useMemo(() => {
    if (workflow.nodes.length === 0) return null;
    const xs = workflow.nodes.map((n) => n.position.x);
    const ys = workflow.nodes.map((n) => n.position.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const spanX = Math.max(...xs) + W - minX;
    const spanY = Math.max(...ys) + H - minY;
    const pad = 8;
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY, 0.32);
    const offX = (width - spanX * scale) / 2;
    const offY = (height - spanY * scale) / 2;
    const pos = new Map(workflow.nodes.map((n) => [n.id, { x: offX + (n.position.x - minX) * scale, y: offY + (n.position.y - minY) * scale }]));
    return { scale, pos };
  }, [workflow, width, height]);

  if (!shapes) return <svg width={width} height={height} aria-hidden="true" />;
  const { scale, pos } = shapes;
  const w = W * scale;
  const h = H * scale;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {workflow.edges.map((e) => {
        const a = pos.get(e.source);
        const b = pos.get(e.target);
        if (!a || !b) return null;
        const x1 = a.x + w;
        const y1 = a.y + h / 2;
        const x2 = b.x;
        const y2 = b.y + h / 2;
        const c = Math.max(12, Math.abs(x2 - x1) * 0.5);
        return <path key={e.id} d={`M${x1},${y1} C${x1 + c},${y1} ${x2 - c},${y2} ${x2},${y2}`} fill="none" stroke="#4a5470" strokeWidth={1.2} />;
      })}
      {workflow.nodes.map((n) => {
        const p = pos.get(n.id)!;
        const def = getNodeDefinition(n.type);
        const color = def ? categoryMeta(def.category).color : '#666';
        return (
          <g key={n.id}>
            <rect x={p.x} y={p.y} width={w} height={h} rx={Math.max(2, 10 * scale)} fill="#222938" stroke="#3a4459" strokeWidth={0.8} />
            <rect x={p.x} y={p.y + h * 0.2} width={Math.max(1.5, 3 * scale * 1.5)} height={h * 0.6} rx={1} fill={color} />
            <rect x={p.x + w * 0.16} y={p.y + h * 0.36} width={w * 0.55} height={Math.max(1.5, h * 0.14)} rx={1} fill="#4a5470" />
          </g>
        );
      })}
    </svg>
  );
}
