import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../components/States';
import Sheet from '../components/Sheet';
import CheckinForm from '../features/checkin/CheckinForm';
import PainForm from '../features/checkin/PainForm';
import { getOrCreateProfile } from '../features/profile/profileRepo';
import {
  getCheckin,
  getWeeklyPlan,
  fetchRecentWorkouts,
  recentPains,
  toSessionLike,
  type CheckinRow,
  type PainRow,
  type WorkoutRow,
} from '../features/training/trainingRepo';
import { supabase } from '../lib/supabase';
import { formatDateBR, todayISO, weekdayName, weekdayOf } from '../lib/dates';
import { acuteLoad, acwr, acwrZone, chronicLoad, consecutiveTrainingDays } from '../domain/load';
import { computeReadiness, type ReadinessResult } from '../domain/readiness';

interface HojeData {
  today: string;
  checkin: CheckinRow | null;
  readiness: ReadinessResult;
  acwrRatio: number | null;
  acwrZone: ReturnType<typeof acwrZone>;
  consecutiveDays: number;
  workoutsToday: WorkoutRow[];
  planned: string[];
  pains: PainRow[];
}

const SUGGESTION_STYLE: Record<ReadinessResult['suggestion'], string> = {
  'Treinar forte': 'text-ok',
  'Treinar moderado': 'text-accent',
  'Pegar leve': 'text-warn',
  'Descanso ou só mobilidade': 'text-danger',
};

