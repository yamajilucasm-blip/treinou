import { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/States';
import Sheet from '../../components/Sheet';
import { todayISO } from '../../lib/dates';
import { dayTargets, type Macros } from '../../domain/nutrition';
import { fetchRecentWorkouts } from '../training/trainingRepo';
import MetasCard from './MetasCard';
import MealCapture from './MealCapture';
import MealEditSheet from './MealEditSheet';
import SupplementsCard from './SupplementsCard';
import {
  addWater,
  getLatestTargets,
  listMealsOn,
  sumWaterOn,
  MEAL_TYPES,
  type MealRow,
} from './nutritionRepo';

export default function ComidaPage() {
  const [today] = useState(todayISO());
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [meals, setMeals] = useState<MealRow[]>([]);
  const [waterMl, setWaterMl] = useState(0);
  const [waterGoal, setWaterGoal] = useState(3000);
  const [sheet, setSheet] = useState<null | 'foto' | 'refeicao'>(null);
  const [editMeal, setEditMeal] = useState<MealRow | null>(null);
  const [metasKey, setMetasKey] = useState(0);

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const [m, water, targets, workouts] = await Promise.all([
        listMealsOn(today),
        sumWaterOn(today),
        getLatestTargets(),
        fetchRecentWorkouts(today),
      ]);
      const workoutsToday = workouts.filter((w) => w.workout_date === today).length;
      const base: Macros = targets ?? { kcal: 2000, protein_g: 176, carb_g: 200, fat_g: 60, water_ml: 3000 };
      setMeals(m);
      setWaterMl(water);
      setWaterGoal(dayTargets(base, { workoutsToday, heavyToday: false }).water_ml);
      setState('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro desconhecido');
      setState('error');
    }
  }, [today]);

  useEffect(() => {
    load();
  }, [load]);

  const totals = meals.reduce(
    (acc, m) => ({
      kcal: acc.kcal + Number(m.total_kcal),
      protein_g: acc.protein_g + Number(m.total_protein_g),
      carb_g: acc.carb_g + Number(m.total_carb_g),
      fat_g: acc.fat_g + Number(m.total_fat_g),
    }),
    { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 },
  );

  async function drink(ml: number) {
    try {
      await addWater(ml);
      setWaterMl((v) => v + ml);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não salvou a água.');
    }
  }

  const waterPct = Math.min(100, Math.round((waterMl / Math.max(1, waterGoal)) * 100));

  return (
    <>
      <PageHeader title="Comida" subtitle="Foto ou texto da refeição, metas, água e suplementos" />
      <div className="space-y-4 px-5 pt-2">
        {state === 'loading' && <LoadingState label="Carregando sua alimentação…" />}
        {state === 'error' && <ErrorState message={error} onRetry={load} />}

        {state === 'ready' && (
          <>
            <button className="btn-primary w-full" onClick={() => setSheet('foto')}>
              Registrar refeição (foto ou texto)
            </button>

            <MetasCard key={metasKey} totals={totals} />

            <section className="card space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Água</h2>
                <span className="tabular-nums text-sm text-muted">
                  {(waterMl / 1000).toFixed(2).replace('.', ',')} / {(waterGoal / 1000).toFixed(1).replace('.', ',')} L
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Água" aria-valuenow={waterPct} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${waterPct}%` }} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button className="btn-ghost" onClick={() => drink(250)}>+250 ml</button>
                <button className="btn-ghost" onClick={() => drink(500)}>+500 ml</button>
              </div>
            </section>

            <SupplementsCard today={today} />

            <section className="space-y-2">
              <h2 className="px-1 font-semibold">Refeições de hoje</h2>
              {meals.length === 0 && <EmptyState title="Nenhuma refeição ainda">Toque em “Foto do prato”.</EmptyState>}
              {meals.map((m) => (
                <button key={m.id} className="card flex w-full items-center justify-between text-left" onClick={() => setEditMeal(m)}>
                  <div>
                    <p className="font-semibold">{MEAL_TYPES.find((t) => t.value === m.meal_type)?.label}</p>
                    <p className="text-sm text-muted">
                      {Math.round(Number(m.total_kcal))} kcal · P {Math.round(Number(m.total_protein_g))}g · C {Math.round(Number(m.total_carb_g))}g · G {Math.round(Number(m.total_fat_g))}g
                    </p>
                  </div>
                  <span className="text-sm text-accent">Ajustar</span>
                </button>
              ))}
            </section>
          </>
        )}
      </div>

      <Sheet open={sheet === 'foto'} onClose={() => setSheet(null)} title="Registrar refeição">
        <MealCapture
          date={today}
          onSaved={() => {
            setSheet(null);
            load();
            setMetasKey((k) => k + 1);
          }}
        />
      </Sheet>

      <Sheet open={!!editMeal} onClose={() => setEditMeal(null)} title="Ajustar refeição">
        {editMeal && (
          <MealEditSheet
            meal={editMeal}
            onChanged={() => {
              setEditMeal(null);
              load();
            }}
          />
        )}
      </Sheet>
    </>
  );
}
