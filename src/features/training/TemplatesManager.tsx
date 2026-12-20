import { useState } from 'react';
import { createTemplate, deleteTemplate, type WorkoutTemplate } from './trainingRepo';

interface Row {
  name: string;
  target_sets: string;
  target_reps: string;
  target_weight: string;
}

const EMPTY_ROW: Row = { name: '', target_sets: '3', target_reps: '10', target_weight: '' };

// Cadastro da ficha de academia (ex.: Treino A, B, C) com exercícios, séries e reps alvo.
export default function TemplatesManager({
  templates,
  onChange,
}: {
  templates: WorkoutTemplate[];
  onChange: () => void;
}) {
  const [name, setName] = useState('');
  const [rows, setRows] = useState<Row[]>([EMPTY_ROW]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (i: number, k: keyof Row, v: string) =>
    setRows((r) => r.map((row, j) => (j === i ? { ...row, [k]: v } : row)));

  async function save() {
    setSaving(true);
    setError('');
    try {
      if (!name.trim()) throw new Error('Dê um nome para a ficha (ex.: Treino A).');
      const exercises = rows
        .filter((r) => r.name.trim())
        .map((r, i) => ({
          name: r.name.trim(),
          target_sets: Math.max(1, Math.min(20, Number(r.target_sets) || 3)),
          target_reps: r.target_reps.trim() || '10',
          target_weight_kg: r.target_weight.trim() === '' ? null : Number(r.target_weight.replace(',', '.')),
          sort_order: i,
        }));
      await createTemplate(name.trim(), exercises);
      setName('');
      setRows([EMPTY_ROW]);
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não salvou.');
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!confirm('Apagar esta ficha? Os treinos já registrados continuam salvos.')) return;
    await deleteTemplate(id);
    onChange();
  }

  return (
    <div className="space-y-4">
      {templates.map((t) => (
        <div key={t.id} className="card">
          <div className="flex items-center justify-between">
            <p className="font-semibold">{t.name}</p>
            <button className="text-sm text-danger" onClick={() => remove(t.id)}>Apagar</button>
          </div>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            {t.exercises.map((e) => (
              <li key={e.id}>{e.name} — {e.target_sets}×{e.target_reps}{e.target_weight_kg != null ? ` · ${e.target_weight_kg} kg` : ''}</li>
            ))}
          </ul>
        </div>
      ))}

      <div className="card space-y-3">
        <p className="font-semibold">Nova ficha</p>
        <input className="field" placeholder="Nome (ex.: Treino A)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome da ficha" />
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_3.5rem_3.5rem_4.5rem] gap-2">
            <input className="field px-3" placeholder="Exercício" aria-label={`Exercício ${i + 1}`} value={r.name} onChange={(e) => update(i, 'name', e.target.value)} />
            <input className="field px-2" inputMode="numeric" aria-label="Séries" value={r.target_sets} onChange={(e) => update(i, 'target_sets', e.target.value)} />
            <input className="field px-2" aria-label="Repetições" placeholder="reps" value={r.target_reps} onChange={(e) => update(i, 'target_reps', e.target.value)} />
            <input className="field px-2" inputMode="decimal" aria-label="Peso alvo em kg" placeholder="kg" value={r.target_weight} onChange={(e) => update(i, 'target_weight', e.target.value)} />
          </div>
        ))}
        <p className="text-xs text-muted">Séries · repetições · peso alvo (kg, opcional)</p>
        <button className="btn-ghost w-full" onClick={() => setRows((r) => [...r, EMPTY_ROW])}>
          + Exercício
        </button>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary w-full" onClick={save} disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar ficha'}
        </button>
      </div>
    </div>
  );
}
