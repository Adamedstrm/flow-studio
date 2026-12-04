import { categoryMeta, getNodeDefinition } from '../../nodes/registry';
import type { NodeType } from '../../types/workflow';

/** Category-coloured icon tile for a node type. */
export function NodeIcon({ type, size = 30 }: { type: NodeType; size?: number }) {
  const def = getNodeDefinition(type);
  if (!def) return null;
  const color = categoryMeta(def.category).color;
  const Icon = def.icon;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-lg"
      style={{ width: size, height: size, color, background: `color-mix(in oklab, ${color} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 28%, transparent)` }}
    >
      <Icon size={Math.round(size * 0.52)} strokeWidth={2} />
    </span>
  );
}