export default function HojePage() {
  const [data, setData] = useState<HojeData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState<null | 'checkin' | 'dor' | 'menu'>(null);

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error('Sessão expirada. Entre de novo.');
      const userId = auth.user.id;
      const today = todayISO();

      const [profile, workouts, checkin, pains, plan] = await Promise.all([
        getOrCreateProfile(userId),
        fetchRecentWorkouts(today),
        getCheckin(today),
        recentPains(today),
        getWeeklyPlan(),
      ]);

      const sessions = toSessionLike(workouts);
      const acute = acuteLoad(sessions, today);
      const chronic = chronicLoad(sessions, today);
      const ratio = acwr(acute, chronic);
      const consecutive = consecutiveTrainingDays(sessions, today);

      const painByRegion: Record<string, number> = {};
      for (const p of pains) {
        painByRegion[p.region] = Math.max(painByRegion[p.region] ?? 0, p.intensity);
      }

      const readiness = computeReadiness({
        sleepHours: checkin?.sleep_hours ?? null,
        sleepQuality: checkin?.sleep_quality ?? null,
        sleepGoalH: profile.sleep_goal_h,
        energy: checkin?.energy ?? null,
        muscleSoreness: checkin?.muscle_soreness ?? null,
        mood: checkin?.mood ?? null,
        stress: checkin?.stress ?? null,
        acwrRatio: ratio,
        consecutiveDays: consecutive,
        painByRegion,
      });

      const weekday = weekdayOf(today);
      setData({
        today,
        checkin,
        readiness,
        acwrRatio: ratio,
        acwrZone: acwrZone(ratio),
        consecutiveDays: consecutive,
        workoutsToday: workouts.filter((w) => w.workout_date === today),
        planned: plan.filter((p) => p.weekday === weekday).map((p) => p.modality),
        pains,
      });
      setState('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro desconhecido');
      setState('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const closeAndReload = () => {
    setSheet(null);
    load();
  };

  return (
    <>
      <PageHeader title="Hoje" subtitle={data ? `${weekdayName(data.today)}, ${formatDateBR(data.today)}` : 'Sua prontidão de hoje'} />

      <div className="space-y-4 px-5 pt-2">
        {state === 'loading' && <LoadingState label="Calculando sua prontidão…" />}
        {state === 'error' && <ErrorState message={error} onRetry={load} />}

        {state === 'ready' && data && (
          <>
            <section className="card">
              <div className="flex items-center gap-5">
                <div
                  className="grid h-24 w-24 shrink-0 place-items-center rounded-full border-4 border-accent/80"
                  aria-label={`Prontidão ${data.readiness.score} de 100`}
                >
                  <div className="text-center">
                    <div className="text-3xl font-black tabular-nums">{data.readiness.score}</div>
                    <div className="text-[10px] text-muted">de 100</div>
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-wide text-muted">Sugestão do dia</p>
                  <p className={`text-xl font-bold ${SUGGESTION_STYLE[data.readiness.suggestion]}`}>
                    {data.readiness.suggestion}
                  </p>
                </div>
              </div>
              <ul className="mt-4 space-y-1 text-sm text-zinc-300">
                {data.readiness.reasons.map((r) => (
                  <li key={r}>• {r}</li>
                ))}
              </ul>
              {data.readiness.avoidImpact && (
                <p className="mt-3 rounded-xl bg-danger/15 p-3 text-sm text-danger">
                  Joelho: evite jiu-jitsu e tênis hoje.
                </p>
              )}
              <p className="mt-4 text-[11px] text-muted">
                Sugestão baseada em heurísticas, não substitui orientação médica.
              </p>
            </section>

            <section className="card">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Check-in da manhã</h2>
                <button className="btn-ghost min-h-10 px-4 text-sm" onClick={() => setSheet('checkin')}>
                  {data.checkin ? 'Editar' : 'Fazer agora'}
                </button>
              </div>
              {data.checkin ? (
                <p className="mt-2 text-sm text-muted">
                  Sono {String(data.checkin.sleep_hours).replace('.', ',')}h · energia {data.checkin.energy}/5 · dor {data.checkin.muscle_soreness}/5
                </p>
              ) : (
                <p className="mt-2 text-sm text-muted">Leva 20 segundos. Sem ele, a sugestão usa só carga e dor.</p>
              )}
            </section>

            <section className="card">
              <h2 className="font-semibold">Carga e descanso</h2>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-muted">Razão aguda/crônica</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {data.acwrRatio === null ? '—' : data.acwrRatio.toFixed(2).replace('.', ',')}
                    <span className="ml-2 text-xs font-normal text-muted">{zoneLabel(data.acwrZone)}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Dias seguidos treinando</dt>
                  <dd className="text-lg font-semibold tabular-nums">{data.consecutiveDays}</dd>
                </div>
              </dl>
              {data.planned.length > 0 && (
                <p className="mt-3 text-sm text-muted">Previsto hoje: <span className="text-zinc-200">{data.planned.join(' + ')}</span></p>
              )}
            </section>

            {data.workoutsToday.length > 0 ? (
              <section className="card">
                <h2 className="font-semibold">Treinos de hoje</h2>
                <ul className="mt-2 space-y-1 text-sm">
                  {data.workoutsToday.map((w) => (
                    <li key={w.id}>{w.modality} · {w.duration_min} min · {w.intensity}</li>
                  ))}
                </ul>
              </section>
            ) : (
              <EmptyState title="Nenhum treino registrado hoje">
                <Link to="/treino" className="text-accent">Registrar treino</Link>
              </EmptyState>
            )}

            {data.pains.length > 0 && (
              <section className="card">
                <h2 className="font-semibold">Dores recentes</h2>
                <ul className="mt-2 space-y-1 text-sm">
                  {data.pains.map((p) => (
                    <li key={p.id} className={p.region.startsWith('joelho') && p.intensity >= 6 ? 'text-danger' : ''}>
                      {p.region}: {p.intensity}/10 {p.note && <span className="text-muted">— {p.note}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      <button
        aria-label="Registro rápido"
        onClick={() => setSheet('menu')}
        className="fixed bottom-24 right-5 z-30 grid h-16 w-16 place-items-center rounded-full bg-accent text-4xl font-light text-accent-ink shadow-xl shadow-accent/20 active:scale-95"
      >
        +
      </button>

      <Sheet open={sheet === 'menu'} onClose={() => setSheet(null)} title="Registro rápido">
        <div className="grid grid-cols-2 gap-3">
          <Link to="/treino?novo=1" onClick={() => setSheet(null)} className="btn-ghost">Treino</Link>
          <button className="btn-ghost" onClick={() => setSheet('dor')}>Dor</button>
          <Link to="/comida" onClick={() => setSheet(null)} className="btn-ghost">Foto do prato</Link>
          <Link to="/comida" onClick={() => setSheet(null)} className="btn-ghost">Água</Link>
          <button className="btn-ghost opacity-50 col-span-2" disabled>Peso · Fase 4</button>
        </div>
      </Sheet>

      <Sheet open={sheet === 'checkin'} onClose={() => setSheet(null)} title="Check-in da manhã">
        {data && <CheckinForm date={data.today} initial={data.checkin} onSaved={closeAndReload} />}
      </Sheet>

      <Sheet open={sheet === 'dor'} onClose={() => setSheet(null)} title="Registrar dor">
        {data && <PainForm today={data.today} onSaved={closeAndReload} />}
      </Sheet>
    </>
  );
}

function zoneLabel(z: ReturnType<typeof acwrZone>): string {
  return { 'sem-dados': 'sem histórico', baixa: 'baixa', segura: 'zona segura', alta: 'alta', risco: 'risco elevado' }[z];
}
