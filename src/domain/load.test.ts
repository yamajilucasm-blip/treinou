import { describe, expect, it } from 'vitest';
import { acuteLoad, acwr, acwrZone, chronicLoad, consecutiveTrainingDays, sessionLoad, shiftDate } from './load';

describe('carga do treino', () => {
  it('duração × fator de intensidade', () => {
    expect(sessionLoad(60, 'leve')).toBe(180);
    expect(sessionLoad(60, 'moderado')).toBe(300);
    expect(sessionLoad(60, 'pesado')).toBe(480);
  });

  it('aguda soma 7 dias (inclui hoje) e crônica é a média semanal de 28 dias', () => {
    const today = '2026-12-18';
    const sessions = [
      { date: '2026-12-18', durationMin: 60, intensity: 'moderado' as const }, // 300, dentro dos 7
      { date: '2026-12-12', durationMin: 60, intensity: 'moderado' as const }, // 300, dentro dos 7
      { date: '2026-12-11', durationMin: 60, intensity: 'moderado' as const }, // 300, fora dos 7, dentro dos 28
    ];
    expect(acuteLoad(sessions, today)).toBe(600);
    expect(chronicLoad(sessions, today)).toBe(225); // 900 / 4
  });

  it('razão aguda/crônica e zonas', () => {
    expect(acwr(100, 0)).toBeNull();
    expect(acwr(120, 100)).toBe(1.2);
    expect(acwrZone(null)).toBe('sem-dados');
    expect(acwrZone(0.7)).toBe('baixa');
    expect(acwrZone(1.0)).toBe('segura');
    expect(acwrZone(1.4)).toBe('alta');
    expect(acwrZone(1.6)).toBe('risco');
  });

  it('dias seguidos de treino até hoje', () => {
    const today = '2026-12-18';
    const sessions = [
      { date: '2026-12-18', durationMin: 1, intensity: 'leve' as const },
      { date: '2026-12-17', durationMin: 1, intensity: 'leve' as const },
      { date: '2026-12-16', durationMin: 1, intensity: 'leve' as const },
      { date: '2026-12-14', durationMin: 1, intensity: 'leve' as const },
    ];
    expect(consecutiveTrainingDays(sessions, today)).toBe(3);
    expect(shiftDate('2026-12-01', -1)).toBe('2026-11-30');
  });
});
