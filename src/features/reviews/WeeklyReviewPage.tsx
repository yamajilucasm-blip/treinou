import { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/States';
import { formatDateBR } from '../../lib/dates';
import { supabase } from '../../lib/supabase';

interface ReviewRow {
  id: string;
  week_start: string;
  review_md: string;
  created_at: string;
}

// Análise semanal: toda domingo à noite (automático) ou quando você toca em "Gerar agora".
export default function WeeklyReviewPage() {
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    setError('');
    const { data, error: err } = await supabase
      .from('weekly_reviews')
      .select('id, week_start, review_md, created_at')
      .order('created_at', { ascending: false })
      .limit(20);
    if (err) return setError(err.message);
    setRows((data ?? []) as ReviewRow[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function generate() {
    setGenerating(true);
    setError('');
    const { data, error: err } = await supabase.functions.invoke('weekly-review', { body: {} });
    setGenerating(false);
    if (err || (data as { error?: string })?.error) {
      setError((data as { error?: string })?.error ?? 'Não consegui gerar agora. Tente de novo.');
      return;
    }
    load();
  }

  return (
    <>
      <PageHeader title="Análise semanal" subtitle="O que foi bem, pontos de atenção e 3 ajustes" />
      <div className="space-y-4 px-5 pt-2">
        <button className="btn-primary w-full" onClick={generate} disabled={generating}>
          {generating ? 'Gerando análise…' : 'Gerar agora'}
        </button>
        {error && <ErrorState message={error} />}

        {rows === null && !error && <LoadingState label="Carregando análises…" />}
        {rows !== null && rows.length === 0 && (
          <EmptyState title="Nenhuma análise ainda">A primeira sai no domingo à noite, ou toque em “Gerar agora”.</EmptyState>
        )}

        {rows?.map((r) => (
          <article key={r.id} className="card space-y-2">
            <p className="text-xs uppercase tracking-wide text-muted">Semana até {formatDateBR(r.week_start)}</p>
            <div className="whitespace-pre-line text-sm leading-relaxed text-zinc-200">{r.review_md}</div>
          </article>
        ))}
      </div>
    </>
  );
}
