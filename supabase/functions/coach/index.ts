// Edge Function "coach": Treinador (ficha de academia + mobilidade) e Assessor de performance.
// Lê os dados do PRÓPRIO usuário (RLS, via JWT) e pede a análise ao Google Gemini.
// A chave GEMINI_API_KEY fica só no Supabase (segredos).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const TZ = 'America/Sao_Paulo';

type Mode = 'treinador' | 'performance';

const PROMPTS: Record<Mode, string> = {
  treinador: `Você é um treinador de academia e de mobilidade para um atleta amador (homem, 31 anos) que pratica
jiu-jitsu (faixa roxa, 3x/semana), tênis (2x/semana), academia (3x/semana) e mobilidade.
Histórico de lesão no joelho: prevenir lesão é prioridade.
Com base nos OBJETIVOS do perfil, no histórico de treinos (cargas e repetições por exercício), nas dores,
no sono e nos check-ins de recuperação, recomende:
1) UMA ficha de academia para o próximo treino de musculação. Use as cargas do histórico como base.
   Progrida carga levemente só se a última sessão do exercício foi bem e a recuperação está boa.
   Se houver dor recente no joelho, sono ruim ou dor muscular alta, reduza a carga e diga o porquê.
   Se não houver histórico para um exercício, sugira carga inicial conservadora e diga que é estimativa.
2) Uma rotina curta de MOBILIDADE para as modalidades praticadas, com foco em joelho, quadril e tornozelo.
Seja concreto. Não invente dados. Não substitui avaliação de fisioterapeuta ou médico.
Responda SOMENTE com um objeto JSON válido, sem texto antes ou depois, neste formato:
{
  "resumo": "string curta em português",
  "ficha": {
    "nome": "string",
    "exercicios": [ { "nome": "string", "series": number, "repeticoes": "string", "carga_kg": number | null, "observacao": "string" } ]
  },
  "mobilidade": [ { "exercicio": "string", "tempo": "string", "quando": "string" } ],
  "alertas": [ "string" ]
}
Todos os textos em português do Brasil.`,

  performance: `Você é um assessor de performance esportiva de um atleta amador (homem, 31 anos) que pratica
jiu-jitsu, tênis, academia e mobilidade. Objetivo: recomposição corporal (perder gordura, ganhar massa magra)
sem perder performance e sem lesionar o joelho.
Analise TODOS os dados fornecidos: treinos e cargas, sono, check-ins (energia, dor muscular, humor, estresse),
dores, peso e tendência, alimentação versus metas, água e suplementos.
Relacione causas e efeitos (ex.: sono baixo e dor alta antes de treinos pesados; proteína abaixo da meta e
ganho de massa fraco). Recomende ações concretas e priorizadas. Se algum dado faltar, diga em vez de supor.
Não invente números. Não substitui orientação médica.
Responda SOMENTE com um objeto JSON válido, sem texto antes ou depois, neste formato:
{
  "diagnostico": "string curta em português",
  "pontos_fortes": [ "string" ],
  "pontos_fracos": [ "string" ],
  "acoes": [ { "titulo": "string", "porque": "string com os dados que justificam", "prioridade": "alta" | "media" | "baixa", "area": "treino" | "sono" | "nutricao" | "recuperacao" | "corpo" | "habitos" } ],
  "metricas": [ "string: o que acompanhar nas próximas semanas" ]
}
Todos os textos em português do Brasil.`,
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

const todaySP = () => new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date());
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const round1 = (n: number) => Math.round(n * 10) / 10;

// Lê o resultado de uma consulta e lança erro se o banco recusou.
function rows<T>(res: { data: T[] | null; error: { message: string } | null }): T[] {
  if (res.error) throw new Error(res.error.message);
  return res.data ?? [];
}

