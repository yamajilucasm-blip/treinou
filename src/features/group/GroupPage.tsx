import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../../components/States';
import { supabase } from '../../lib/supabase';
import { todayISO } from '../../lib/dates';

interface GroupRow {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  period_start: string | null;
  period_end: string | null;
}

interface BoardRow {
  member_id: string;
  member_name: string;
  total_points: number;
  habit_points: number;
  streak_points: number;
  weekly_points: number;
  best_streak: number;
  treino_dias: number;
  checkin_dias: number;
  sono_meta_dias: number;
  agua_meta_dias: number;
  refeicao_dias: number;
  suplemento_dias: number;
  mobilidade_dias: number;
}

const RULES: { label: string; pts: string }[] = [
  { label: 'Treino feito no dia', pts: '30 (+10 com 2º treino)' },
  { label: 'Check-in da manhã', pts: '10' },
  { label: 'Sono igual ou acima da meta', pts: '15' },
  { label: 'Água na meta do dia', pts: '15' },
  { label: '3 refeições principais registradas', pts: '15' },
  { label: 'Suplemento tomado', pts: '10' },
  { label: 'Mobilidade de 10 min ou mais', pts: '5' },
  { label: 'Sequência de dias com pontos', pts: '+5 por dia seguido (máx. 7 dias)' },
  { label: 'Semana com o plano de treino cumprido', pts: '+30' },
];

// Segunda-feira e domingo da semana atual, no formato AAAA-MM-DD (horário local).
function thisWeek(): { start: string; end: string } {
  const now = new Date();
  const day = (now.getDay() + 6) % 7; // 0 = segunda
  const mon = new Date(now);
  mon.setDate(now.getDate() - day);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { start: fmt(mon), end: fmt(sun) };
}

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

// Medalhas do período, calculadas no próprio app a partir do ranking.
// Os limites (7 dias, 7 registros, etc.) pensam em períodos de uma semana ou mais.
function medalsFor(r: BoardRow, index: number, ended: boolean): string[] {
  const out: string[] = [];
  if (r.total_points > 0) {
    if (index === 0) out.push(ended ? '🏆 Campeão' : '🥇 Líder');
    else if (index <= 2) out.push('🥉 Pódio');
  }
  if (r.best_streak >= 7) out.push('🔥 7 dias seguidos');
  if (r.sono_meta_dias >= 7) out.push('😴 Sono de ouro');
  if (r.agua_meta_dias >= 7) out.push('💧 Hidratado');
  if (r.refeicao_dias >= 7) out.push('🥗 Alimentação em dia');
  if (r.mobilidade_dias >= 3) out.push('🧘 Mobilidade');
  if (r.treino_dias >= 10) out.push('💪 Presença');
  if (r.weekly_points > 0) out.push('📅 Semana cumprida');
  return out;
}

