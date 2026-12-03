/** Kalkulačka kalórií: BMI, bazálny metabolizmus (Mifflin-St Jeor), denný výdaj a odporúčaný príjem. */
export type Sex = 'f' | 'm';
export type Goal = 'lose' | 'maintain' | 'gain';

export const ACTIVITY = [
  { value: 1.2, label: 'Sedavý (bez cvičenia)' },
  { value: 1.375, label: 'Ľahká aktivita (1–3× týždenne)' },
  { value: 1.55, label: 'Stredná aktivita (3–5× týždenne)' },
  { value: 1.725, label: 'Vysoká aktivita (6–7× týždenne)' },
  { value: 1.9, label: 'Veľmi vysoká (2× denne / fyzická práca)' },
] as const;
export const GOAL_LABEL: Record<Goal, string> = { lose: 'Chudnutie', maintain: 'Udržanie', gain: 'Naberanie svalov' };

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}
export function bmiCategory(v: number): { label: string; tone: 'green' | 'amber' | 'red' | 'blue' } {
  if (v < 18.5) return { label: 'podváha', tone: 'blue' };
  if (v < 25) return { label: 'normálna hmotnosť', tone: 'green' };
  if (v < 30) return { label: 'nadváha', tone: 'amber' };
  return { label: 'obezita', tone: 'red' };
}
/** Mifflin-St Jeor */
export function bmr(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'm' ? 5 : -161);
}
export function ageFrom(birthIso: string | null | undefined, todayIso: string): number | null {
  if (!birthIso) return null;
  const [y, m, d] = birthIso.split('-').map(Number);
  const [ty, tm, td] = todayIso.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

export interface CalorieResult {
  bmi: number; bmr: number; tdee: number; target: number;
  protein: number; fat: number; carbs: number;
}
/** Odporúčaný príjem: chudnutie −20 %, naberanie +10 %. Bielkoviny 2 g/kg (pri chudnutí 2,2), tuky 0,9 g/kg, zvyšok sacharidy. */
export function calculate(p: { sex: Sex; weightKg: number; heightCm: number; age: number; activity: number; goal: Goal }, overrideKcal?: number | null): CalorieResult {
  const b = bmr(p.sex, p.weightKg, p.heightCm, p.age);
  const tdee = b * p.activity;
  const auto = p.goal === 'lose' ? tdee * 0.8 : p.goal === 'gain' ? tdee * 1.1 : tdee;
  const target = Math.round((overrideKcal ?? auto) / 10) * 10;
  const protein = Math.round(p.weightKg * (p.goal === 'lose' ? 2.2 : 2.0));
  const fat = Math.round(p.weightKg * 0.9);
  const carbs = Math.max(0, Math.round((target - protein * 4 - fat * 9) / 4));
  return { bmi: bmi(p.weightKg, p.heightCm), bmr: Math.round(b), tdee: Math.round(tdee), target, protein, fat, carbs };
}

/** Pripočíta n ku všetkým číslam v texte opakovaní ('8-10' → '9-11', '10/nohu' → '11/nohu'). */
export function addReps(reps: string | null, n: number): string | null {
  if (!reps || !n) return reps;
  return reps.replace(/\d+/g, (x) => String(Math.max(1, Number(x) + n)));
}
/** zaokrúhli záťaž na 0,5 kg (pri menších) alebo 1,25 kg */
export function roundLoad(kg: number): number {
  return kg < 20 ? Math.round(kg * 2) / 2 : Math.round(kg / 1.25) * 1.25;
}
