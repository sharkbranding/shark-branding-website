import { describe, expect, it } from 'vitest';
import { addReps, ageFrom, bmi, bmiCategory, bmr, calculate, roundLoad } from './calories';

describe('kalkulačka kalórií', () => {
  it('BMI a kategória', () => {
    expect(bmi(70, 175)).toBeCloseTo(22.86, 2);
    expect(bmiCategory(22.9).label).toBe('normálna hmotnosť');
    expect(bmiCategory(27).label).toBe('nadváha');
  });
  it('Mifflin-St Jeor', () => {
    expect(bmr('m', 80, 180, 30)).toBe(1780);
    expect(bmr('f', 60, 165, 30)).toBeCloseTo(1320.25, 2);
  });
  it('vek z dátumu narodenia', () => {
    expect(ageFrom('1990-12-03', '2026-12-02')).toBe(35);
    expect(ageFrom('1990-12-02', '2026-12-02')).toBe(36);
  });
  it('odporúčaný príjem podľa cieľa a prepísanie trénerom', () => {
    const p = { sex: 'f' as const, weightKg: 70, heightCm: 168, age: 32, activity: 1.55, goal: 'lose' as const };
    const r = calculate(p);
    expect(r.bmr).toBe(1429); // 10·70 + 6,25·168 − 5·32 − 161
    expect(r.tdee).toBe(2215);
    expect(r.target).toBe(1770); // −20 %
    expect(r.protein).toBe(154);
    expect(r.fat).toBe(63);
    expect(r.carbs).toBe(Math.round((1770 - 154 * 4 - 63 * 9) / 4));
    expect(calculate(p, 1600).target).toBe(1600);
  });
});

describe('progresia', () => {
  it('opakovania a zaokrúhlenie záťaže', () => {
    expect(addReps('8-10', 1)).toBe('9-11');
    expect(addReps('10/nohu', 2)).toBe('12/nohu');
    expect(addReps('5', 0)).toBe('5');
    expect(roundLoad(61.9)).toBe(62.5);
    expect(roundLoad(11.3)).toBe(11.5);
  });
});
