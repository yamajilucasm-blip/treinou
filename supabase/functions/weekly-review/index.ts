// Edge Function: análise semanal com a API do Google Gemini.
// Domingo (cron) para todos os perfis, ou sob demanda ("Gerar agora") para o usuário logado.
import { isCronCall, json, serviceClient, userClient } from '../_shared/auth.ts';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

const SYSTEM = `Você é um treinador e nutricionista esportivo escrevendo a análise semanal de um homem de 31 anos,
faixa roxa de jiu-jitsu, que também joga tênis e treina academia. Objetivo: recomposição corporal (perder gordura,
ganhar massa magra) sem perder performance, e prevenir lesão no joelho (histórico de lesão).
Escreva em português do Brasil, curto e prático, em markdown com estas seções exatas:
### O que foi bem
### Pontos de atenção (dê atenção especial a joelho e sono)
### 3 ajustes para a próxima semana
Seja concreto e use os números fornecidos. Não invente dados. Não substitui orientação médica.`;

interface Summary {
  periodo: { inicio: string; fim: string };
  treinos: { total: number; porModalidade: Record<string, number>; cargaSemana: number; diasSeguidosMax: number };
  sono: { mediaHoras: number | null; metaHoras: number; mediaQualidade: number | null; diasComCheckin: number };
  checkins: { energiaMedia: number | null; dorMuscularMedia: number | null; humorMedio: number | null; estresseMedio: number | null };
  nutricao: { diasComRefeicao: number; mediaKcal: number | null; metaKcal: number | null; mediaProteina: number | null; metaProteina: number | null; mediaCarbo: number | null; mediaGordura: number | null };
  dores: Record<string, number>;
  peso: { inicio: number | null; fim: number | null };
  suplementosAdesao: number | null;
}

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

// Carga de treino (mesma regra do app): duração × fator (leve 3, moderado 5, pesado 8)
const FACTOR: Record<string, number> = { leve: 3, moderado: 5, pesado: 8 };

