/** Pomocné výpočty pre tréningové plány a upozornenia. */
import { addDays, diffDays } from './dates';
import type { PlanWorkout, TrainingPlan, WorkoutExercise } from './types';

export function planEndDate(p: Pick<TrainingPlan, 'start_date' | 'weeks'>): string | null {
  return p.start_date ? addDays(p.start_date, p.weeks * 7 - 1) : null;
}

/** Plán končí do `days` dní (vrátane dnes) */
export function planEndsWithin(p: Pick<TrainingPlan, 'start_date' | 'weeks'>, todayIso: string, days: number): number | null {
  const end = planEndDate(p);
  if (!end) return null;
  const left = diffDays(end, todayIso);
  return left >= 0 && left <= days ? left : null;
}

/** Aktuálny týždeň plánu (1…weeks), alebo null mimo plánu */
export function currentPlanWeek(p: Pick<TrainingPlan, 'start_date' | 'weeks'>, todayIso: string): number | null {
  if (!p.start_date) return null;
  const d = diffDays(todayIso, p.start_date);
  if (d < 0) return null;
  const w = Math.floor(d / 7) + 1;
  return w <= p.weeks ? w : null;
}

/** Počet vynechaných tréningov za sebou (od najnovšieho minulého tréningu smerom dozadu). */
export function missedInRow(workouts: Pick<PlanWorkout, 'id' | 'scheduled_date'>[], loggedIds: Set<string>, todayIso: string): number {
  const past = workouts
    .filter((w) => w.scheduled_date && w.scheduled_date < todayIso)
    .sort((a, b) => (a.scheduled_date! < b.scheduled_date! ? 1 : -1));
  let n = 0;
  for (const w of past) {
    if (loggedIds.has(w.id)) break;
    n++;
  }
  return n;
}

/** Zoskupí cviky tréningu do blokov (samostatný cvik / superséria / okruh) podľa group_key. */
export function groupExercises<T extends Pick<WorkoutExercise, 'group_key' | 'group_type' | 'position'>>(list: T[]): { key: string | null; type: T['group_type']; items: T[] }[] {
  const sorted = [...list].sort((a, b) => a.position - b.position);
  const blocks: { key: string | null; type: T['group_type']; items: T[] }[] = [];
  for (const ex of sorted) {
    const last = blocks[blocks.length - 1];
    if (ex.group_key && ex.group_type !== 'single' && last && last.key === ex.group_key) last.items.push(ex);
    else blocks.push({ key: ex.group_type === 'single' ? null : ex.group_key, type: ex.group_type, items: [ex] });
  }
  return blocks;
}

const kgTxt = (n: number) => `${String(Number(n)).replace('.', ',')} kg`;

/** text sérií s rôznou záťažou: '20 kg × 10 · 20 kg × 10 · 23 kg × 8' */
export function setDetailsText(d: { reps: string | null; load: number | null }[]): string {
  return d.map((x) => `${x.load != null ? kgTxt(x.load) : 'BW'} × ${x.reps ?? '?'}`).join(' · ');
}

export function prescriptionText(e: Pick<WorkoutExercise, 'sets' | 'reps' | 'load_kg' | 'load_note' | 'rest_sec' | 'tempo' | 'rpe' | 'rir'> & { set_details?: { reps: string | null; load: number | null }[] | null }): string {
  const parts: string[] = [];
  if (e.set_details?.length) parts.push(`${e.set_details.length} ${e.set_details.length >= 2 && e.set_details.length <= 4 ? 'série' : 'sérií'}: ${setDetailsText(e.set_details)}`);
  else {
    if (e.sets || e.reps) parts.push(`${e.sets ?? '?'} × ${e.reps ?? '?'}`);
    if (e.load_kg != null) parts.push(kgTxt(e.load_kg));
  }
  if (e.load_note) parts.push(e.load_note);
  if (e.rpe != null) parts.push(`RPE ${Number(e.rpe)}`);
  if (e.rir != null) parts.push(`RIR ${Number(e.rir)}`);
  if (e.tempo) parts.push(`tempo ${e.tempo}`);
  if (e.rest_sec) parts.push(`pauza ${e.rest_sec >= 60 ? `${Math.floor(e.rest_sec / 60)}:${String(e.rest_sec % 60).padStart(2, '0')} min` : `${e.rest_sec} s`}`);
  return parts.join(' · ');
}

/** odhad 1RM (Epley) pre graf výkonu */
export function estimate1RM(load: number, reps: number): number {
  if (!load || !reps) return 0;
  return reps === 1 ? load : load * (1 + reps / 30);
}

export function youtubeEmbed(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}
