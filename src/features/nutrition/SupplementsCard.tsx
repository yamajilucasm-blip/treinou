import { useCallback, useEffect, useState } from 'react';
import { ErrorState, LoadingState } from '../../components/States';
import {
  addSupplement,
  listSupplements,
  removeSupplement,
  setSupplementTaken,
  supplementStreak,
  takenSupplementIds,
  type SupplementRow,
} from './nutritionRepo';

// Seu ponto de partida. Edite, adicione ou remova quando quiser.
const SEED: Omit<SupplementRow, 'id' | 'active'>[] = [
  { name: 'Creatina', dose: '5 g', schedule: 'qualquer hora, todo dia', remind_at: '09:00' },
  { name: 'Cafeína / pré-treino', dose: 'conforme rótulo', schedule: 'antes do treino', remind_at: null },
  { name: 'Ômega 3', dose: 'conforme rótulo', schedule: 'com o almoço', remind_at: '12:30' },
  { name: 'Cúrcuma', dose: 'conforme rótulo', schedule: 'com o jantar', remind_at: '20:00' },
  { name: 'Coenzima Q10', dose: 'conforme rótulo', schedule: 'com o almoço', remind_at: '12:30' },
];

// Checklist diário de suplementos + sequência de dias completos.
export default function SupplementsCard({ today }: { today: string }) {
  const [list, setList] = useState<SupplementRow[] | null>(null);
  const [taken, setTaken] = useState<string[]>([]);
  const [streak, setStreak] = useState(0);
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');
  const [newDose, setNewDose] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      let items = await listSupplements();
      if (items.length === 0) {
        for (const s of SEED) await addSupplement(s);
        items = await listSupplements();
      }
      const t = await takenSupplementIds(today);
      setList(items);
      setTaken(t);
      setStreak(await supplementStreak(today, items.map((i) => i.id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar suplementos.');
    }
  }, [today]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggle(id: string) {
    const on = !taken.includes(id);
    setTaken((t) => (on ? [...t, id] : t.filter((x) => x !== id)));
    try {
      await setSupplementTaken(id, today, on);
      if (list) setStreak(await supplementStreak(today, list.map((i) => i.id)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não salvou.');
      load();
    }
  }

  async function add() {
    if (!newName.trim()) return;
    await addSupplement({ name: newName.trim(), dose: newDose.trim(), schedule: '', remind_at: null });
    setNewName('');
    setNewDose('');
    load();
  }

  async function remove(id: string) {
    if (!confirm('Remover este suplemento da lista?')) return;
    await removeSupplement(id);
    load();
  }

  if (error && !list) return <ErrorState message={error} onRetry={load} />;
  if (!list) return <LoadingState label="Carregando suplementos…" />;

  const done = list.filter((s) => taken.includes(s.id)).length;

  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Suplementos</h2>
        <span className="text-sm text-muted">{done}/{list.length} hoje · {streak} {streak === 1 ? 'dia' : 'dias'} seguidos</span>
      </div>

      <ul className="space-y-2">
        {list.map((s) => {
          const on = taken.includes(s.id);
          return (
            <li key={s.id} className="flex items-center gap-3">
              <button
                role="checkbox"
                aria-checked={on}
                aria-label={`Tomei ${s.name}`}
                onClick={() => toggle(s.id)}
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl border text-xl ${on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app'}`}
              >
                {on ? '✓' : ''}
              </button>
              <div className="min-w-0 flex-1">
                <p className={`font-medium ${on ? 'text-muted line-through' : ''}`}>{s.name}</p>
                <p className="text-xs text-muted">{[s.dose, s.schedule].filter(Boolean).join(' · ')}</p>
              </div>
              <button className="shrink-0 text-xs text-muted" aria-label={`Remover ${s.name}`} onClick={() => remove(s.id)}>remover</button>
            </li>
          );
        })}
      </ul>

      <details className="rounded-xl bg-app p-3">
        <summary className="cursor-pointer text-sm text-accent">+ Adicionar suplemento</summary>
        <div className="mt-3 space-y-2">
          <input className="field min-h-10 px-3" placeholder="Nome" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="Nome do suplemento" />
          <input className="field min-h-10 px-3" placeholder="Dose (ex.: 5 g)" value={newDose} onChange={(e) => setNewDose(e.target.value)} aria-label="Dose" />
          <button className="btn-ghost w-full" onClick={add}>Adicionar</button>
        </div>
      </details>
    </section>
  );
}
