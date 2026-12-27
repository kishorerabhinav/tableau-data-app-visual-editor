import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';

interface FieldProps {
  label: string;
  value: string;
  onCommit(value: string): void;
  placeholder?: string;
  disabled?: boolean;
}

/** Commits on blur or Enter, so one edit is one undo step. */
export function TextField({ label, value, onCommit, placeholder, disabled, multiline }: FieldProps & { multiline?: boolean }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const props = {
    value: draft, placeholder, disabled,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: () => { if (draft !== value) onCommit(draft); },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLElement).blur(); } },
  };
  return <label className="field"><span>{label}</span>{multiline ? <textarea rows={3} {...props} /> : <input {...props} />}</label>;
}

export function SelectField({ label, value, options, onCommit }: FieldProps & { options: string[] }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onCommit(e.target.value)}>
        <option value="">App default</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

const hex = (v: string) => {
  if (/^#[\da-f]{6}$/i.test(v)) return v;
  const m = /rgba?\((\d+), (\d+), (\d+)/.exec(v);
  return m ? '#' + m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('') : '#000000';
};

export function ColorField({ label, value, placeholder, onCommit }: FieldProps) {
  const ref = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  // React's onChange fires on every drag of the picker; the native change event fires once.
  useEffect(() => {
    const el = ref.current!;
    const handler = () => commit.current(el.value);
    el.addEventListener('change', handler);
    return () => el.removeEventListener('change', handler);
  }, []);
  useEffect(() => { ref.current!.value = hex(value || placeholder || ''); }, [value, placeholder]);
  return (
    <label className="field">
      <span>{label}</span>
      <span className="pair">
        <input type="color" ref={ref} />
        <button disabled={!value} onClick={() => onCommit('')}>Reset</button>
      </span>
    </label>
  );
}

export function SliderField({ label, value, placeholder, max, onCommit }: FieldProps & { max: number }) {
  const current = parseFloat(value || placeholder || '0') || 0;
  const [draft, setDraft] = useState(current);
  useEffect(() => setDraft(current), [current]);
  const commit = () => { if (draft !== current) onCommit(`${draft}px`); };
  return (
    <label className="field">
      <span>{label}</span>
      <span className="pair">
        <input type="range" min={0} max={max} value={draft} onChange={(e) => setDraft(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} />
        <output>{Math.round(draft)}px</output>
        <button disabled={!value} onClick={() => onCommit('')} title="Reset to app default">×</button>
      </span>
    </label>
  );
}
