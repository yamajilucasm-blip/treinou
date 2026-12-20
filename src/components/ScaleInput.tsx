// Escolha de 1 a 5 com botões grandes (fácil de tocar com uma mão).
export default function ScaleInput({
  label,
  hint,
  value,
  onChange,
  lowLabel = 'Baixo',
  highLabel = 'Alto',
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  lowLabel?: string;
  highLabel?: string;
}) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <span className="font-medium">{label}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </div>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            className={`min-h-12 rounded-xl border text-lg font-semibold transition ${
              value === n ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app text-zinc-200'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}
