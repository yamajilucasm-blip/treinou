// Metas nutricionais (Mifflin-St Jeor + fator de atividade). Funções puras.

export const DEFICIT_RECOMP = 0.15; // déficit moderado de ~15%
export const PROTEIN_G_PER_KG = 2.0;
export const FAT_SHARE_OF_KCAL = 0.25;
export const WATER_ML_PER_KG = 35;
export const WATER_EXTRA_ML_PER_WORKOUT = 500;
export const HEAVY_DAY_EXTRA_CARB_G = 60;

export interface TargetsInput {
  sex: 'masculino' | 'feminino' | 'outro';
  weightKg: number;
  heightCm: number;
  ageYears: number;
  /** Treinos por semana na sua agenda real (jiu-jitsu, tênis, academia, mobilidade). */
  workoutsPerWeek: number;
}

export interface Macros {
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
  water_ml: number;
}

export interface TargetsBreakdown extends Macros {
  bmr: number;
  activityFactor: number;
  tdee: number;
  deficitKcal: number;
}

/** TMB (Mifflin-St Jeor). Para "outro" usa a média entre masculino e feminino. */
export function mifflinStJeor(sex: TargetsInput['sex'], weightKg: number, heightCm: number, ageYears: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  if (sex === 'masculino') return base + 5;
  if (sex === 'feminino') return base - 161;
  return base - 78;
}

/** Fator de atividade pela frequência real de treinos por semana. */
export function activityFactor(workoutsPerWeek: number): number {
  if (workoutsPerWeek <= 2) return 1.375;
  if (workoutsPerWeek <= 4) return 1.55;
  if (workoutsPerWeek <= 6) return 1.65;
  return 1.725;
}

export function calculateTargets(input: TargetsInput): TargetsBreakdown {
  const bmr = mifflinStJeor(input.sex, input.weightKg, input.heightCm, input.ageYears);
  const factor = activityFactor(input.workoutsPerWeek);
  const tdee = bmr * factor;
  const kcal = Math.round(tdee * (1 - DEFICIT_RECOMP));

  const protein_g = Math.round(PROTEIN_G_PER_KG * input.weightKg);
  const fat_g = Math.round((kcal * FAT_SHARE_OF_KCAL) / 9);
  const carb_g = Math.max(0, Math.round((kcal - protein_g * 4 - fat_g * 9) / 4));
  const water_ml = Math.round(WATER_ML_PER_KG * input.weightKg);

  return {
    bmr: Math.round(bmr),
    activityFactor: factor,
    tdee: Math.round(tdee),
    deficitKcal: Math.round(tdee) - kcal,
    kcal,
    protein_g,
    carb_g,
    fat_g,
    water_ml,
  };
}

/** Ajusta as metas do dia: carboidrato extra em treino pesado, água extra por treino. */
export function dayTargets(base: Macros, opts: { workoutsToday: number; heavyToday: boolean }): Macros {
  return {
    kcal: base.kcal + (opts.heavyToday ? HEAVY_DAY_EXTRA_CARB_G * 4 : 0),
    protein_g: base.protein_g,
    carb_g: base.carb_g + (opts.heavyToday ? HEAVY_DAY_EXTRA_CARB_G : 0),
    fat_g: base.fat_g,
    water_ml: base.water_ml + opts.workoutsToday * WATER_EXTRA_ML_PER_WORKOUT,
  };
}

/** Idade em anos completos numa data de referência (AAAA-MM-DD). */
export function ageOn(birthDate: string, refDate: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [ry, rm, rd] = refDate.split('-').map(Number);
  let age = ry - by;
  if (rm < bm || (rm === bm && rd < bd)) age -= 1;
  return age;
}