async function buildSummary(db: ReturnType<typeof serviceClient>, userId: string, end: string): Promise<Summary> {
  const start = addDays(end, -6);
  const sinceCarga = addDays(end, -27);

  const [profile, workouts, checkins, meals, pains, weights, targets, supps, takes] = await Promise.all([
    db.from('profiles').select('sleep_goal_h').eq('user_id', userId).maybeSingle(),
    db.from('workouts').select('workout_date, modality, duration_min, intensity').eq('user_id', userId).gte('workout_date', sinceCarga).lte('workout_date', end),
    db.from('daily_checkins').select('checkin_date, sleep_hours, sleep_quality, energy, muscle_soreness, mood, stress').eq('user_id', userId).gte('checkin_date', start).lte('checkin_date', end),
    db.from('meals').select('meal_date, total_kcal, total_protein_g, total_carb_g, total_fat_g').eq('user_id', userId).gte('meal_date', start).lte('meal_date', end),
    db.from('pain_logs').select('region, intensity').eq('user_id', userId).gte('logged_on', start).lte('logged_on', end),
    db.from('body_weights').select('weighed_on, weight_kg').eq('user_id', userId).gte('weighed_on', start).lte('weighed_on', end).order('weighed_on'),
    db.from('nutrition_targets').select('kcal, protein_g').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    db.from('supplements').select('id').eq('user_id', userId).eq('active', true),
    db.from('supplement_logs').select('taken_on').eq('user_id', userId).gte('taken_on', start).lte('taken_on', end),
  ]);

  const wk = workouts.data ?? [];
  const weekWk = wk.filter((w) => w.workout_date >= start);
  const porModalidade: Record<string, number> = {};
  for (const w of weekWk) porModalidade[w.modality] = (porModalidade[w.modality] ?? 0) + 1;
  const cargaSemana = weekWk.reduce((a, w) => a + w.duration_min * (FACTOR[w.intensity] ?? 5), 0);

  // dias seguidos máximos na semana
  const days = new Set(wk.map((w) => w.workout_date));
  let diasSeguidosMax = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    let run = 0;
    for (let c = d; days.has(c); c = addDays(c, -1)) run++;
    diasSeguidosMax = Math.max(diasSeguidosMax, run);
  }

  const ck = checkins.data ?? [];
  const mealRows = meals.data ?? [];
  const mealDays = new Set(mealRows.map((m) => m.meal_date)).size;
  const sumM = (k: 'total_kcal' | 'total_protein_g' | 'total_carb_g' | 'total_fat_g') =>
    mealDays ? Math.round(mealRows.reduce((a, m) => a + Number(m[k]), 0) / mealDays) : null;

  const painMax: Record<string, number> = {};
  for (const p of pains.data ?? []) painMax[p.region] = Math.max(painMax[p.region] ?? 0, p.intensity);

  const wts = weights.data ?? [];
  const activeCount = (supps.data ?? []).length;
  const takenCount = (takes.data ?? []).length;

  return {
    periodo: { inicio: start, fim: end },
    treinos: { total: weekWk.length, porModalidade, cargaSemana, diasSeguidosMax },
    sono: {
      mediaHoras: avg(ck.map((c) => Number(c.sleep_hours))),
      metaHoras: Number(profile.data?.sleep_goal_h ?? 7.5),
      mediaQualidade: avg(ck.map((c) => c.sleep_quality)),
      diasComCheckin: ck.length,
    },
    checkins: {
      energiaMedia: avg(ck.map((c) => c.energy)),
      dorMuscularMedia: avg(ck.map((c) => c.muscle_soreness)),
      humorMedio: avg(ck.map((c) => c.mood)),
      estresseMedio: avg(ck.map((c) => c.stress)),
    },
    nutricao: {
      diasComRefeicao: mealDays,
      mediaKcal: sumM('total_kcal'),
      metaKcal: targets.data ? Number(targets.data.kcal) : null,
      mediaProteina: sumM('total_protein_g'),
      metaProteina: targets.data ? Number(targets.data.protein_g) : null,
      mediaCarbo: sumM('total_carb_g'),
      mediaGordura: sumM('total_fat_g'),
    },
    dores: painMax,
    peso: { inicio: wts.length ? Number(wts[0].weight_kg) : null, fim: wts.length ? Number(wts[wts.length - 1].weight_kg) : null },
    suplementosAdesao: activeCount ? Math.round((takenCount / (activeCount * 7)) * 100) : null,
  };
}

async function generate(summary: Summary): Promise<string> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada no Supabase.');

  const res = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [
        { role: 'user', parts: [{ text: `Dados da semana (JSON):\n${JSON.stringify(summary, null, 2)}` }] },
      ],
      generationConfig: { maxOutputTokens: 900, temperature: 0.4 },
    }),
  });
  if (!res.ok) throw new Error(`IA respondeu ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const payload = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';
}

async function reviewFor(db: ReturnType<typeof serviceClient>, userId: string, end: string) {
  const summary = await buildSummary(db, userId, end);
  const reviewMd = await generate(summary);
  const { error } = await db.from('weekly_reviews').insert({
    user_id: userId,
    week_start: summary.periodo.inicio,
    summary,
    review_md: reviewMd,
  });
  if (error) throw new Error(error.message);
  return { week_start: summary.periodo.inicio, review_md: reviewMd };
}

function todaySP(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);
  const end = todaySP();

  try {
    if (await isCronCall(req)) {
      const db = serviceClient();
      const { data: profiles, error } = await db.from('profiles').select('user_id');
      if (error) throw new Error(error.message);
      const results: { user_id: string; ok: boolean }[] = [];
      for (const p of profiles ?? []) {
        try {
          await reviewFor(db, p.user_id, end);
          results.push({ user_id: p.user_id, ok: true });
        } catch {
          results.push({ user_id: p.user_id, ok: false });
        }
      }
      return json({ mode: 'cron', results });
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader) return json({ error: 'Sessão necessária.' }, 401);
    const user = userClient(authHeader);
    const { data: u, error: uErr } = await user.auth.getUser();
    if (uErr || !u.user) return json({ error: 'Sessão inválida.' }, 401);
    const review = await reviewFor(user as unknown as ReturnType<typeof serviceClient>, u.user.id, end);
    return json({ mode: 'manual', ...review });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Erro na análise semanal.' }, 500);
  }
});