async function gather(db: SupabaseClient, userId: string) {
  const today = todaySP();
  const since60 = addDays(today, -60);
  const since30 = addDays(today, -30);
  const since14 = addDays(today, -14);

  const [profileRes, templates, tplExercises, workouts, checkins, pains, weights, meals, water, targetsRes, supLogs, plan] =
    await Promise.all([
      db.from('profiles').select('name, sex, birth_date, height_cm, weight_kg, sleep_goal_h, health_notes, goals').eq('user_id', userId).maybeSingle(),
      db.from('workout_templates').select('id, name'),
      db.from('template_exercises').select('template_id, name, target_sets, target_reps, target_weight_kg').order('sort_order'),
      db.from('workouts').select('id, workout_date, modality, duration_min, intensity, note').gte('workout_date', since60).order('workout_date', { ascending: false }),
      db.from('daily_checkins').select('checkin_date, sleep_hours, sleep_quality, energy, muscle_soreness, mood, stress').gte('checkin_date', since30).order('checkin_date', { ascending: false }),
      db.from('pain_logs').select('logged_on, region, intensity, note').gte('logged_on', since60).order('logged_on', { ascending: false }),
      db.from('body_weights').select('weighed_on, weight_kg').gte('weighed_on', since60).order('weighed_on'),
      db.from('meals').select('meal_date, meal_type, total_kcal, total_protein_g, total_carb_g, total_fat_g').gte('meal_date', since14),
      db.from('water_logs').select('logged_at, amount_ml').gte('logged_at', since14),
      db.from('nutrition_targets').select('kcal, protein_g, carb_g, fat_g, water_ml').order('created_at', { ascending: false }).limit(1).maybeSingle(),
      db.from('supplement_logs').select('taken_on').gte('taken_on', since14),
      db.from('weekly_plan').select('weekday, modality'),
    ]);

  if (profileRes.error) throw new Error(profileRes.error.message);
  if (targetsRes.error) throw new Error(targetsRes.error.message);
  const workoutList = rows(workouts);
  const workoutIds = workoutList.map((w) => w.id);
  const sets = workoutIds.length
    ? rows(await db.from('exercise_sets').select('workout_id, exercise, set_number, reps, weight_kg').in('workout_id', workoutIds).limit(1000))
    : [];

  // Histórico por exercício: últimas 4 sessões, com a maior carga e nº de séries de cada uma.
  const dateOf = new Map(workoutList.map((w) => [w.id, w.workout_date]));
  const byExercise = new Map<string, Map<string, { data: string; series: number; maxKg: number; reps: number[] }>>();
  for (const s of sets) {
    const date = dateOf.get(s.workout_id) ?? '';
    const sessions = byExercise.get(s.exercise) ?? new Map();
    const cur = sessions.get(date) ?? { data: date, series: 0, maxKg: 0, reps: [] as number[] };
    cur.series += 1;
    cur.maxKg = Math.max(cur.maxKg, Number(s.weight_kg ?? 0));
    if (s.reps != null) cur.reps.push(Number(s.reps));
    sessions.set(date, cur);
    byExercise.set(s.exercise, sessions);
  }
  const historicoExercicios = [...byExercise.entries()].map(([exercicio, sessions]) => ({
    exercicio,
    sessoes: [...sessions.values()]
      .sort((a, b) => b.data.localeCompare(a.data))
      .slice(0, 4)
      .map((x) => ({ data: x.data, series: x.series, cargaMaxKg: x.maxKg, repeticoes: x.reps })),
  }));

  // Alimentação e água por dia (14 dias)
  const mealRows = rows(meals);
  const mealDays = new Map<string, { refeicoes: number; kcal: number; proteina_g: number; carbo_g: number; gordura_g: number }>();
  for (const m of mealRows) {
    const d = mealDays.get(m.meal_date) ?? { refeicoes: 0, kcal: 0, proteina_g: 0, carbo_g: 0, gordura_g: 0 };
    d.refeicoes += 1;
    d.kcal += Number(m.total_kcal);
    d.proteina_g += Number(m.total_protein_g);
    d.carbo_g += Number(m.total_carb_g);
    d.gordura_g += Number(m.total_fat_g);
    mealDays.set(m.meal_date, d);
  }
  const waterDays = new Map<string, number>();
  for (const w of rows(water)) {
    const d = new Date(w.logged_at).toLocaleDateString('sv-SE', { timeZone: TZ });
    waterDays.set(d, (waterDays.get(d) ?? 0) + Number(w.amount_ml));
  }
  const supDays = new Map<string, number>();
  for (const s of rows(supLogs)) supDays.set(s.taken_on, (supDays.get(s.taken_on) ?? 0) + 1);

  const profile = profileRes.data;
  return {
    hoje: today,
    perfil: profile
      ? {
          nome: profile.name,
          sexo: profile.sex,
          data_nascimento: profile.birth_date,
          altura_cm: profile.height_cm,
          peso_atual_kg: profile.weight_kg,
          meta_sono_h: profile.sleep_goal_h,
          observacoes_saude: profile.health_notes,
        }
      : null,
    objetivos: profile?.goals ?? [],
    metasNutricao: targetsRes.data ?? null,
    planoSemanal: rows(plan),
    fichasSalvas: rows(templates).map((t) => ({
      nome: t.name,
      exercicios: rows(tplExercises).filter((e) => e.template_id === t.id),
    })),
    historicoExercicios,
    treinos60dias: workoutList.map((w) => ({ data: w.workout_date, modalidade: w.modality, duracao_min: w.duration_min, intensidade: w.intensity, obs: w.note })),
    checkins30dias: rows(checkins),
    dores60dias: rows(pains),
    pesoCorporal60dias: rows(weights),
    alimentacao14dias: [...mealDays.entries()].map(([data, v]) => ({ data, ...v, kcal: Math.round(v.kcal) })),
    aguaPorDia14dias: [...waterDays.entries()].map(([data, ml]) => ({ data, ml })),
    suplementosPorDia14dias: [...supDays.entries()].map(([data, n]) => ({ data, tomados: n })),
  };
}

async function askGemini(mode: Mode, context: unknown): Promise<unknown> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  if (!apiKey) throw new Error('A chave do Gemini ainda não foi configurada no Supabase.');

  const res = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: PROMPTS[mode] }] },
      contents: [{ role: 'user', parts: [{ text: `Dados do app (JSON):\n${JSON.stringify(context)}` }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
    }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw Object.assign(new Error(res.status === 429 ? 'Limite gratuito do Gemini atingido. Tente mais tarde.' : 'A IA não respondeu. Tente de novo.'), { status: 502, detail });
  }
  const payload = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  try {
    if (start < 0 || end < 0) throw new Error('sem JSON');
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw Object.assign(new Error('Resposta da IA veio em formato inesperado. Tente de novo.'), { status: 502, detail: text.slice(0, 300) });
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const body = (await req.json().catch(() => ({}))) as { mode?: string };
  const mode = body.mode as Mode;
  if (mode !== 'treinador' && mode !== 'performance') return json({ error: 'Modo inválido.' }, 400);

  const authHeader = req.headers.get('Authorization') ?? '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user) return json({ error: 'Sessão inválida.' }, 401);

  try {
    const context = await gather(db, userData.user.id);
    const result = await askGemini(mode, context);
    return json({ mode, generated_at: new Date().toISOString(), result });
  } catch (e) {
    const err = e as Error & { status?: number; detail?: string };
    return json({ error: err.message || 'Erro ao gerar a análise.', detail: err.detail }, err.status ?? 500);
  }
});
