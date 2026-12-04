import { useId } from 'react';
import type { ConfigField, ConfigValue, KeyValueRow } from '../../types/workflow';
import { group } from '../../lib/config';
import { ConditionsField } from './ConditionsField';
import { ExpressionInput } from './ExpressionInput';
import { JsonField } from './JsonField';
import { KeyValueField } from './KeyValueField';
import { Toggle } from './Toggle';
import { useFieldContext } from './fieldContext';

interface FieldRendererProps {
  field: ConfigField;
  value: ConfigValue | undefined;
  onChange: (value: ConfigValue, coalesce?: boolean) => void;
  error?: string;
}

export function FieldRenderer({ field, value, onChange, error }: FieldRendererProps) {
  const id = useId();
  const { groups, scope } = useFieldContext();

  if (field.type === 'boolean') {
    return (
      <div className="flex items-center justify-between gap-3 py-0.5">
        <label htmlFor={id} className="text-[12.5px] text-fg">
          {field.label}
          {field.help && <span className="mt-0.5 block text-[11.5px] text-faint">{field.help}</span>}
        </label>
        <Toggle id={id} checked={value !== false} onChange={(v) => onChange(v)} label={field.label} />
      </div>
    );
  }

  let control: React.ReactNode;
  switch (field.type) {
    case 'text':
      control = <input id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value, true)} placeholder={field.placeholder} className="field-input" aria-invalid={!!error} />;
      break;
    case 'expression':
    case 'textarea':
      control = (
        <ExpressionInput
          id={id}
          value={typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value)}
          onChange={(v) => onChange(v, true)}
          placeholder={field.placeholder}
          multiline={field.type === 'textarea'}
          groups={groups}
          scope={scope}
          ariaLabel={field.label}
          invalid={!!error}
        />
      );
      break;
    case 'number':
      control = (
        <input
          id={id}
          type="number"
          value={typeof value === 'number' && Number.isFinite(value) ? value : ''}
          min={field.min}
          max={field.max}
          step={field.step ?? 1}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value), true)}
          className="field-input tabular-nums"
          aria-invalid={!!error}
        />
      );
      break;
    case 'select':
      control = (
        <select id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} className="field-input">
          {field.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
      break;
    case 'json':
      control = <JsonField value={typeof value === 'string' ? value : JSON.stringify(value ?? {}, null, 2)} onChange={(v) => onChange(v, true)} label={field.label} />;
      break;
    case 'keyValue':
      control = <KeyValueField field={field} value={Array.isArray(value) ? (value as KeyValueRow[]) : []} onChange={(rows) => onChange(rows, true)} />;
      break;
    case 'conditions':
      control = <ConditionsField value={group(value)} onChange={(g) => onChange(g, true)} perItem={field.resolve === false && field.help?.includes('item')} />;
      break;
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between text-[12.5px] font-medium text-fg">
        <span>
          {field.label}
          {field.required && <span className="ml-0.5 text-faint" aria-hidden="true">*</span>}
        </span>
      </label>
      {control}
      {error ? <p className="mt-1 text-[11.5px] text-bad">{error}</p> : field.help ? <p className="mt-1 text-[11.5px] text-faint">{field.help}</p> : null}
    </div>
  );
}
