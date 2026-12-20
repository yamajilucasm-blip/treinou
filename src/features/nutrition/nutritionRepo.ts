import { supabase } from '../../lib/supabase';
import { addDaysISO } from '../../lib/dates';
import { writeOrQueue } from '../../lib/offlineQueue';
import type { Macros } from '../../domain/nutrition';

export type MealType = 'cafe' | 'almoco' | 'lanche' | 'jantar' | 'pre_treino' | 'pos_treino';

export const MEAL_TYPES: { value: MealType; label: string }[] = [
  { value: 'cafe', label: 'Café' },
  { value: 'almoco', label: 'Almoço' },
  { value: 'lanche', label: 'Lanche' },
  { value: 'jantar', label: 'Jantar' },
  { value: 'pre_treino', label: 'Pré-treino' },
  { value: 'pos_treino', label: 'Pós-treino' },
];

export interface MealRow {
  id: string;
  meal_date: string;
  meal_type: MealType;
  photo_path: string | null;
  total_kcal: number;
  total_protein_g: number;
  total_carb_g: number;
  total_fat_g: number;
  confidence: 'baixa' | 'media' | 'alta' | null;
  created_at: string;
}

export interface MealItemRow {
  id: string;
  meal_id: string;
  name: string;
  portion: string;
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
}

export interface SupplementRow {
  id: string;
  name: string;
  dose: string;
  schedule: string;
  remind_at: string | null;
  active: boolean;
}

export interface AnalysisItem {
  name: string;
  portion: string;
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
}

export interface Analysis {
  items: AnalysisItem[];
  total: { kcal: number; protein_g: number; carb_g: number; fat_g: number };
  confidence: 'baixa' | 'media' | 'alta';
  notes: string;
}

const check = <T,>(res: { data: T | null; error: { message: string } | null }): T => {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
};

// Lê o usuário da sessão local (funciona sem internet).
const uid = async () => {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sessão expirada. Entre de novo.');
  return data.session.user.id;
};

// ---------- Metas ----------
export async function getLatestTargets(): Promise<(Macros & { source: string; bmr?: number; tdee?: number }) | null> {
  return check(
    await supabase
      .from('nutrition_targets')
      .select('kcal, protein_g, carb_g, fat_g, water_ml, source')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ) as (Macros & { source: string }) | null;
}

export async function saveTargets(t: Macros & { source: 'calculado' | 'manual' }): Promise<void> {
  const userId = await uid();
  check(await supabase.from('nutrition_targets').insert({ ...t, user_id: userId }));
}

// ---------- Refeições ----------
export async function listMealsOn(date: string): Promise<MealRow[]> {
  return check(
    await supabase
      .from('meals')
      .select('id, meal_date, meal_type, photo_path, total_kcal, total_protein_g, total_carb_g, total_fat_g, confidence, created_at')
      .eq('meal_date', date)
      .order('created_at'),
  );
}

export async function listMealItems(mealId: string): Promise<MealItemRow[]> {
  return check(
    await supabase
      .from('meal_items')
      .select('id, meal_id, name, portion, kcal, protein_g, carb_g, fat_g')
      .eq('meal_id', mealId)
      .order('created_at'),
  );
}

export async function saveMealFromAnalysis(input: {
  meal_date: string;
  meal_type: MealType;
  photo_path: string | null;
  analysis: Analysis;
}): Promise<string> {
  const userId = await uid();
  const { analysis } = input;
  const meal = check<{ id: string }>(
    await supabase
      .from('meals')
      .insert({
        user_id: userId,
        meal_date: input.meal_date,
        meal_type: input.meal_type,
        photo_path: input.photo_path,
        total_kcal: analysis.total.kcal,
        total_protein_g: analysis.total.protein_g,
        total_carb_g: analysis.total.carb_g,
        total_fat_g: analysis.total.fat_g,
        confidence: analysis.confidence,
        ai_raw: analysis,
      })
      .select('id')
      .single(),
  );
  if (analysis.items.length) {
    check(await supabase.from('meal_items').insert(analysis.items.map((i) => ({ ...i, meal_id: meal.id, user_id: userId }))));
  }
  return meal.id;
}

