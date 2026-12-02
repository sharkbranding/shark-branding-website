/**
 * Výpočty výživy. Gramáže položiek v jedle sú za celý recept (všetky porcie),
 * klient zje 1 porciu → hodnoty jedla = súčet / počet porcií.
 */
import type { Food, MealItem, WeightState } from './types';

export interface Macros { kcal: number; protein: number; fat: number; carbs: number }
export interface Totals extends Macros { complete: boolean; missing: string[] }

export const ZERO: Macros = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
const KEYS = ['kcal', 'protein', 'fat', 'carbs'] as const;

/** Prepočíta gramáž do stavu, v ktorom má potravina uvedené hodnoty. null = nedá sa prepočítať. */
export function gramsInValuesState(food: Pick<Food, 'values_state' | 'cooked_ratio'>, grams: number, state: WeightState): number | null {
  if (state === food.values_state) return grams;
  const ratio = food.cooked_ratio ? Number(food.cooked_ratio) : null;
  if (!ratio || ratio <= 0) return null;
  // ratio = hmotnosť pripraveného / hmotnosť surového
  return state === 'raw' ? grams * ratio : grams / ratio;
}

/** Nutričné hodnoty položky. */
export function itemNutrition(food: Food | undefined, grams: number, state: WeightState): Totals {
  if (!food) return { ...ZERO, complete: false, missing: ['neznáma potravina'] };
  const g = gramsInValuesState(food, Number(grams) || 0, state);
  if (g == null) return { ...ZERO, complete: false, missing: [`${food.name}: chýba pomer surové/pripravené`] };
  let factor: number;
  if (food.basis === 'portion') {
    if (!food.portion_grams) return { ...ZERO, complete: false, missing: [`${food.name}: chýba hmotnosť porcie`] };
    factor = g / Number(food.portion_grams);
  } else {
    factor = g / 100;
  }
  const out: Totals = { ...ZERO, complete: true, missing: [] };
  for (const k of KEYS) {
    const v = food[k];
    if (v == null) { out.complete = false; out.missing.push(`${food.name}: ${LABEL[k]}`); continue; }
    out[k] = Number(v) * factor;
  }
  return out;
}

const LABEL = { kcal: 'energia', protein: 'bielkoviny', fat: 'tuky', carbs: 'sacharidy' } as const;

export function sumTotals(list: Totals[]): Totals {
  const out: Totals = { ...ZERO, complete: true, missing: [] };
  for (const t of list) {
    for (const k of KEYS) out[k] += t[k];
    if (!t.complete) { out.complete = false; out.missing.push(...t.missing); }
  }
  return out;
}

export function scaleTotals(t: Totals, f: number): Totals {
  return { kcal: t.kcal * f, protein: t.protein * f, fat: t.fat * f, carbs: t.carbs * f, complete: t.complete, missing: t.missing };
}

/** Hodnoty jedla na 1 porciu. */
export function mealNutrition(items: Pick<MealItem, 'food_id' | 'grams' | 'state'>[], foods: Map<string, Food>, servings: number): Totals {
  const total = sumTotals(items.map((i) => itemNutrition(foods.get(i.food_id), i.grams, i.state)));
  return scaleTotals(total, 1 / (Number(servings) || 1));
}

export function fmtMacros(t: Macros): string {
  return `${Math.round(t.kcal)} kcal · B ${Math.round(t.protein)} g · T ${Math.round(t.fat)} g · S ${Math.round(t.carbs)} g`;
}

/** Synonymá: intolerancia → alergén uvádzaný pri potravine */
const SYNONYMS: Record<string, string[]> = {
  'laktóza': ['mlieko'], 'laktoza': ['mlieko'], 'mliečna bielkovina': ['mlieko'], 'mlieko': ['mlieko'],
  'lepok': ['lepok'], 'gluten': ['lepok'], 'lepok (celiakia)': ['lepok'],
  'orechy': ['orechy'], 'oriešky': ['orechy', 'arašidy'], 'arašidy': ['arašidy'],
  'vajcia': ['vajcia'], 'vajce': ['vajcia'], 'ryby': ['ryby'], 'sója': ['sója'], 'soja': ['sója'],
};
function norm(s: string) { return s.trim().toLowerCase(); }

/** Alergény potraviny, ktoré sú evidované v profile klienta (alergie aj intolerancie). */
export function allergenConflicts(food: Pick<Food, 'allergens'> | undefined, clientAllergies: string[], clientIntolerances: string[] = []): string[] {
  if (!food || !food.allergens?.length) return [];
  const foodSet = new Set(food.allergens.map(norm));
  const hits = new Set<string>();
  for (const raw of [...clientAllergies, ...clientIntolerances]) {
    const n = norm(raw);
    if (!n) continue;
    const targets = SYNONYMS[n] ?? [n];
    for (const t of targets) if (foodSet.has(t)) hits.add(raw.trim());
  }
  return [...hits];
}

export interface ShoppingLine { food_id: string; name: string; grams: number; state: WeightState; category: string }

/**
 * Nákupný zoznam. `dayCounts` = koľkokrát sa daný deň jedálnička v období zopakuje.
 * Množstvo = gramáž / počet porcií × počet dní (klient zje 1 porciu denne).
 */
export function shoppingList(
  days: { id: string; meals: { servings: number; items: Pick<MealItem, 'food_id' | 'grams' | 'state'>[] }[] }[],
  dayCounts: Record<string, number>,
  foods: Map<string, Food>,
): ShoppingLine[] {
  const acc = new Map<string, ShoppingLine>();
  for (const d of days) {
    const count = dayCounts[d.id] ?? 0;
    if (!count) continue;
    for (const m of d.meals) {
      for (const it of m.items) {
        const key = `${it.food_id}|${it.state}`;
        const food = foods.get(it.food_id);
        const prev = acc.get(key) ?? { food_id: it.food_id, name: food?.name ?? '?', grams: 0, state: it.state, category: food?.category ?? 'iné' };
        prev.grams += (Number(it.grams) / (Number(m.servings) || 1)) * count;
        acc.set(key, prev);
      }
    }
  }
  return [...acc.values()].sort((a, b) => a.category.localeCompare(b.category, 'sk') || a.name.localeCompare(b.name, 'sk'));
}
