import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/States';
import { supabase } from '../../lib/supabase';

// Objetivos que você pode marcar. O treinador usa isso para escolher a ficha e a mobilidade.
export const GOALS = [
  'Ganhar massa magra',
  'Perder gordura',
  'Performance no jiu-jitsu',
  'Performance no tênis',
  'Prevenir lesão no joelho',
  'Mobilidade e flexibilidade',
  'Qualidade de vida',
] as const;

interface Recommendation {
  ficha: string | null;
  ficha_motivo: string;
  ajustes: string[];
  mobilidade: { titulo: string; duracao_min: number; exercicios: string[]; motivo: string };
  alertas: string[];
  geradoEm: string;
}

export default function CoachPage() {
  const navigate = useNavigate();
  const [goals, setGoals] = useState<string[] | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      setUserId(data.user.id);
      const { data: p } = await supabase.from('profiles').select('goals').eq('user_id', data.user.id).maybeSingle();
      setGoals((p?.goals as string[] | undefined) ?? []);
    })();
  }, []);

  async function toggleGoal(g: string) {
    if (!goals || !userId) return;
    const next = goals.includes(g) ? goals.filter((x) => x !== g) : [...goals, g];
    setGoals(next);
    const { error: err } = await supabase.from('profiles').update({ goals: next }).eq('user_id', userId);
    if (err) setError(err.message);
  }

  async function pedirRecomendacao() {
    setLoading(true);
    setError('');
    const { data, error: err } = await supabase.functions.invoke('coach', { body: {} });
    setLoading(false);
    const body = data as Recommendation & { error?: string };
    if (err || body?.error) {
      setError(body?.error ?? 'Não consegui gerar agora. Tente de novo.');
      return;
    }
    setRec(body);
  }

  if (goals === null) return <LoadingState label="Carregando treinador…" />;

  return (
    <>
      <PageHeader title="Treinador" subtitle="Recomendação de ficha e mobilidade, com base no seu histórico" />
      <div className="space-y-4 px-5 pt-2">
        <section className="card space-y-3">
          <p className="font-semibold">Seus objetivos</p>
          <div className="flex flex-wrap gap-2">
            {GOALS.map((g) => {
              const on = goals.includes(g);
              return (
                <button
                  key={g}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleGoal(g)}
                  className={`min-h-10 rounded-full border px-3 text-sm ${on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-app text-zinc-300'}`}
                >
                  {g}
                </button>
              );
            })}
          </div>
          {goals.length === 0 && <p className="text-sm text-muted">Marque pelo menos um objetivo para a recomendação ficar melhor.</p>}
        </section>

        <button className="btn-primary w-full" onClick={pedirRecomendacao} disabled={loading}>
          {loading ? 'Analisando seu histórico…' : rec ? 'Atualizar recomendação' : 'Pedir recomendação de hoje'}
        </button>

        {error && <ErrorState message={error} />}
        {loading && <LoadingState label="O treinador está olhando suas fichas, cargas e dores…" />}

        {rec && !loading && (
          <>
            <section className="card space-y-2">
              <p className="text-xs uppercase tracking-wide text-muted">Ficha de academia para hoje</p>
              {rec.ficha ? (
                <>
                  <p className="text-xl font-bold text-accent">{rec.ficha}</p>
                  <p className="text-sm text-zinc-300">{rec.ficha_motivo}</p>
                  {rec.ajustes.length > 0 && (
                    <ul className="mt-2 space-y-1 text-sm text-zinc-300">
                      {rec.ajustes.map((a) => <li key={a}>• {a}</li>)}
                    </ul>
                  )}
                  <button
                    className="btn-primary mt-3 w-full"
                    onClick={() => navigate(`/treino?novo=1&ficha=${encodeURIComponent(rec.ficha!)}`)}
                  >
                    Registrar esta ficha
                  </button>
                </>
              ) : (
                <p className="text-sm text-zinc-300">{rec.ficha_motivo}</p>
              )}
            </section>

            <section className="card space-y-2">
              <p className="text-xs uppercase tracking-wide text-muted">Mobilidade · {rec.mobilidade.duracao_min} min</p>
              <p className="font-semibold">{rec.mobilidade.titulo}</p>
              <ul className="space-y-1 text-sm text-zinc-300">
                {rec.mobilidade.exercicios.map((e) => <li key={e}>• {e}</li>)}
              </ul>
              <p className="text-sm text-muted">{rec.mobilidade.motivo}</p>
            </section>

            {rec.alertas.length > 0 && (
              <section className="card border-warn/40 space-y-1">
                <p className="font-semibold text-warn">Atenção</p>
                {rec.alertas.map((a) => <p key={a} className="text-sm text-zinc-300">• {a}</p>)}
              </section>
            )}

            <p className="px-1 text-[11px] text-muted">
              Recomendação gerada por IA com base nos seus registros. Não substitui orientação médica.
            </p>
          </>
        )}

        {!rec && !loading && !error && (
          <EmptyState title="Sem recomendação ainda">Toque em “Pedir recomendação de hoje”.</EmptyState>
        )}
      </div>
    </>
  );
}
