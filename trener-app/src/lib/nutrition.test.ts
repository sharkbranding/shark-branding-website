import { describe, expect, it } from 'vitest';
import { allergenConflicts, itemNutrition, mealNutrition, shoppingList, sumTotals } from './nutrition';
import type { Food } from './types';

const food = (p: Partial<Food>): Food => ({
  id: p.id ?? 'f', trainer_id: null, name: p.name ?? 'Potravina', category: p.category ?? 'iné', basis: '100g', portion_name: null,
  portion_grams: null, kcal: 100, protein: 10, fat: 5, carbs: 20, values_state: 'raw', cooked_ratio: null, allergens: [], ...p,
});

const rice = food({ id: 'rice', name: 'Ryža', kcal: 350, protein: 8, fat: 1, carbs: 77, cooked_ratio: 2.5, category: 'obilniny' });
const chicken = food({ id: 'ch', name: 'Kura', kcal: 110, protein: 23, fat: 1.2, carbs: 0, cooked_ratio: 0.75, category: 'mäso' });
const bar = food({ id: 'bar', name: 'Tyčinka', basis: 'portion', portion_grams: 50, kcal: 200, protein: 15, fat: null, carbs: null, allergens: ['mlieko', 'orechy'] });
const foods = new Map([rice, chicken, bar].map((f) => [f.id, f]));

describe('prepočet pri zmene gramáže', () => {
  it('hodnoty sú úmerné gramáži (na 100 g)', () => {
    expect(itemNutrition(rice, 100, 'raw').kcal).toBeCloseTo(350);
    expect(itemNutrition(rice, 60, 'raw').kcal).toBeCloseTo(210);
    expect(itemNutrition(rice, 80, 'raw').carbs).toBeCloseTo(61.6);
  });

  it('jedlo aj deň sa prepočítajú po zmene gramáže', () => {
    const items = [{ food_id: 'rice', grams: 60, state: 'raw' as const }, { food_id: 'ch', grams: 150, state: 'raw' as const }];
    const before = mealNutrition(items, foods, 1);
    expect(before.kcal).toBeCloseTo(210 + 165);
    expect(before.protein).toBeCloseTo(4.8 + 34.5);
    items[1] = { ...items[1], grams: 200 };
    const after = mealNutrition(items, foods, 1);
    expect(after.kcal).toBeCloseTo(210 + 220);
    const day = sumTotals([after, mealNutrition([{ food_id: 'rice', grams: 100, state: 'raw' }], foods, 1)]);
    expect(day.kcal).toBeCloseTo(430 + 350);
    expect(day.complete).toBe(true);
  });

  it('počet porcií delí hodnoty na porciu', () => {
    const t = mealNutrition([{ food_id: 'ch', grams: 300, state: 'raw' }], foods, 2);
    expect(t.kcal).toBeCloseTo(165);
  });

  it('rozlišuje surovú a pripravenú hmotnosť', () => {
    // 250 g varenej ryže = 100 g surovej
    expect(itemNutrition(rice, 250, 'cooked').kcal).toBeCloseTo(350);
    // potravina bez pomeru → neúplné
    const oats = food({ id: 'o', name: 'Vločky' });
    const t = itemNutrition(oats, 100, 'cooked');
    expect(t.complete).toBe(false);
    expect(t.missing[0]).toMatch(/pomer/);
  });

  it('hodnoty na porciu a chýbajúce údaje označia súčet ako neúplný', () => {
    const t = itemNutrition(bar, 100, 'raw');
    expect(t.kcal).toBeCloseTo(400);
    expect(t.protein).toBeCloseTo(30);
    expect(t.complete).toBe(false);
    const day = sumTotals([t, itemNutrition(rice, 100, 'raw')]);
    expect(day.complete).toBe(false);
    expect(day.missing).toEqual(['Tyčinka: tuky', 'Tyčinka: sacharidy']);
  });
});

describe('alergény', () => {
  it('upozorní na alergény aj intolerancie klienta', () => {
    expect(allergenConflicts(bar, ['orechy'], [])).toEqual(['orechy']);
    expect(allergenConflicts(bar, [], ['laktóza'])).toEqual(['laktóza']);
    expect(allergenConflicts(bar, ['Orechy'], ['laktóza'])).toEqual(['Orechy', 'laktóza']);
    expect(allergenConflicts(rice, ['orechy'], ['laktóza'])).toEqual([]);
  });
});

describe('nákupný zoznam', () => {
  it('sčíta potraviny za vybrané dni po porciách', () => {
    const days = [
      { id: 'd1', meals: [{ servings: 2, items: [{ food_id: 'ch', grams: 300, state: 'raw' as const }, { food_id: 'rice', grams: 120, state: 'raw' as const }] }] },
      { id: 'd2', meals: [{ servings: 1, items: [{ food_id: 'ch', grams: 100, state: 'raw' as const }] }] },
    ];
    const list = shoppingList(days, { d1: 3, d2: 1 }, foods);
    expect(list).toEqual([
      { food_id: 'ch', name: 'Kura', grams: 550, state: 'raw', category: 'mäso' },
      { food_id: 'rice', name: 'Ryža', grams: 180, state: 'raw', category: 'obilniny' },
    ]);
  });
});
