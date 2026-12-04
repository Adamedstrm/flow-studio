import { Plus, Trash2 } from 'lucide-react';
import type { KeyValueField as KeyValueFieldDef, KeyValueRow } from '../../types/workflow';
import { uid } from '../../lib/ids';
import { ExpressionInput } from './ExpressionInput';
import { useFieldContext } from './fieldContext';

export function KeyValueField({ field, value, onChange }: { field: KeyValueFieldDef; value: KeyValueRow[]; onChange: (rows: KeyValueRow[]) => void }) {
  const { groups, scope } = useFieldContext();
  const update = (id: string, patch: Partial<KeyValueRow>) => onChange(value.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_28px] gap-x-1.5 px-0.5 text-[11px] text-faint">
          <span>{field.keyLabel ?? 'Key'}</span>
          <span>{field.valueLabel ?? 'Value'}</span>
        </div>
      )}
      {value.map((row) => (
        <div key={row.id} className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_28px] items-start gap-1.5">
          <input value={row.key} onChange={(e) => update(row.id, { key: e.target.value })} placeholder={field.keyPlaceholder ?? 'key'} className="field-input" aria-label={field.keyLabel ?? 'Key'} />
          <ExpressionInput value={row.value} onChange={(v) => update(row.id, { value: v })} placeholder={field.valuePlaceholder ?? 'value'} groups={groups} scope={scope} ariaLabel={field.valueLabel ?? 'Value'} />
          <button type="button" onClick={() => onChange(value.filter((r) => r.id !== row.id))} className="mt-0.5 flex h-[30px] w-7 items-center justify-center rounded-md text-faint hover:bg-bad/10 hover:text-bad" aria-label="Remove row">
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, { id: uid('kv_'), key: '', value: '' }])} className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[12.5px] text-brand hover:bg-brand/10">
        <Plus size={13} /> Add {(field.keyLabel ?? 'row').toLowerCase()}
      </button>
    </div>
  );
}
