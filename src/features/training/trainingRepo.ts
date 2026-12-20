import { supabase } from '../../lib/supabase';
import { addDaysISO } from '../../lib/dates';
import { writeOrQueue } from '../../lib/offlineQueue';
import type { Intensity, SessionLike } from '../../domain/load';

export const MODALITIES_DEFAULT = ['Jiu-jitsu', 'Tênis', 'Academia', 'Mobilidade'] as const;

export interface WorkoutRow {
  id: string;
  workout_date: string;
  modality: string;
  duration_min: number;
  intensity: Intensity;
  note: string;
  template_id: string | null;
}

export interface TemplateExercise {
  id: string;
  name: string;
  target_sets: number;
  target_reps: string;
  target_weight_kg: number | null;
  sort_order: number;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  exercises: TemplateExercise[];
}

export interface SetRow {
  exercise: string;
  set_number: number;
  reps: number | null;
  weight_kg: number | null;
}

export interface CheckinRow {
  checkin_date: string;
  sleep_hours: number;
  sleep_quality: number;
  energy: number;
  muscle_soreness: number;
  mood: number;
  stress: number;
}

export interface PainRow {
  id: string;
  region: string;
  intensity: number;
  note: string;
  logged_on: string;
}

// Lê o usuário da sessão local (funciona sem internet).
const uid = async () => {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sessão expirada. Entre de novo.');
  return data.session.user.id;
};

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

/** Treinos dos últimos 35 dias — base para carga aguda/crônica e dias seguidos. */
export async function fetchRecentWorkouts(today: string): Promise<WorkoutRow[]> {
  const since = addDaysISO(today, -35);
  return check(
    await supabase
      .from('workouts')
      .select('id, workout_date, modality, duration_min, intensity, note, template_id')
      .gte('workout_date', since)
      .lte('workout_date', today)
      .order('workout_date', { ascending: false }),
  );
}

export function toSessionLike(rows: WorkoutRow[]): SessionLike[] {
  return rows.map((r) => ({ date: r.workout_date, durationMin: r.duration_min, intensity: r.intensity }));
}

export async function createWorkout(input: {
  workout_date: string;
  modality: string;
  duration_min: number;
  intensity: Intensity;
  note: string;
  template_id?: string | null;
  sets?: SetRow[];
}): Promise<WorkoutRow> {
  const userId = await uid();
  const { sets, ...workout } = input;
  const id = crypto.randomUUID();
  const row: WorkoutRow = { ...workout, template_id: workout.template_id ?? null, id };
  await writeOrQueue({
    kind: 'insert',
    table: 'workouts',
    payload: { ...workout, template_id: row.template_id, id, user_id: userId },
  });
  if (sets && sets.length > 0) {
    await writeOrQueue({
      kind: 'insert',
      table: 'exercise_sets',
      payload: sets.map((s) => ({ ...s, workout_id: id, user_id: userId })) as unknown as Record<string, unknown>,
    });
  }
  return row;
}

export async function deleteWorkout(id: string): Promise<void> {
  check(await supabase.from('workouts').delete().eq('id', id));
}

/** Última carga/repetições usadas por exercício (a partir da sessão mais recente). */
export async function lastSetsByExercise(exerciseNames: string[]): Promise<Record<string, SetRow[]>> {
  if (exerciseNames.length === 0) return {};
  const rows = check<(SetRow & { exercise: string; created_at: string; workout_id: string })[]>(
    await supabase
      .from('exercise_sets')
      .select('exercise, set_number, reps, weight_kg, created_at, workout_id')
      .in('exercise', exerciseNames)
      .order('created_at', { ascending: false })
      .limit(500),
  );
  const result: Record<string, SetRow[]> = {};
  const latestWorkout: Record<string, string> = {};
  for (const r of rows) {
    if (!latestWorkout[r.exercise]) latestWorkout[r.exercise] = r.workout_id;
    if (latestWorkout[r.exercise] !== r.workout_id) continue;
    (result[r.exercise] ??= []).push({
      exercise: r.exercise,
      set_number: r.set_number,
      reps: r.reps,
      weight_kg: r.weight_kg,
    });
  }
  for (const k of Object.keys(result)) result[k].sort((a, b) => a.set_number - b.set_number);
  return result;
}

