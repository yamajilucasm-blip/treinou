import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/States';
import Sheet from '../../components/Sheet';
import { formatDateBR } from '../../lib/dates';
import ExerciseChart from './ExerciseChart';
import TemplatesManager from './TemplatesManager';
import WeeklyPlanEditor from './WeeklyPlanEditor';
import WorkoutForm from './WorkoutForm';
import {
  deleteWorkout,
  fetchRecentWorkouts,
  listTemplates,
  type WorkoutRow,
  type WorkoutTemplate,
} from './trainingRepo';
import { todayISO } from '../../lib/dates';

export default function TreinoPage() {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [workouts, setWorkouts] = useState<WorkoutRow[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [sheet, setSheet] = useState<null | 'workout' | 'agenda' | 'fichas'>(null);

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const [w, t] = await Promise.all([fetchRecentWorkouts(todayISO()), listTemplates()]);
      setWorkouts(w);
      setTemplates(t);
      setState('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro desconhecido');
      setState('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Vindo do botão "+" da Hoje (?novo=1) abre direto o formulário de treino.
  const fichaSugerida = params.get('ficha') ?? undefined;

  useEffect(() => {
    if (params.get('novo') === '1') {
      setSheet('workout');
      params.delete('novo');
      params.delete('ficha');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  async function remove(id: string) {
    if (!confirm('Apagar este treino?')) return;
    await deleteWorkout(id);
    load();
  }

  const exerciseNames = [...new Set(templates.flatMap((t) => t.exercises.map((e) => e.name)))];

  return (
    <>
      <PageHeader title="Treino" subtitle="Registro, fichas e evolução de carga" />
      <div className="space-y-4 px-5 pt-2">
        <button className="btn-primary w-full" onClick={() => setSheet('workout')}>
          Registrar treino
        </button>

        <div className="grid grid-cols-2 gap-3">
          <button className="btn-ghost" onClick={() => setSheet('agenda')}>Agenda da semana</button>
          <button className="btn-ghost" onClick={() => setSheet('fichas')}>Fichas de academia</button>
        </div>

        {state === 'loading' && <LoadingState label="Carregando treinos…" />}
        {state === 'error' && <ErrorState message={error} onRetry={load} />}

        {state === 'ready' && (
          <>
            <section className="space-y-2">
              <h2 className="px-1 font-semibold">Últimos treinos</h2>
              {workouts.length === 0 && <EmptyState title="Nenhum treino nos últimos 35 dias">Toque em “Registrar treino”.</EmptyState>}
              {workouts.map((w) => (
                <div key={w.id} className="card flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{w.modality}</p>
                    <p className="text-sm text-muted">
                      {formatDateBR(w.workout_date)} · {w.duration_min} min · {w.intensity}
                      {w.note && ` · ${w.note}`}
                    </p>
                  </div>
                  <button className="shrink-0 text-sm text-danger" onClick={() => remove(w.id)}>Apagar</button>
                </div>
              ))}
            </section>

            <section className="space-y-2">
              <h2 className="px-1 font-semibold">Evolução de carga</h2>
              <ExerciseChart exercises={exerciseNames} />
            </section>
          </>
        )}
      </div>

      <Sheet open={sheet === 'workout'} onClose={() => setSheet(null)} title="Registrar treino">
        <WorkoutForm onSaved={() => { setSheet(null); load(); }} initialModality={fichaSugerida ? 'Academia' : undefined} initialTemplateName={fichaSugerida} />
      </Sheet>
      <Sheet open={sheet === 'agenda'} onClose={() => setSheet(null)} title="Agenda da semana">
        <p className="mb-4 text-sm text-muted">Sua agenda típica. A Hoje mostra o que está previsto.</p>
        <WeeklyPlanEditor />
      </Sheet>
      <Sheet open={sheet === 'fichas'} onClose={() => setSheet(null)} title="Fichas de academia">
        <TemplatesManager templates={templates} onChange={load} />
      </Sheet>
    </>
  );
}
