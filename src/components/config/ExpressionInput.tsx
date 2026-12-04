import { useMemo, useRef } from 'react';
import { hasExpression, resolveTemplate, stringify, type ExpressionScope } from '../../engine/expressions';
import type { VariableGroup } from '../../lib/variables';
import { VariablePicker } from './VariablePicker';

interface ExpressionInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  groups: VariableGroup[];
  scope?: ExpressionScope | null;
  ariaLabel?: string;
  mono?: boolean;
  rows?: number;
  invalid?: boolean;
  showPreview?: boolean;
  id?: string;
}

/** Text input that understands {{expressions}}: variable picker plus a live preview from the last run. */
export function ExpressionInput({ value, onChange, placeholder, multiline, groups, scope, ariaLabel, mono, rows = 4, invalid, showPreview = true, id }: ExpressionInputProps) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const isExpr = hasExpression(value);

  const insert = (expression: string) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + expression + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el?.focus();
      const caret = start + expression.length;
      el?.setSelectionRange(caret, caret);
    });
  };

  const preview = useMemo(() => {
    if (!showPreview || !isExpr || !scope) return null;
    try {
      const v = resolveTemplate(value, scope);
      return { ok: true, text: v === null ? 'empty' : typeof v === 'string' ? v : stringify(v) };
    } catch (err) {
      return { ok: false, text: (err as Error).message };
    }
  }, [value, scope, isExpr, showPreview]);

  const className = `field-input ${mono || isExpr ? 'field-mono' : ''}`;
  return (
    <div>
      <div className="flex items-start gap-1.5">
        {multiline ? (
          <textarea id={id} ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={rows} className={`${className} resize-y`} aria-label={ariaLabel} aria-invalid={invalid} spellCheck={!isExpr} />
        ) : (
          <input id={id} ref={ref} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={className} aria-label={ariaLabel} aria-invalid={invalid} spellCheck={false} />
        )}
        <VariablePicker groups={groups} onPick={insert} />
      </div>
      {preview && (
        <p className={`mt-1 truncate font-mono text-[11px] ${preview.ok ? 'text-faint' : 'text-bad'}`} title={preview.text}>
          <span className="text-muted">{preview.ok ? 'Last run: ' : 'Error: '}</span>
          {preview.text}
        </p>
      )}
    </div>
  );
}