/** Histórico de carga máxima por sessão, para o gráfico de evolução de um exercício. */
export async function exerciseHistory(exercise: string): Promise<{ date: string; maxKg: number }[]> {
  const rows = check<{ weight_kg: number | null; created_at: string; workout_id: string }[]>(
    await supabase
      .from('exercise_sets')
      .select('weight_kg, created_at, workout_id')
      .eq('exercise', exercise)
      .order('created_at', { ascending: true })
      .limit(400),
  );
  const byWorkout = new Map<string, { date: string; maxKg: number }>();
  for (const r of rows) {
    if (r.weight_kg === null) continue;
    const cur = byWorkout.get(r.workout_id);
    const date = r.created_at.slice(0, 10);
    if (!cur || r.weight_kg > cur.maxKg) byWorkout.set(r.workout_id, { date, maxKg: r.weight_kg });
  }
  return [...byWorkout.values()];
}

export async function listTemplates(): Promise<WorkoutTemplate[]> {
  const templates = check<{ id: string; name: string }[]>(
    await supabase.from('workout_templates').select('id, name').order('created_at'),
  );
  const exercises = check<(TemplateExercise & { template_id: string })[]>(
    await supabase
      .from('template_exercises')
      .select('id, name, target_sets, target_reps, target_weight_kg, sort_order, template_id')
      .order('sort_order'),
  );
  return templates.map((t) => ({
    id: t.id,
    name: t.name,
    exercises: exercises.filter((e) => e.template_id === t.id),
  }));
}

export async function createTemplate(name: string, exercises: Omit<TemplateExercise, 'id'>[]): Promise<void> {
  const userId = await uid();
  const t = check<{ id: string }>(
    await supabase.from('workout_templates').insert({ name, user_id: userId }).select('id').single(),
  );
  if (exercises.length) {
    check(
      await supabase.from('template_exercises').insert(
        exercises.map((e) => ({ ...e, template_id: t.id, user_id: userId })),
      ),
    );
  }
}

export async function deleteTemplate(id: string): Promise<void> {
  check(await supabase.from('workout_templates').delete().eq('id', id));
}

export async function getCheckin(date: string): Promise<CheckinRow | null> {
  return check(
    await supabase
      .from('daily_checkins')
      .select('checkin_date, sleep_hours, sleep_quality, energy, muscle_soreness, mood, stress')
      .eq('checkin_date', date)
      .maybeSingle(),
  );
}

export async function upsertCheckin(row: CheckinRow): Promise<void> {
  const userId = await uid();
  await writeOrQueue({
    kind: 'upsert',
    table: 'daily_checkins',
    payload: { ...row, user_id: userId, updated_at: new Date().toISOString() },
    onConflict: 'user_id,checkin_date',
  });
}

/** Dores registradas nos últimos 2 dias (usadas no score de prontidão). */
export async function recentPains(today: string): Promise<PainRow[]> {
  return check(
    await supabase
      .from('pain_logs')
      .select('id, region, intensity, note, logged_on')
      .gte('logged_on', addDaysISO(today, -2))
      .order('created_at', { ascending: false }),
  );
}

export async function addPain(input: { region: string; intensity: number; note: string; logged_on: string }) {
  const userId = await uid();
  await writeOrQueue({ kind: 'insert', table: 'pain_logs', payload: { ...input, user_id: userId } });
}

export async function getWeeklyPlan(): Promise<{ weekday: number; modality: string }[]> {
  return check(await supabase.from('weekly_plan').select('weekday, modality'));
}

export async function setWeeklyPlan(weekday: number, modalities: string[]): Promise<void> {
  const userId = await uid();
  check(await supabase.from('weekly_plan').delete().eq('weekday', weekday));
  if (modalities.length) {
    check(
      await supabase
        .from('weekly_plan')
        .insert(modalities.map((modality) => ({ weekday, modality, user_id: userId }))),
    );
  }
}