/** Salva ajustes manuais: refaz itens e recalcula os totais da refeição. */
export async function replaceMealItems(mealId: string, items: Omit<MealItemRow, 'id' | 'meal_id'>[]): Promise<void> {
  const userId = await uid();
  check(await supabase.from('meal_items').delete().eq('meal_id', mealId));
  if (items.length) {
    check(await supabase.from('meal_items').insert(items.map((i) => ({ ...i, meal_id: mealId, user_id: userId }))));
  }
  const sum = (k: keyof Omit<MealItemRow, 'id' | 'meal_id' | 'name' | 'portion'>) =>
    items.reduce((a, i) => a + Number(i[k]), 0);
  check(
    await supabase
      .from('meals')
      .update({
        total_kcal: sum('kcal'),
        total_protein_g: sum('protein_g'),
        total_carb_g: sum('carb_g'),
        total_fat_g: sum('fat_g'),
        confidence: null,
      })
      .eq('id', mealId),
  );
}

export async function deleteMeal(id: string): Promise<void> {
  check(await supabase.from('meals').delete().eq('id', id));
}

export async function uploadMealPhoto(path: string, blob: Blob): Promise<void> {
  check(await supabase.storage.from('meal-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
}

/** Analisa uma foto (photoPath) ou uma descrição em texto/áudio transcrito (description). */
export async function analyzeMeal(
  input: { photoPath?: string; description?: string },
  mealType: MealType,
): Promise<Analysis> {
  const { data, error } = await supabase.functions.invoke('analyze-meal', {
    body: { photoPath: input.photoPath, description: input.description, mealType },
  });
  if (error) throw new Error(await readFunctionError(error));
  return data as Analysis;
}

async function readFunctionError(err: unknown): Promise<string> {
  const ctx = (err as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = (await ctx.json()) as { error?: string; detail?: string };
      if (body.error) return body.detail ? `${body.error} (${body.detail.slice(0, 200)})` : body.error;
    } catch {
      /* segue para a mensagem padrão */
    }
  }
  return 'Não consegui analisar a foto. Tente de novo.';
}

export async function signedPhotoUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('meal-photos').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

// ---------- Água ----------
export async function sumWaterOn(date: string): Promise<number> {
  const rows = check<{ amount_ml: number }[]>(
    await supabase
      .from('water_logs')
      .select('amount_ml')
      .gte('logged_at', `${date}T00:00:00-03:00`)
      .lt('logged_at', `${addDaysISO(date, 1)}T00:00:00-03:00`),
  );
  return rows.reduce((a, r) => a + r.amount_ml, 0);
}

export async function addWater(amountMl: number): Promise<'sent' | 'queued'> {
  const userId = await uid();
  return writeOrQueue({ kind: 'insert', table: 'water_logs', payload: { amount_ml: amountMl, user_id: userId } });
}

// ---------- Suplementos ----------
export async function listSupplements(): Promise<SupplementRow[]> {
  return check(
    await supabase.from('supplements').select('id, name, dose, schedule, remind_at, active').eq('active', true).order('created_at'),
  );
}

export async function addSupplement(s: Omit<SupplementRow, 'id' | 'active'>): Promise<void> {
  const userId = await uid();
  check(await supabase.from('supplements').insert({ ...s, user_id: userId }));
}

export async function removeSupplement(id: string): Promise<void> {
  check(await supabase.from('supplements').update({ active: false }).eq('id', id));
}

export async function takenSupplementIds(date: string): Promise<string[]> {
  const rows = check<{ supplement_id: string }[]>(
    await supabase.from('supplement_logs').select('supplement_id').eq('taken_on', date),
  );
  return rows.map((r) => r.supplement_id);
}

export async function setSupplementTaken(supplementId: string, date: string, taken: boolean): Promise<void> {
  const userId = await uid();
  if (taken) {
    await writeOrQueue({
      kind: 'upsert',
      table: 'supplement_logs',
      payload: { supplement_id: supplementId, taken_on: date, user_id: userId },
      onConflict: 'supplement_id,taken_on',
    });
  } else {
    await writeOrQueue({ kind: 'delete', table: 'supplement_logs', match: { supplement_id: supplementId, taken_on: date } });
  }
}

/** Dias seguidos (até hoje) com todos os suplementos ativos marcados. */
export async function supplementStreak(today: string, activeIds: string[]): Promise<number> {
  if (activeIds.length === 0) return 0;
  const since = addDaysISO(today, -60);
  const rows = check<{ supplement_id: string; taken_on: string }[]>(
    await supabase.from('supplement_logs').select('supplement_id, taken_on').gte('taken_on', since),
  );
  let streak = 0;
  let cursor = today;
  for (let i = 0; i < 60; i++) {
    const day = rows.filter((r) => r.taken_on === cursor).map((r) => r.supplement_id);
    const complete = activeIds.every((id) => day.includes(id));
    if (!complete) {
      if (cursor === today) {
        cursor = addDaysISO(cursor, -1);
        continue;
      }
      break;
    }
    streak += 1;
    cursor = addDaysISO(cursor, -1);
  }
  return streak;
}
