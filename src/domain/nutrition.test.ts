import { describe, expect, it } from 'vitest';
import { activityFactor, ageOn, calculateTargets, dayTargets, mifflinStJeor } from './nutrition';

describe('metas nutricionais', () => {
  it('Mifflin-St Jeor para homem', () => {
    // 10×88 + 6.25×168 − 5×31 + 5 = 880 + 1050 − 155 + 5 = 1780
    expect(mifflinStJeor('masculino', 88, 168, 31)).toBe(1780);
  });

  it('fator de atividade cresce com a frequência de treinos', () => {
    expect(activityFactor(2)).toBe(1.375);
    expect(activityFactor(4)).toBe(1.55);
    expect(activityFactor(8)).toBe(1.725);
  });

  it('déficit de ~15%, proteína 2 g/kg, gordura 25% das kcal', () => {
    const t = calculateTargets({ sex: 'masculino', weightKg: 88, heightCm: 168, ageYears: 31, workoutsPerWeek: 8 });
    expect(t.deficitKcal / t.tdee).toBeGreaterThan(0.14);
    expect(t.deficitKcal / t.tdee).toBeLessThan(0.16);
    expect(t.protein_g).toBe(176);
    expect(t.fat_g * 9).toBeCloseTo(t.kcal * 0.25, -1);
    expect(t.protein_g * 4 + t.carb_g * 4 + t.fat_g * 9).toBeCloseTo(t.kcal, -1);
    expect(t.water_ml).toBe(3080);
  });

  it('dia de treino pesado soma carboidrato e água por treino', () => {
    const base = { kcal: 2000, protein_g: 176, carb_g: 200, fat_g: 55, water_ml: 3080 };
    const d = dayTargets(base, { workoutsToday: 2, heavyToday: true });
    expect(d.carb_g).toBe(260);
    expect(d.water_ml).toBe(4080);
  });

  it('idade em anos completos', () => {
    expect(ageOn('1995-06-15', '2026-12-18')).toBe(31);
    expect(ageOn('1995-12-19', '2026-12-18')).toBe(30);
  });
});
