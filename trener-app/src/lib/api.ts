/** Spoločné dotazy na dáta. RLS na serveri obmedzuje výsledky podľa prihláseného používateľa. */
import { must, supabase } from './supabase';
import type {
  Checkin, Client, Comment, Exercise, Food, Meal, MealDay, MealItem, MealPlan, PlanWorkout, SetLog, TrainingPlan,
  WorkoutExercise, WorkoutLog,
} from './types';

export async function fetchClients(): Promise<Client[]> {
  return must(await supabase.from('clients').select('*').order('full_name')) as Client[];
}

export async function fetchClient(id: string): Promise<Client> {
  return must(await supabase.from('clients').select('*').eq('id', id).single()) as Client;
}

export async function fetchExercises(): Promise<Exercise[]> {
  return must(await supabase.from('exercises').select('*').order('name')) as Exercise[];
}

export async function fetchFoods(): Promise<Food[]> {
  return must(await supabase.from('foods').select('*').order('name')) as Food[];
}

export interface PlanFull {
  plan: TrainingPlan;
  workouts: (PlanWorkout & { exercises: WorkoutExercise[] })[];
}

const WE_SELECT = '*, exercise:exercises!workout_exercises_exercise_id_fkey(*), substitute:exercises!workout_exercises_substitute_exercise_id_fkey(*)';

export async function fetchPlanFull(planId: string): Promise<PlanFull> {
  const plan = must(await supabase.from('training_plans').select('*').eq('id', planId).single()) as TrainingPlan;
  const workouts = must(await supabase.from('plan_workouts').select(`*, exercises:workout_exercises(${WE_SELECT})`)
    .eq('plan_id', planId).order('week').order('weekday').order('position')) as PlanFull['workouts'];
  for (const w of workouts) w.exercises.sort((a, b) => a.position - b.position);
  return { plan, workouts };
}

export async function fetchWorkout(workoutId: string): Promise<PlanWorkout & { exercises: WorkoutExercise[]; plan: TrainingPlan }> {
  const w = must(await supabase.from('plan_workouts').select(`*, plan:training_plans(*), exercises:workout_exercises(${WE_SELECT})`)
    .eq('id', workoutId).single()) as PlanWorkout & { exercises: WorkoutExercise[]; plan: TrainingPlan };
  w.exercises.sort((a, b) => a.position - b.position);
  return w;
}

export interface MealPlanFull {
  plan: MealPlan;
  days: (MealDay & { meals: (Meal & { items: MealItem[] })[] })[];
}

export async function fetchMealPlanFull(planId: string): Promise<MealPlanFull> {
  const plan = must(await supabase.from('meal_plans').select('*').eq('id', planId).single()) as MealPlan;
  const days = must(await supabase.from('meal_days').select('*, meals(*, items:meal_items(*))')
    .eq('plan_id', planId).order('position')) as MealPlanFull['days'];
  for (const d of days) {
    d.meals.sort((a, b) => a.position - b.position);
    for (const m of d.meals) m.items.sort((a, b) => a.position - b.position);
  }
  return { plan, days };
}

export type LogWithSets = WorkoutLog & { sets: SetLog[] };

export async function fetchLogs(clientId: string, fromDate?: string): Promise<LogWithSets[]> {
  let q = supabase.from('workout_logs').select('*, sets:set_logs(*)').eq('client_id', clientId).order('performed_on', { ascending: false });
  if (fromDate) q = q.gte('performed_on', fromDate);
  const logs = must(await q) as LogWithSets[];
  for (const l of logs) l.sets.sort((a, b) => a.set_no - b.set_no);
  return logs;
}

export interface LastPerf { date: string; logId: string; sets: SetLog[]; comment: string | null }

/** Posledný zaznamenaný výkon klienta pre každý cvik (pred daným dátumom, ak je zadaný). */
export async function fetchLastPerformance(clientId: string, exerciseIds: string[], beforeDate?: string): Promise<Map<string, LastPerf>> {
  const out = new Map<string, LastPerf>();
  if (!exerciseIds.length) return out;
  const rows = must(await supabase.from('set_logs')
    .select('*, log:workout_logs!inner(id, performed_on, comment)')
    .eq('client_id', clientId).in('exercise_id', [...new Set(exerciseIds)])) as (SetLog & { log: { id: string; performed_on: string; comment: string | null } })[];
  const filtered = beforeDate ? rows.filter((r) => r.log.performed_on < beforeDate) : rows;
  filtered.sort((a, b) => (a.log.performed_on < b.log.performed_on ? 1 : a.log.performed_on > b.log.performed_on ? -1 : a.set_no - b.set_no));
  for (const r of filtered) {
    const exId = r.exercise_id!;
    const cur = out.get(exId);
    if (!cur) out.set(exId, { date: r.log.performed_on, logId: r.log.id, sets: [r], comment: r.log.comment });
    else if (cur.logId === r.log.id) cur.sets.push(r);
  }
  for (const v of out.values()) v.sets.sort((a, b) => a.set_no - b.set_no);
  return out;
}

export function fmtSets(sets: Pick<SetLog, 'reps' | 'load_kg'>[]): string {
  return sets.map((s) => `${s.load_kg != null ? Number(s.load_kg) + ' kg' : 'BW'} × ${s.reps ?? '?'}`).join(', ');
}

export async function fetchCheckins(clientId: string): Promise<Checkin[]> {
  return must(await supabase.from('checkins').select('*').eq('client_id', clientId).order('period_date', { ascending: false })) as Checkin[];
}

export async function fetchComments(targetType: Comment['target_type'], targetIds: string[]): Promise<Comment[]> {
  if (!targetIds.length) return [];
  return must(await supabase.from('comments').select('*').eq('target_type', targetType).in('target_id', targetIds).order('created_at')) as Comment[];
}

/** Publikuje / skryje plán */
export async function setPlanStatus(table: 'training_plans' | 'meal_plans', id: string, status: 'draft' | 'published' | 'archived') {
  must(await supabase.from(table).update({ status, published_at: status === 'published' ? new Date().toISOString() : null }).eq('id', id).select('id'));
}

/** Vytvorí (alebo vráti existujúci) pozývací odkaz pre klienta. */
export async function ensureInviteLink(clientId: string, withIntake: boolean): Promise<string> {
  const c = must(await supabase.from('clients').select('id, trainer_id, invite_token, user_id').eq('id', clientId).single()) as { id: string; trainer_id: string; invite_token: string | null; user_id: string | null };
  let token = c.invite_token;
  if (!token) {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    must(await supabase.from('clients').update({ invite_token: token, invited_at: new Date().toISOString() }).eq('id', clientId).select('id'));
  }
  if (withIntake) {
    const existing = must(await supabase.from('intake_forms').select('status').eq('client_id', clientId).maybeSingle()) as { status: string } | null;
    if (!existing) must(await supabase.from('intake_forms').insert({ trainer_id: c.trainer_id, client_id: clientId }).select('id'));
  }
  return `${location.origin}/pozvanka/${token}`;
}
