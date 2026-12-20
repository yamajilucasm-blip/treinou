import { useState } from 'react';
import { PageHeader, ErrorState, LoadingState } from '../../components/States';
import { supabase } from '../../lib/supabase';

export type CoachMode = 'treinador' | 'performance';

interface Exercise { nome: string; series: number; repeticoes: string; carga_kg: number | null; observacao: string }
interface TreinadorResult {
  resumo: string;
  ficha: { nome: string; exercicios: Exercise[] };
  mobilidade: { exercicio: string; tempo: string; quando: string }[];
  alertas: string[];
}
interface Acao { titulo: string; porque: string; prioridade: 'alta' | 'media' | 'baixa'; area: string }
interface PerformanceResult {
  diagnostico: string;
  pontos_fortes: string[];
  pontos_fracos: string[];
  acoes: Acao[];
  metricas: string[];
}

const COPY: Record<CoachMode, { title: string; subtitle: string; button: string; empty: string }> = {
  treinador: {
    title: 'Treinador',
    subtitle: 'Ficha de academia e mobilidade pelos seus objetivos',
    button: 'Montar minha ficha e mobilidade',
    empty: 'Usa seus objetivos (Mais → Perfil), o histórico de cargas, as dores e o sono.',
  },
  performance: {
    title: 'Assessor de performance',
    subtitle: 'Análise de todos os seus dados e ações para melhorar',
    button: 'Analisar meus dados',
    empty: 'Cruza treino, sono, dores, peso, alimentação, água e suplementos.',
  },
};

const PRIORITY_STYLE: Record<Acao['prioridade'], string> = {
  alta: 'bg-danger/20 text-danger',
  media: 'bg-warn/20 text-warn',
  baixa: 'bg-ok/20 text-ok',
};

// Mesma leitura de erro usada na foto: mostra a mensagem e o detalhe devolvidos pela função.
async function readError(err: unknown): Promise<string> {
  const ctx = (err as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = (await ctx.json()) as { error?: string; detail?: string };
      if (body.error) return body.detail ? `${body.error} (${body.detail.slice(0, 200)})` : body.error;
    } catch {
      /* usa a mensagem padrão */
    }
  }
  return 'Não consegui gerar a análise. Tente de novo.';
}

export default function CoachPage({ mode }: { mode: CoachMode }) {
  const copy = COPY[mode];
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TreinadorResult | PerformanceResult | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    setError('');
    const { data, error: fnError } = await supabase.functions.invoke('coach', { body: { mode } });
    setLoading(false);
    if (fnError) {
      setError(await readError(fnError));
      return;
    }
    const wrapped = data as { result: TreinadorResult | PerformanceResult; generated_at: string };
    setResult(wrapped.result);
    setGeneratedAt(wrapped.generated_at);
  }

  return (
    <>
      <PageHeader title={copy.title} subtitle={copy.subtitle} />
      <div className="space-y-4 px-5 pt-2">
        <section className="card space-y-3">
          <p className="text-sm text-muted">{copy.empty}</p>
          <button className="btn-primary w-full" onClick={generate} disabled={loading}>
            {loading ? 'Analisando…' : result ? 'Atualizar análise' : copy.button}
          </button>
          <p className="text-xs text-muted">
            Sugestões de apoio com base nos seus dados. Não substituem orientação de médico ou fisioterapeuta.
          </p>
        </section>

        {loading && <LoadingState label="A IA está lendo seus dados (leva uns segundos)…" />}
        {error && <ErrorState message={error} onRetry={generate} />}

        {!loading && result && mode === 'treinador' && <TreinadorView r={result as TreinadorResult} />}
        {!loading && result && mode === 'performance' && <PerformanceView r={result as PerformanceResult} />}

        {!loading && result && generatedAt && (
          <p className="text-center text-xs text-muted">Gerado em {new Date(generatedAt).toLocaleString('pt-BR')}</p>
        )}
      </div>
    </>
  );
}

function TreinadorView({ r }: { r: TreinadorResult }) {
  return (
    <>
      <section className="card space-y-2">
        <h2 className="font-semibold">Resumo</h2>
        <p className="text-sm">{r.resumo}</p>
      </section>

      {r.alertas?.length > 0 && (
        <section className="card space-y-2 border-warn/50">
          <h2 className="font-semibold text-warn">Atenção</h2>
          <ul className="list-inside list-disc space-y-1 text-sm">
            {r.alertas.map((a, i) => <li key={i}>{a}</li>)}
          </ul>
        </section>
      )}

      <section className="card space-y-3">
        <h2 className="font-semibold">Ficha: {r.ficha?.nome}</h2>
        <ul className="space-y-3">
          {r.ficha?.exercicios?.map((e, i) => (
            <li key={i} className="rounded-xl bg-app p-3">
              <p className="font-medium">{e.nome}</p>
              <p className="text-sm text-muted">
                {e.series} × {e.repeticoes}
                {e.carga_kg != null && <> · <span className="text-accent">{e.carga_kg} kg</span></>}
              </p>
              {e.observacao && <p className="mt-1 text-xs text-muted">{e.observacao}</p>}
            </li>
          ))}
        </ul>
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Mobilidade</h2>
        <ul className="space-y-2 text-sm">
          {r.mobilidade?.map((m, i) => (
            <li key={i}>
              <span className="font-medium">{m.exercicio}</span> · {m.tempo}
              <span className="block text-xs text-muted">{m.quando}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function PerformanceView({ r }: { r: PerformanceResult }) {
  return (
    <>
      <section className="card space-y-2">
        <h2 className="font-semibold">Diagnóstico</h2>
        <p className="text-sm">{r.diagnostico}</p>
      </section>

      <section className="space-y-3">
        <h2 className="px-1 font-semibold">Ações recomendadas</h2>
        {r.acoes?.map((a, i) => (
          <article key={i} className="card space-y-2">
            <div className="flex items-start justify-between gap-2">
              <p className="font-medium">{a.titulo}</p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${PRIORITY_STYLE[a.prioridade] ?? ''}`}>
                {a.prioridade}
              </span>
            </div>
            <p className="text-sm text-muted">{a.porque}</p>
            <p className="text-xs uppercase tracking-wide text-accent">{a.area}</p>
          </article>
        ))}
      </section>

      <div className="grid gap-4">
        <section className="card space-y-2">
          <h2 className="font-semibold">Pontos fortes</h2>
          <ul className="list-inside list-disc space-y-1 text-sm">{r.pontos_fortes?.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </section>
        <section className="card space-y-2">
          <h2 className="font-semibold">Pontos fracos</h2>
          <ul className="list-inside list-disc space-y-1 text-sm">{r.pontos_fracos?.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </section>
        <section className="card space-y-2">
          <h2 className="font-semibold">Acompanhe</h2>
          <ul className="list-inside list-disc space-y-1 text-sm">{r.metricas?.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </section>
      </div>
    </>
  );
}
