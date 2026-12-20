// Edge Function: Treinador (IA). Lê o seu histórico no app e recomenda a ficha de academia
// do dia e uma rotina de mobilidade, respeitando objetivos, sono, dores (joelho) e carga recente.
import { json, userClient } from '../_shared/auth.ts';

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';

const SYSTEM = `Você é um treinador esportivo e preparador físico. Atende um homem de 31 anos, 88 kg, 168 cm,
faixa roxa de jiu-jitsu (3x/semana), tênis (2x/semana), academia (3x/semana) e mobilidade.
Histórico de lesão no joelho: prevenção é prioridade. Objetivo geral: recomposição corporal sem perder performance.
Recomende com base nos DADOS fornecidos (fichas, cargas, treinos recentes, dores, sono, objetivos).
Regras:
- Escolha a ficha que faz sentido HOJE: a que não foi treinada há mais tempo, salvo se a prontidão estiver baixa
  (então prefira mobilidade ou ficha mais leve). Se dor no joelho ≥ 6 nos últimos 2 dias, evite ficha com agachamento,
  avanço ou salto e prefira mobilidade.
- Se o histórico for insuficiente, diga isso e recomende o básico.
- Sugira progressão de carga só quando a última sessão foi completa; caso contrário, mantenha.
- Mobilidade: rotina curta (10 a 20 min) focada nas regiões com mais carga ou dor (joelho, quadril, tornozelo, lombar, ombro).
Responda SOMENTE com JSON válido, sem texto fora dele, neste formato:
{
  "ficha": "nome EXATO de uma das fichas fornecidas, ou null se recomendar só descanso/mobilidade",
  "ficha_motivo": "1 a 2 frases em português",
  "ajustes": ["até 3 ajustes de carga ou execução para essa ficha, em português"],
  "mobilidade": { "titulo": "string", "duracao_min": number, "exercicios": ["string"], "motivo": "string" },
  "alertas": ["string em português; lista vazia se não houver"]
}
Não substitui orientação médica.`;

interface TemplateCtx {
  name: string;
  exercises: { name: string; target_sets: number; target_reps: string; target_weight_kg: number | null }[];
  ultimaVez: string | null;
  ultimaCargaPorExercicio: Record<string, string>;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader) return json({ error: 'Sessão necessária.' }, 401);

  const db = userClient(authHeader);
  const { data: u, error: uErr } = await db.auth.getUser();
  if (uErr || !u.user) return json({ error: 'Sessão inválida.' }, 401);

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json({ error: 'A chave da IA ainda não foi configurada no Supabase.' }, 500);
  const model = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5';

  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
  const since14 = addDays(today, -14);
  const since2 = addDays(today, -2);

  const [profile, templates, exercises, workouts, sets, checkin, pains, plan] = await Promise.all([
    db.from('profiles').select('sex, birth_date, weight_kg, height_cm, sleep_goal_h, health_notes, goals').maybeSingle(),
    db.from('workout_templates').select('id, name'),
    db.from('template_exercises').select('template_id, name, target_sets, target_reps, target_weight_kg, sort_order').order('sort_order'),
    db.from('workouts').select('id, workout_date, modality, duration_min, intensity, template_id').gte('workout_date', since14).order('workout_date', { ascending: false }),
    db.from('exercise_sets').select('workout_id, exercise, set_number, reps, weight_kg').order('created_at', { ascending: false }).limit(400),
    db.from('daily_checkins').select('sleep_hours, sleep_quality, energy, muscle_soreness, mood, stress').eq('checkin_date', today).maybeSingle(),
    db.from('pain_logs').select('region, intensity, logged_on').gte('logged_on', since2),
    db.from('weekly_plan').select('weekday, modality'),
  ]);

  const tpl = (templates.data ?? []) as { id: string; name: string }[];
  const exs = (exercises.data ?? []) as (TemplateCtx['exercises'][number] & { template_id: string })[];
  const wk = (workouts.data ?? []) as { id: string; workout_date: string; modality: string; duration_min: number; intensity: string; template_id: string | null }[];
  const st = (sets.data ?? []) as { workout_id: string; exercise: string; set_number: number; reps: number | null; weight_kg: number | null }[];

  const fichas: TemplateCtx[] = tpl.map((t) => {
    const last = wk.find((w) => w.template_id === t.id);
    const lastSets = last ? st.filter((s) => s.workout_id === last.id) : [];
    const ultimaCarga: Record<string, string> = {};
    for (const s of lastSets) {
      if (s.weight_kg != null) ultimaCarga[s.exercise] = `${s.weight_kg} kg x ${s.reps ?? '?'}`;
    }
    return {
      name: t.name,
      exercises: exs.filter((e) => e.template_id === t.id).map(({ name, target_sets, target_reps, target_weight_kg }) => ({ name, target_sets, target_reps, target_weight_kg })),
      ultimaVez: last?.workout_date ?? null,
      ultimaCargaPorExercicio: ultimaCarga,
    };
  });

  const contexto = {
    hoje: today,
    objetivos: profile.data?.goals ?? [],
    perfil: profile.data,
    prontidaoDeHoje: checkin.data ?? 'sem check-in hoje',
    doresUltimos2Dias: pains.data ?? [],
    treinosUltimos14Dias: wk.map((w) => ({ data: w.workout_date, modalidade: w.modality, duracao: w.duration_min, intensidade: w.intensity })),
    agendaSemanal: plan.data ?? [],
    fichasDeAcademia: fichas,
  };

  const res = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 1000,
      system: SYSTEM,
      messages: [{ role: 'user', content: `Dados (JSON):\n${JSON.stringify(contexto, null, 2)}\n\nResponda só com o JSON.` }],
    }),
  });
  if (!res.ok) return json({ error: `A IA não respondeu (${res.status}). Tente de novo.` }, 502);
  const payload = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = payload.content?.find((c) => c.type === 'text')?.text ?? '';
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  try {
    const out = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    const names = new Set(fichas.map((f) => f.name));
    // só aceita ficha que realmente existe no app
    if (typeof out.ficha !== 'string' || !names.has(out.ficha)) out.ficha = null;
    return json({ ...out, geradoEm: new Date().toISOString() });
  } catch {
    return json({ error: 'Resposta da IA veio em formato inesperado. Tente de novo.' }, 502);
  }
});
