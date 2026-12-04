import { Check, Copy } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { JsonValue } from '../../types/workflow';

const MAX_CHARS = 20_000;

/** Pretty JSON with light syntax colouring. Rendered as text nodes only: never as HTML. */
export function JsonView({ value, className = '', maxHeight = 260 }: { value: JsonValue | undefined; className?: string; maxHeight?: number }) {
  const [copied, setCopied] = useState(false);
  const text = useMemo(() => {
    const t = value === undefined ? '—' : JSON.stringify(value, null, 2);
    return t.length > MAX_CHARS ? `${t.slice(0, MAX_CHARS)}\n… (truncated)` : t;
  }, [value]);
  const tokens = useMemo(() => colourise(text), [text]);
  return (
    <div className={`group relative rounded-lg border border-line bg-canvas ${className}`}>
      <button
        type="button"
        className="absolute top-1.5 right-1.5 rounded-md p-1 text-faint opacity-0 transition-opacity group-hover:opacity-100 hover:bg-raised hover:text-fg focus:opacity-100"
        aria-label="Copy JSON"
        title="Copy JSON"
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          });
        }}
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
      <pre className="overflow-auto p-3 font-mono text-[11.5px] leading-[1.6] text-muted" style={{ maxHeight }}>
        {tokens}
      </pre>
    </div>
  );
}

function colourise(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] && m[2]) out.push(<span key={i++} className="text-[#c4cdfc]">{m[1]}</span>, m[2]);
    else if (m[1]) out.push(<span key={i++} className="text-[#7ee0c3]">{m[1]}</span>);
    else if (m[3]) out.push(<span key={i++} className="text-[#f9b97c]">{m[3]}</span>);
    else if (m[4]) out.push(<span key={i++} className="text-[#f6a5c9]">{m[4]}</span>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
