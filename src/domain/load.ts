// Carga de treino: funções puras (sem banco, sem tela) para poder testar.

export type Intensity = 'leve' | 'moderado' | 'pesado';

/** Fator de intensidade usado na carga do treino. */
export const INTENSITY_FACTOR: Record<Intensity, number> = {
  leve: 3,
  moderado: 5,
  pesado: 8,
};

export interface SessionLike {
  /** Data do treino no formato AAAA-MM-DD. */
  date: string;
  durationMin: number;
  intensity: Intensity;
}

/** Carga de uma sessão = duração (min) × fator de intensidade. */
export function sessionLoad(durationMin: number, intensity: Intensity): number {
  return durationMin * INTENSITY_FACTOR[intensity];
}

/** Diferença em dias entre duas datas AAAA-MM-DD (b - a). */
export function daysBetween(a: string, b: string): number {
  const da = Date.UTC(...splitDate(a));
  const db = Date.UTC(...splitDate(b));
  return Math.round((db - da) / 86_400_000);
}

function splitDate(iso: string): [number, number, number] {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return [y, m - 1, d];
}

/** Carga aguda: soma das cargas dos últimos 7 dias (inclui hoje). */
export function acuteLoad(sessions: SessionLike[], today: string): number {
  return sumLoad(sessions, today, 0, 6);
}

/** Carga crônica: média semanal dos últimos 28 dias (soma / 4). */
export function chronicLoad(sessions: SessionLike[], today: string): number {
  return sumLoad(sessions, today, 0, 27) / 4;
}

function sumLoad(sessions: SessionLike[], today: string, minAgo: number, maxAgo: number): number {
  let total = 0;
  for (const s of sessions) {
    const ago = daysBetween(s.date, today);
    if (ago >= minAgo && ago <= maxAgo) {
      total += sessionLoad(s.durationMin, s.intensity);
    }
  }
  return total;
}

/** Razão aguda/crônica. Null quando não há histórico crônico suficiente. */
export function acwr(acute: number, chronic: number): number | null {
  if (chronic <= 0) return null;
  return Math.round((acute / chronic) * 100) / 100;
}

export type AcwrZone = 'sem-dados' | 'baixa' | 'segura' | 'alta' | 'risco';

export function acwrZone(ratio: number | null): AcwrZone {
  if (ratio === null) return 'sem-dados';
  if (ratio < 0.8) return 'baixa';
  if (ratio <= 1.3) return 'segura';
  if (ratio <= 1.5) return 'alta';
  return 'risco';
}

/** Quantos dias seguidos (até hoje, inclusive) houve treino. */
export function consecutiveTrainingDays(sessions: SessionLike[], today: string): number {
  const dates = new Set(sessions.map((s) => s.date.slice(0, 10)));
  let count = 0;
  let cursor = today;
  while (dates.has(cursor)) {
    count += 1;
    cursor = shiftDate(cursor, -1);
  }
  return count;
}

export function shiftDate(iso: string, days: number): string {
  const [y, m, d] = splitDate(iso);
  const dt = new Date(Date.UTC(y, m, d + days));
  return dt.toISOString().slice(0, 10);
}
