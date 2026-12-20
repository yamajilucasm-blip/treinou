import { supabase } from '../../lib/supabase';
import { addDaysISO, todayISO } from '../../lib/dates';
import { getOrCreateProfile } from '../profile/profileRepo';
import { getWeeklyPlan } from '../training/trainingRepo';
import { calculateTargets, ageOn } from '../../domain/nutrition';
import { saveTargets } from '../nutrition/nutritionRepo';
import { uuid } from '../../lib/image';
import { DEFAULT_BODY } from '../profile/profileSeed';

export interface WeightRow {
  weighed_on: string;
  weight_kg: number;
}

export interface PainHistoryRow {
  region: string;
  intensity: number;
  logged_on: string;
}

export interface ProgressPhotoRow {
  id: string;
  taken_on: string;
  angle: 'frente' | 'lado' | 'costas';
  storage_path: string;
}

const check = <T,>(res: { data: T | null; error: { message: string } | null }): T => {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
};

const uid = async () => {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Sessão expirada. Entre de novo.');
  return data.user.id;
};

export async function listWeights(sinceDays = 180): Promise<WeightRow[]> {
  return check(
    await supabase
      .from('body_weights')
      .select('weighed_on, weight_kg')
      .gte('weighed_on', addDaysISO(todayISO(), -sinceDays))
      .order('weighed_on', { ascending: true }),
  );
}

/** Registra o peso do dia (um por dia) e recalcula as metas automaticamente. */
export async function saveWeight(weightKg: number, date: string): Promise<void> {
  const userId = await uid();
  check(
    await supabase
      .from('body_weights')
      .upsert({ user_id: userId, weighed_on: date, weight_kg: weightKg }, { onConflict: 'user_id,weighed_on' }),
  );
  await recalcTargetsFromProfile(userId, weightKg);
}

/** Recalcula metas com o peso mais novo e salva como "calculado". */
export async function recalcTargetsFromProfile(userId: string, weightKg?: number) {
  const profile = await getOrCreateProfile(userId);
  const plan = await getWeeklyPlan();
  const today = todayISO();
  const t = calculateTargets({
    sex: profile.sex ?? 'masculino',
    weightKg: weightKg ?? profile.weight_kg ?? DEFAULT_BODY.weightKg,
    heightCm: profile.height_cm ?? DEFAULT_BODY.heightCm,
    ageYears: ageOn(profile.birth_date ?? DEFAULT_BODY.birthDate, today),
    workoutsPerWeek: plan.length || 3,
  });
  await saveTargets({
    kcal: t.kcal,
    protein_g: t.protein_g,
    carb_g: t.carb_g,
    fat_g: t.fat_g,
    water_ml: t.water_ml,
    source: 'calculado',
  });
}

export async function painHistory(sinceDays = 60): Promise<PainHistoryRow[]> {
  return check(
    await supabase
      .from('pain_logs')
      .select('region, intensity, logged_on')
      .gte('logged_on', addDaysISO(todayISO(), -sinceDays))
      .order('logged_on', { ascending: true }),
  );
}

export async function listProgressPhotos(): Promise<ProgressPhotoRow[]> {
  return check(
    await supabase
      .from('progress_photos')
      .select('id, taken_on, angle, storage_path')
      .order('taken_on', { ascending: false }),
  );
}

export async function uploadProgressPhoto(file: Blob, date: string, angle: ProgressPhotoRow['angle']): Promise<void> {
  const userId = await uid();
  const path = `${userId}/${date}/${angle}-${uuid()}.jpg`;
  check(await supabase.storage.from('progress-photos').upload(path, file, { contentType: 'image/jpeg' }));
  check(
    await supabase.from('progress_photos').insert({ user_id: userId, taken_on: date, angle, storage_path: path }),
  );
}

export async function deleteProgressPhoto(row: ProgressPhotoRow): Promise<void> {
  await supabase.storage.from('progress-photos').remove([row.storage_path]);
  check(await supabase.from('progress_photos').delete().eq('id', row.id));
}

export async function progressPhotoUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('progress-photos').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
