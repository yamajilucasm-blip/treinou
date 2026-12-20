import { describe, expect, it } from 'vitest';
import { computeReadiness, suggestionFromScore, type ReadinessInput } from './readiness';

const base: ReadinessInput = {
  sleepHours: 7.5,
  sleepQuality: 5,
  sleepGoalH: 7.5,
  energy: 5,
  muscleSoreness: 1,
  mood: 5,
  stress: 1,
  acwrRatio: 1.0,
  consecutiveDays: 1,
  painByRegion: {},
};

describe('prontidão', () => {
  it('dia ótimo sugere treinar forte', () => {
    const r = computeReadiness(base);
    expect(r.score).toBe(100);
    expect(r.suggestion).toBe('Treinar forte');
    expect(r.avoidImpact).toBe(false);
  });

  it('5h de sono com carga alta gera motivos claros', () => {
    const r = computeReadiness({ ...base, sleepHours: 5, acwrRatio: 1.4 });
    expect(r.reasons.join(' ')).toContain('5h');
    expect(r.reasons.join(' ')).toContain('40%');
  });

  it('dor no joelho ≥ 6 força no máximo "Pegar leve" e bloqueia impacto', () => {
    const r = computeReadiness({ ...base, painByRegion: { joelho: 6 } });
    expect(r.suggestion).toBe('Pegar leve');
    expect(r.avoidImpact).toBe(true);
  });

  it('dor no joelho abaixo do limite não bloqueia', () => {
    const r = computeReadiness({ ...base, painByRegion: { joelho: 3 } });
    expect(r.avoidImpact).toBe(false);
  });

  it('sem dados de check-in ainda calcula com o que existe', () => {
    const r = computeReadiness({ ...base, energy: null, muscleSoreness: null, mood: null, stress: null });
    expect(r.components.checkin).toBeNull();
    expect(r.score).toBeGreaterThan(0);
  });

  it('faixas de sugestão', () => {
    expect(suggestionFromScore(80)).toBe('Treinar forte');
    expect(suggestionFromScore(60)).toBe('Treinar moderado');
    expect(suggestionFromScore(40)).toBe('Pegar leve');
    expect(suggestionFromScore(10)).toBe('Descanso ou só mobilidade');
  });
});