export default function GroupPage() {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [board, setBoard] = useState<BoardRow[] | null>(null);
  const [boardError, setBoardError] = useState('');
  const [newName, setNewName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  const group = groups.find((g) => g.id === selectedId) ?? null;
  const isOwner = !!group && group.owner_id === userId;

  const loadGroups = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const { data: auth } = await supabase.auth.getUser();
      setUserId(auth.user?.id ?? null);
      const { data, error: err } = await supabase
        .from('groups')
        .select('id, name, invite_code, owner_id, period_start, period_end')
        .order('created_at');
      if (err) throw new Error(err.message);
      const list = (data ?? []) as GroupRow[];
      setGroups(list);
      setSelectedId((cur) => (cur && list.some((g) => g.id === cur) ? cur : list[0]?.id ?? null));
      setState('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não consegui carregar os grupos.');
      setState('error');
    }
  }, []);

  const loadBoard = useCallback(async (groupId: string) => {
    setBoard(null);
    setBoardError('');
    const { data, error: err } = await supabase.rpc('group_leaderboard', { p_group: groupId });
    if (err) {
      setBoardError(err.message);
      return;
    }
    setBoard((data ?? []) as BoardRow[]);
  }, []);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    if (!selectedId) return;
    const g = groups.find((x) => x.id === selectedId);
    setPeriodStart(g?.period_start ?? '');
    setPeriodEnd(g?.period_end ?? '');
    loadBoard(selectedId);
  }, [selectedId, groups, loadBoard]);

  async function createGroup(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setActionMsg('');
    const { data, error: err } = await supabase.rpc('create_group', { p_name: newName.trim() });
    setBusy(false);
    if (err) return setActionMsg(err.message);
    setNewName('');
    await loadGroups();
    setSelectedId(data as string);
  }

  async function joinGroup(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setActionMsg('');
    const { data, error: err } = await supabase.rpc('join_group', { p_code: code.trim() });
    setBusy(false);
    if (err) return setActionMsg(err.message);
    setCode('');
    await loadGroups();
    setSelectedId(data as string);
  }

  async function savePeriod(start: string, end: string) {
    if (!group) return;
    setBusy(true);
    setActionMsg('');
    const { error: err } = await supabase.rpc('set_group_period', { p_group: group.id, p_start: start, p_end: end });
    setBusy(false);
    if (err) return setActionMsg(err.message);
    setActionMsg('Período salvo.');
    await loadGroups();
  }

  async function copyCode() {
    if (!group) return;
    try {
      await navigator.clipboard.writeText(group.invite_code);
      setActionMsg('Código copiado.');
    } catch {
      setActionMsg(`Código: ${group.invite_code}`);
    }
  }

  if (state === 'loading') return (<><PageHeader title="Campeonato" /><div className="px-5"><LoadingState label="Carregando…" /></div></>);
  if (state === 'error') return (<><PageHeader title="Campeonato" /><div className="px-5"><ErrorState message={error} onRetry={loadGroups} /></div></>);

  return (
    <>
      <PageHeader title="Campeonato" subtitle="Quem é o mais saudável da família" />
      <div className="space-y-4 px-5 pt-2">
        {groups.length === 0 && (
          <>
            <EmptyState title="Nenhum grupo ainda">Crie um grupo para a família ou entre com o código de alguém.</EmptyState>
            <form onSubmit={createGroup} className="card space-y-3">
              <p className="font-semibold">Criar grupo</p>
              <input className="field" placeholder="Ex.: Família Yamaji" value={newName} onChange={(e) => setNewName(e.target.value)} aria-label="Nome do grupo" maxLength={60} />
              <button className="btn-primary w-full" disabled={busy || !newName.trim()}>Criar grupo</button>
            </form>
            <form onSubmit={joinGroup} className="card space-y-3">
              <p className="font-semibold">Entrar com código</p>
              <input className="field uppercase" placeholder="Código de 8 letras" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Código do grupo" maxLength={8} />
              <button className="btn-ghost w-full" disabled={busy || !code.trim()}>Entrar no grupo</button>
            </form>
          </>
        )}

        {group && (
          <>
            {groups.length > 1 && (
              <select className="field" value={group.id} onChange={(e) => setSelectedId(e.target.value)} aria-label="Escolher grupo">
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            )}

            <section className="card space-y-2">
              <p className="text-lg font-semibold">{group.name}</p>
              <p className="text-sm text-muted">Convite para quem quiser entrar:</p>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-lg tracking-widest text-accent">{group.invite_code}</span>
                <button className="btn-ghost" onClick={copyCode}>Copiar</button>
              </div>
            </section>

            <section className="card space-y-3">
              <p className="font-semibold">Período do campeonato</p>
              {!isOwner && (
                <p className="text-sm text-muted">
                  {group.period_start && group.period_end
                    ? `De ${fmtDate(group.period_start)} a ${fmtDate(group.period_end)}. Quem criou o grupo define o período.`
                    : 'Ainda não definido. Quem criou o grupo define o período.'}
                </p>
              )}
              {isOwner && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="p-start" className="label">Início</label>
                      <input id="p-start" type="date" className="field" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="p-end" className="label">Fim</label>
                      <input id="p-end" type="date" className="field" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <button className="btn-ghost" onClick={() => { const w = thisWeek(); setPeriodStart(w.start); setPeriodEnd(w.end); }}>Esta semana</button>
                    <button className="btn-primary" disabled={busy || !periodStart || !periodEnd} onClick={() => savePeriod(periodStart, periodEnd)}>Salvar período</button>
                  </div>
                </>
              )}
            </section>

            {actionMsg && <p className="text-center text-sm text-muted">{actionMsg}</p>}

            <section className="space-y-3">
              <h2 className="px-1 font-semibold">Ranking</h2>
              {boardError && <ErrorState message={boardError} onRetry={() => loadBoard(group.id)} />}
              {!boardError && !board && <LoadingState label="Calculando pontos…" />}
              {board && !group.period_start && (
                <EmptyState title="Período não definido">Quem criou o grupo precisa escolher as datas acima.</EmptyState>
              )}
              {board && group.period_start && board.length === 0 && (
                <EmptyState title="Sem pontos ainda">Os pontos começam a contar a partir do início do período.</EmptyState>
              )}
              {board?.map((r, i) => {
                const me = r.member_id === userId;
                const ended = !!group.period_end && group.period_end < todayISO();
                const medals = medalsFor(r, i, ended);
                return (
                  <article key={r.member_id} className={`card space-y-2 ${me ? 'border-accent' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold">
                        <span className="mr-2 text-muted">{i + 1}º</span>
                        {r.member_name}
                        {me && <span className="ml-2 rounded-full bg-accent/20 px-2 py-0.5 text-xs text-accent">você</span>}
                      </p>
                      <p className="text-2xl font-black tabular-nums text-accent">{r.total_points}<span className="text-sm text-muted"> pts</span></p>
                    </div>
                    {medals.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {medals.map((m) => (
                          <span key={m} className="rounded-full bg-app px-2 py-1 text-xs">{m}</span>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-muted">
                      Treinos {r.treino_dias} · Check-ins {r.checkin_dias} · Sono {r.sono_meta_dias} · Água {r.agua_meta_dias} · Refeições {r.refeicao_dias} · Suplementos {r.suplemento_dias} · Mobilidade {r.mobilidade_dias}
                    </p>
                    <p className="text-xs text-muted">
                      Hábitos {r.habit_points} · Sequência {r.streak_points}{r.best_streak > 1 ? ` (melhor: ${r.best_streak} dias)` : ''} · Semana cumprida {r.weekly_points}
                    </p>
                  </article>
                );
              })}
            </section>

            <details className="card">
              <summary className="cursor-pointer font-semibold">Como funcionam os pontos</summary>
              <ul className="mt-3 space-y-2 text-sm">
                {RULES.map((r) => (
                  <li key={r.label} className="flex justify-between gap-3">
                    <span>{r.label}</span>
                    <span className="shrink-0 text-accent">{r.pts}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm font-semibold">Medalhas</p>
              <ul className="mt-1 space-y-1 text-xs text-muted">
                <li>🥇 Líder / 🏆 Campeão (depois do fim do período) · 🥉 Pódio (2º e 3º)</li>
                <li>🔥 7 dias seguidos com pontos · 😴 Sono na meta em 7 dias · 💧 Água na meta em 7 dias</li>
                <li>🥗 3 refeições registradas em 7 dias · 🧘 Mobilidade em 3 dias · 💪 Treino em 10 dias</li>
                <li>📅 Semana com o plano de treino cumprido</li>
              </ul>
              <p className="mt-3 text-xs text-muted">
                Pontos vêm de hábitos, não de peso ou calorias. Assim ninguém precisa passar fome para ganhar.
              </p>
            </details>
          </>
        )}
      </div>
    </>
  );
}
