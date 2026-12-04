import { Plus, Trash2 } from 'lucide-react';
import { OPERATORS, isUnary } from '../../engine/conditions';
import type { ConditionGroup, ConditionOperator } from '../../types/workflow';
import { uid } from '../../lib/ids';
import { ExpressionInput } from './ExpressionInput';
import { useFieldContext } from './fieldContext';

export function ConditionsField({ value, onChange, perItem }: { value: ConditionGroup; onChange: (g: ConditionGroup) => void; perItem?: boolean }) {
  const { groups, itemGroups, scope } = useFieldContext();
  const pickerGroups = perItem ? [...itemGroups, ...groups] : groups;
  const update = (id: string, patch: Partial<ConditionGroup['conditions'][number]>) => onChange({ ...value, conditions: value.conditions.map((c) => (c.id === id ? { ...c, ...patch } : c)) });

  return (
    <div className="space-y-2">
      <div className="inline-flex rounded-lg border border-line bg-canvas p-0.5 text-[12px]" role="radiogroup" aria-label="How conditions combine">
        {(['and', 'or'] as const).map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value.combinator === c}
            onClick={() => onChange({ ...value, combinator: c })}
            className={`rounded-md px-2.5 py-1 transition-colors ${value.combinator === c ? 'bg-raised font-medium text-fg' : 'text-muted hover:text-fg'}`}
          >
            {c === 'and' ? 'All must match (AND)' : 'Any can match (OR)'}
          </button>
        ))}
      </div>
      {value.conditions.map((c, i) => (
        <div key={c.id} className="relative rounded-lg border border-line bg-app p-2">
          {i > 0 && <span className="absolute -top-2.5 left-3 rounded bg-panel px-1.5 text-[10.5px] font-semibold text-cat-logic">{value.combinator.toUpperCase()}</span>}
          <div className="space-y-1.5">
            <ExpressionInput value={c.left} onChange={(v) => update(c.id, { left: v })} placeholder={perItem ? '{{item.status}}' : '{{trigger.order.total}}'} groups={pickerGroups} scope={perItem ? null : scope} ariaLabel={`Condition ${i + 1} value`} />
            <div className="flex gap-1.5">
              <select value={c.operator} onChange={(e) => update(c.id, { operator: e.target.value as ConditionOperator })} className="field-input !w-auto flex-1" aria-label={`Condition ${i + 1} operator`}>
                {OPERATORS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={() => onChange({ ...value, conditions: value.conditions.filter((x) => x.id !== c.id) })} className="flex h-[32px] w-8 shrink-0 items-center justify-center rounded-md text-faint hover:bg-bad/10 hover:text-bad" aria-label={`Remove condition ${i + 1}`}>
                <Trash2 size={13} />
              </button>
            </div>
            {!isUnary(c.operator) && <ExpressionInput value={c.right} onChange={(v) => update(c.id, { right: v })} placeholder="5000" groups={pickerGroups} scope={perItem ? null : scope} ariaLabel={`Condition ${i + 1} compare to`} />}
          </div>
        </div>
      ))}
      <button type="button" onClick={() => onChange({ ...value, conditions: [...value.conditions, { id: uid('c_'), left: '', operator: 'equals', right: '' }] })} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[12.5px] text-brand hover:bg-brand/10">
        <Plus size={13} /> Add condition
      </button>
    </div>
  );
}
