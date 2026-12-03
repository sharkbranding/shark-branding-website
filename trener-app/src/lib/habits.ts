/** Návyky: séria dní, kedy klient splnil všetky návyky. */
import { addDays } from './dates';

export interface Habit { id: string; trainer_id: string; client_id: string; name: string; icon: string; target: string | null; position: number; active: boolean; created_at: string }
export interface HabitLog { id: string; habit_id: string; client_id: string; day: string }

/** podiel splnených návykov v daný deň (0–1) */
export function dayRatio(habits: Habit[], logs: HabitLog[], day: string): number {
  const act = habits.filter((h) => h.active && h.created_at.slice(0, 10) <= day);
  if (!act.length) return 0;
  const ids = new Set(logs.filter((l) => l.day === day).map((l) => l.habit_id));
  return act.filter((h) => ids.has(h.id)).length / act.length;
}

/** aktuálna séria: dnešok sa počíta, ak je splnený; inak sa séria nepreruší, kým deň neskončí */
export function currentStreak(habits: Habit[], logs: HabitLog[], today: string): number {
  if (!habits.some((h) => h.active)) return 0;
  let d = dayRatio(habits, logs, today) >= 1 ? today : addDays(today, -1);
  let n = 0;
  while (n < 1000 && dayRatio(habits, logs, d) >= 1) { n++; d = addDays(d, -1); }
  return n;
}

export function bestStreak(habits: Habit[], logs: HabitLog[], today: string): number {
  const days = [...new Set(logs.map((l) => l.day))].sort();
  if (!days.length) return 0;
  let best = 0, run = 0;
  for (let d = days[0]; d <= today; d = addDays(d, 1)) {
    run = dayRatio(habits, logs, d) >= 1 ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

/** séria pre jeden návyk */
export function habitStreak(habitId: string, logs: HabitLog[], today: string): number {
  const set = new Set(logs.filter((l) => l.habit_id === habitId).map((l) => l.day));
  let d = set.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (set.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

export function streakLabel(n: number): string {
  if (n === 1) return '1 deň po sebe';
  if (n >= 2 && n <= 4) return `${n} dni po sebe`;
  return `${n} dní po sebe`;
}
