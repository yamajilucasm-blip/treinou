import { useState } from 'react';
import { PageHeader } from '../../components/States';
import { supabase } from '../../lib/supabase';

// Tabelas do usuário exportadas. A RLS garante que só aparecem os seus dados.
const TABLES = [
  'profiles', 'daily_checkins', 'pain_logs', 'workouts', 'workout_templates', 'template_exercises',
  'exercise_sets', 'weekly_plan', 'nutrition_targets', 'meals', 'meal_items', 'water_logs',
  'supplements', 'supplement_logs', 'body_weights', 'weekly_reviews', 'reminder_settings',
];

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
}

async function fetchTable(table: string): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase.from(table).select('*').range(from, from + page - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    all.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < page) break;
  }
  return all;
}

export default function ExportPage() {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  async function exportJson() {
    setBusy('json');
    setMsg('');
    try {
      const out: Record<string, unknown> = { exportadoEm: new Date().toISOString() };
      for (const t of TABLES) out[t] = await fetchTable(t);
      download(`treinou-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(out, null, 2), 'application/json');
      setMsg('JSON gerado.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Falhou.');
    } finally {
      setBusy('');
    }
  }

  async function exportCsv(table: string) {
    setBusy(table);
    setMsg('');
    try {
      const rows = await fetchTable(table);
      download(`treinou-${table}.csv`, toCsv(rows), 'text/csv;charset=utf-8');
      setMsg(`${table}: ${rows.length} linha(s).`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Falhou.');
    } finally {
      setBusy('');
    }
  }

  return (
    <>
      <PageHeader title="Exportar dados" subtitle="Seus dados são seus: baixe quando quiser" />
      <div className="space-y-4 px-5 pt-2">
        <button className="btn-primary w-full" onClick={exportJson} disabled={!!busy}>
          {busy === 'json' ? 'Gerando…' : 'Baixar tudo em JSON'}
        </button>
        {msg && <p className="text-sm text-muted">{msg}</p>}
        <section className="card space-y-2">
          <p className="font-semibold">CSV por tabela</p>
          {TABLES.map((t) => (
            <button key={t} className="btn-ghost w-full justify-between text-sm" onClick={() => exportCsv(t)} disabled={!!busy}>
              <span>{t}</span>
              <span className="text-muted">{busy === t ? '…' : 'CSV'}</span>
            </button>
          ))}
        </section>
      </div>
    </>
  );
}
