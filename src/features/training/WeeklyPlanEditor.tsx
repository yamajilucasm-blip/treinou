import { useEffect, useState } from 'react';
import { getWeeklyPlan, setWeeklyPlan } from './trainingRepo';
import { useSports } from '../profile/useSports';

const DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// Agenda típica da semana (ex.: BJJ seg/qua/sex). Toque para marcar/desmarcar.
export default function WeeklyPlanEditor() {
  const sports = useSports();
  const [plan, setPlan] = useState<Record<number, string[]>>({});
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    getWeeklyPlan().then((rows) => {
      const map: Record<number, string[]> = {};
      for (const r of rows) (map[r.weekday] ??= []).push(r.modality);
      setPlan(map);
      setLoaded(true);
    });
  }, []);

  async function toggle(day: number, modality: string) {
    const current = plan[day] ?? [];
    const next = current.includes(modality) ? current.filter((m) => m !== modality) : [...current, modality];
    setPlan({ ...plan, [day]: next });
    try {
      await setWeeklyPlan(day, next);
      setMsg('Agenda salva.');
    } catch (e) {
      setMsg(e instanceof Error ? `Não salvou: ${e.message}` : 'Não salvou.');
    }
  }

  if (!loaded) return <p className="text-sm text-muted">Carregando agenda…</p>;

  return (
    <div className="space-y-3">
      {DAYS.map((label, day) => (
        <div key={day}>
          <p className="mb-1 text-sm font-medium text-muted">{label}</p>
          <div className="flex flex-wrap gap-2">
            {[...sports, 'Descanso'].map((m) => {
              const on = (plan[day] ?? []).includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(day, m)}
                  className={`min-h-10 rounded-full border px-3 text-sm ${on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app text-zinc-300'}`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {msg && <p className="text-sm text-muted">{msg}</p>}
    </div>
  );
}
