// Score de prontidão (0–100) e sugestão do dia. Funções puras.
// Pesos e limites ficam aqui, em constantes, para você ajustar quando quiser.

import { acwrZone, type AcwrZone } from './load';

export const READINESS_WEIGHTS = {
  sono: 0.3,
  checkin: 0.3,
  carga: 0.25,
  dor: 0.15,
} as const;

export const SLEEP_GOAL_DEFAULT_H = 7.5;
/** Dor localizada (0–10) no joelho a partir da qual a sugestão fica no máximo "Pegar leve". */
export const KNEE_PAIN_LIMIT = 6;

export type Suggestion = 'Treinar forte' | 'Treinar moderado' | 'Pegar leve' | 'Descanso ou só mobilidade';

export interface ReadinessInput {
  sleepHours: number | null;
  sleepQuality: number | null; // 1–5
  sleepGoalH: number;
  energy: number | null; // 1–5
  muscleSoreness: number | null; // 1–5 (5 = muita dor, pior)
  mood: number | null; // 1–5
  stress: number | null; // 1–5 (5 = muito estresse, pior)
  acwrRatio: number | null;
  consecutiveDays: number;
  /** Maior dor localizada registrada nos últimos 2 dias, por região. */
  painByRegion: Record<string, number>;
}

export interface ReadinessResult {
  score: number;
  suggestion: Suggestion;
  reasons: string[];
  /** true quando a dor no joelho bloqueia jiu-jitsu e tênis naquele dia. */
  avoidImpact: boolean;
  components: { sono: number | null; checkin: number | null; carga: number | null; dor: number | null };
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const scale15 = (v: number) => ((v - 1) / 4) * 100; // 1→0, 5→100

export function sleepScore(hours: number | null, quality: number | null, goal: number): number | null {
  if (hours === null || quality === null) return null;
  const hoursPart = clamp(hours / goal, 0, 1) * 100;
  return Math.round(0.6 * hoursPart + 0.4 * scale15(quality));
}

export function checkinScore(energy: number | null, soreness: number | null, mood: number | null, stress: number | null): number | null {
  if ([energy, soreness, mood, stress].some((v) => v === null)) return null;
  const parts = [scale15(energy!), scale15(6 - soreness!), scale15(mood!), scale15(6 - stress!)];
  return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
}

export function loadScore(ratio: number | null): number | null {
  const zone: AcwrZone = acwrZone(ratio);
  switch (zone) {
    case 'sem-dados':
      return null;
    case 'segura':
      return 100;
    case 'baixa':
      return 80;
    case 'alta':
      return 60;
    case 'risco':
      return 20;
  }
}

export function painScore(painByRegion: Record<string, number>): number | null {
  const values = Object.values(painByRegion);
  if (values.length === 0) return null;
  return Math.round(clamp(100 - Math.max(...values) * 10, 0, 100));
}

export function computeReadiness(input: ReadinessInput): ReadinessResult {
  const components = {
    sono: sleepScore(input.sleepHours, input.sleepQuality, input.sleepGoalH),
    checkin: checkinScore(input.energy, input.muscleSoreness, input.mood, input.stress),
    carga: loadScore(input.acwrRatio),
    dor: painScore(input.painByRegion),
  };

  // Média ponderada só com os componentes que têm dado (pesos se renormalizam).
  let weighted = 0;
  let totalWeight = 0;
  for (const key of Object.keys(components) as (keyof typeof components)[]) {
    const value = components[key];
    if (value === null) continue;
    weighted += value * READINESS_WEIGHTS[key];
    totalWeight += READINESS_WEIGHTS[key];
  }
  const score = totalWeight === 0 ? 0 : Math.round(weighted / totalWeight);

  const kneePain = painByRegion('joelho', input.painByRegion);
  const reasons: string[] = [];

  if (input.sleepHours !== null && input.sleepHours < input.sleepGoalH - 1) {
    reasons.push(`Você dormiu ${formatH(input.sleepHours)} (meta ${formatH(input.sleepGoalH)}).`);
  }
  if (input.acwrRatio !== null && input.acwrRatio > 1.3) {
    const pct = Math.round((input.acwrRatio - 1) * 100);
    reasons.push(`Sua carga da semana está ${pct}% acima da média recente.`);
  }
  if (input.consecutiveDays >= 5) {
    reasons.push(`${input.consecutiveDays} dias seguidos treinando sem descanso.`);
  }
  if (kneePain >= KNEE_PAIN_LIMIT) {
    reasons.push(`Dor no joelho em ${kneePain}/10. Evite impacto hoje.`);
  }

  let suggestion = suggestionFromScore(score);
  let avoidImpact = false;
  if (kneePain >= KNEE_PAIN_LIMIT) {
    avoidImpact = true;
    // ORDER vai do mais intenso (índice 0) ao mais leve: corta se estiver mais intenso que "Pegar leve".
    if (rank(suggestion) < rank('Pegar leve')) suggestion = 'Pegar leve';
  }
  if (reasons.length === 0) {
    reasons.push(
      suggestion === 'Treinar forte'
        ? 'Sono, energia e carga estão bem equilibrados.'
        : 'Sinais mistos: ouça o corpo durante o treino.',
    );
  }

  return { score, suggestion, reasons: reasons.slice(0, 2), avoidImpact, components };
}

export function suggestionFromScore(score: number): Suggestion {
  if (score >= 75) return 'Treinar forte';
  if (score >= 55) return 'Treinar moderado';
  if (score >= 35) return 'Pegar leve';
  return 'Descanso ou só mobilidade';
}

const ORDER: Suggestion[] = ['Treinar forte', 'Treinar moderado', 'Pegar leve', 'Descanso ou só mobilidade'];
function rank(s: Suggestion): number {
  return ORDER.indexOf(s);
}

function painByRegion(region: string, map: Record<string, number>): number {
  return map[region] ?? 0;
}

function formatH(h: number): string {
  return `${String(h).replace('.', ',')}h`;
}
