import { useEffect, useState } from 'react';
import { calculateTargets, dayTargets, ageOn, type Macros } from '../../domain/nutrition';
import { getOrCreateProfile } from '../profile/profileRepo';
import { getWeeklyPlan } from '../training/trainingRepo';
import { getLatestTargets, saveTargets } from './nutritionRepo';
import { supabase } from '../../lib/supabase';
import { todayISO } from '../../lib/dates';
import { LoadingState, ErrorState } from '../../components/States';
import { DEFAULT_BODY } from '../profile/profileSeed';

type Totals = { kcal: number; protein_g: number; carb_g: number; fat_g: number };

// Metas do dia calculadas pelo app (Mifflin-St Jeor + fator de atividade). Mostra a conta
// e permite sobrescrever manualmente.
export default function MetasCard({ totals }: { totals: Totals }) {
  const [targets, setTargets] = useState<Macros | null>(null);
  const [source, setSource] = useState<string>('');
  const [breakdown, setBreakdown] = useState<ReturnType<typeof calculateTargets> | null>(null);
  const [workouts, setWorkouts] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [showConta, setShowConta] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Macros | null>(null);

  async function load() {
    setState('loading');
    setError('');
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error('Sessão expirada.');
      const [profile, plan, latest] = await Promise.all([
        getOrCreateProfile(data.user.id),
        getWeeklyPlan(),
        getLatestTargets(),
      ]);
      const perWeek = plan.length || 3;
      setWorkouts(perWeek);
      const today = todayISO();
      const computed = calculateTargets({
        sex: profile.sex ?? 'masculino',
        weightKg: profile.weight_kg ?? DEFAULT_BODY.weightKg,
        heightCm: profile.height_cm ?? DEFAULT_BODY.heightCm,
        ageYears: ageOn(profile.birth_date ?? DEFAULT_BODY.birthDate, today),
        workoutsPerWeek: perWeek,
      });
      setBreakdown(computed);
      setTargets(latest ?? computed);
      setSource(latest?.source ?? 'calculado');
      setState('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro desconhecido');
      setState('error');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function recalcular() {
    if (!breakdown) return;
    const t = { kcal: breakdown.kcal, protein_g: breakdown.protein_g, carb_g: breakdown.carb_g, fat_g: breakdown.fat_g, water_ml: breakdown.water_ml, source: 'calculado' as const };
    await saveTargets(t);
    setTargets(t);
    setSource('calculado');
  }

  async function salvarManual() {
    if (!draft) return;
    await saveTargets({ ...draft, source: 'manual' });
    setTargets(draft);
    setSource('manual');
    setEditing(false);
  }

  if (state === 'loading') return <LoadingState label="Calculando metas…" />;
  if (state === 'error') return <ErrorState message={error} onRetry={load} />;
  if (!targets) return null;

  const day = dayTargets(targets, { workoutsToday: 0, heavyToday: false });
  const rows: { label: string; value: number; goal: number; unit: string }[] = [
    { label: 'Calorias', value: totals.kcal, goal: day.kcal, unit: 'kcal' },
    { label: 'Proteína', value: totals.protein_g, goal: day.protein_g, unit: 'g' },
    { label: 'Carboidrato', value: totals.carb_g, goal: day.carb_g, unit: 'g' },
    { label: 'Gordura', value: totals.fat_g, goal: day.fat_g, unit: 'g' },
  ];

  return (
    <section className="card space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Metas de hoje</h2>
        <span className="text-xs text-muted">{source === 'manual' ? 'ajustadas por você' : 'calculadas pelo app'}</span>
      </div>

      {rows.map((r) => {
        const pct = Math.min(100, Math.round((r.value / Math.max(1, r.goal)) * 100));
        return (
          <div key={r.label}>
            <div className="mb-1 flex justify-between text-sm">
              <span>{r.label}</span>
              <span className="tabular-nums text-muted">
                <span className="text-zinc-100">{Math.round(r.value)}</span> / {r.goal} {r.unit}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-label={r.label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}

      <div className="flex gap-2">
        <button className="btn-ghost flex-1 text-sm" onClick={() => setShowConta((v) => !v)}>
          {showConta ? 'Esconder conta' : 'Ver conta'}
        </button>
        <button className="btn-ghost flex-1 text-sm" onClick={() => { setDraft(targets); setEditing((v) => !v); }}>
          Editar metas
        </button>
      </div>

      {showConta && breakdown && (
        <div className="rounded-xl bg-app p-3 text-sm text-muted">
          <p>TMB (Mifflin-St Jeor): <span className="text-zinc-200">{breakdown.bmr} kcal</span></p>
          <p>Fator de atividade ({workouts} treinos/semana): <span className="text-zinc-200">×{breakdown.activityFactor}</span></p>
          <p>Gasto total: <span className="text-zinc-200">{breakdown.tdee} kcal</span></p>
          <p>Déficit moderado de 15%: <span className="text-zinc-200">−{breakdown.deficitKcal} kcal</span></p>
          <p>Proteína 2 g/kg · gordura 25% das kcal · carboidrato: o restante</p>
          <p>Água: 35 ml/kg (+500 ml por treino)</p>
          <button className="btn-ghost mt-3 w-full text-sm" onClick={recalcular}>Recalcular com meus dados</button>
        </div>
      )}

      {editing && draft && (
        <div className="space-y-2">
          {(['kcal', 'protein_g', 'carb_g', 'fat_g', 'water_ml'] as const).map((k) => (
            <div key={k} className="grid grid-cols-[1fr_6rem] items-center gap-2 text-sm">
              <label htmlFor={`m-${k}`} className="text-muted">{k}</label>
              <input
                id={`m-${k}`}
                type="number"
                className="field min-h-10 px-3"
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })}
              />
            </div>
          ))}
          <button className="btn-primary w-full" onClick={salvarManual}>Salvar metas manuais</button>
        </div>
      )}
    </section>
  );
}
