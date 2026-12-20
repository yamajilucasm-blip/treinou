import { useEffect, useState } from 'react';
import { ErrorState, LoadingState } from '../../components/States';
import { deleteMeal, listMealItems, replaceMealItems, MEAL_TYPES, type MealItemRow, type MealRow } from './nutritionRepo';

type Editable = Omit<MealItemRow, 'id' | 'meal_id'>;

const EMPTY: Editable = { name: '', portion: '', kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 };

// Ajustar uma refeição: troque nome, porção e valores de cada alimento.
export default function MealEditSheet({ meal, onChanged }: { meal: MealRow; onChanged: () => void }) {
  const [items, setItems] = useState<Editable[] | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listMealItems(meal.id)
      .then((rows) => setItems(rows.map(({ id: _id, meal_id: _m, ...r }) => r)))
      .catch((e) => setError(e.message));
  }, [meal.id]);

  const update = (i: number, k: keyof Editable, v: string) =>
    setItems((list) => list && list.map((it, j) => (j === i ? { ...it, [k]: k === 'name' || k === 'portion' ? v : Number(v.replace(',', '.')) || 0 } : it)));

  async function save() {
    if (!items) return;
    setSaving(true);
    setError('');
    try {
      await replaceMealItems(meal.id, items);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não salvou.');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!confirm('Apagar esta refeição?')) return;
    await deleteMeal(meal.id);
    onChanged();
  }

  if (error && !items) return <ErrorState message={error} />;
  if (!items) return <LoadingState label="Carregando refeição…" />;

  const label = MEAL_TYPES.find((m) => m.value === meal.meal_type)?.label ?? meal.meal_type;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{label} · confiança da IA: {meal.confidence ?? 'ajustada por você'}</p>

      {items.map((it, i) => (
        <div key={i} className="rounded-xl border border-line p-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input aria-label="Alimento" className="field min-h-10 px-3" value={it.name} onChange={(e) => update(i, 'name', e.target.value)} />
            <input aria-label="Porção" className="field min-h-10 px-3" value={it.portion} onChange={(e) => update(i, 'portion', e.target.value)} />
          </div>
          <div className="grid grid-cols-4 gap-2 text-xs text-muted">
            <label>kcal<input inputMode="decimal" className="field mt-1 min-h-10 px-2" value={it.kcal} onChange={(e) => update(i, 'kcal', e.target.value)} /></label>
            <label>Prot<input inputMode="decimal" className="field mt-1 min-h-10 px-2" value={it.protein_g} onChange={(e) => update(i, 'protein_g', e.target.value)} /></label>
            <label>Carb<input inputMode="decimal" className="field mt-1 min-h-10 px-2" value={it.carb_g} onChange={(e) => update(i, 'carb_g', e.target.value)} /></label>
            <label>Gord<input inputMode="decimal" className="field mt-1 min-h-10 px-2" value={it.fat_g} onChange={(e) => update(i, 'fat_g', e.target.value)} /></label>
          </div>
          <button className="text-sm text-danger" onClick={() => setItems(items.filter((_, j) => j !== i))}>Remover item</button>
        </div>
      ))}

      <button className="btn-ghost w-full" onClick={() => setItems([...items, { ...EMPTY }])}>+ Adicionar alimento</button>

      {error && <p className="text-sm text-danger">{error}</p>}
      <button className="btn-primary w-full" onClick={save} disabled={saving}>{saving ? 'Salvando…' : 'Salvar ajustes'}</button>
      <button className="w-full py-2 text-sm text-danger" onClick={remove}>Apagar refeição</button>
    </div>
  );
}
