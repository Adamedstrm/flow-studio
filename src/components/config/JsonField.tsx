import { WandSparkles } from 'lucide-react';
import { checkJsonField } from '../../engine/validation';
import { ExpressionInput } from './ExpressionInput';
import { useFieldContext } from './fieldContext';

export function JsonField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const { groups } = useFieldContext();
  const problem = checkJsonField(value);
  let canFormat = false;
  try {
    JSON.parse(value);
    canFormat = true;
  } catch {
    canFormat = false;
  }
  const lines = value.split('\n').length;
  return (
    <div>
      <ExpressionInput value={value} onChange={onChange} multiline mono rows={Math.min(14, Math.max(4, lines + 1))} groups={groups} ariaLabel={label} invalid={!!problem} showPreview={false} />
      <div className="mt-1 flex items-center justify-between text-[11.5px]">
        <span className={problem ? 'text-bad' : 'text-faint'}>{problem ? `Invalid JSON: ${problem}` : 'Valid JSON'}</span>
        <button type="button" disabled={!canFormat} onClick={() => onChange(JSON.stringify(JSON.parse(value), null, 2))} className="flex items-center gap-1 rounded px-1 text-muted hover:text-fg disabled:opacity-30">
          <WandSparkles size={12} /> Format
        </button>
      </div>
    </div>
  );
}
