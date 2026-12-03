/** Prehľad trénera: čo treba dnes vybaviť a čo u klientov vyžaduje pozornosť. */
import { must, supabase } from './supabase';
import { addDays, combineLocal, fmtDate, today } from './dates';
import { checkinState } from './checkins';
import { missedInRow, planEndsWithin } from './training';
import type { Appointment, Checkin, Client, Message, PackageUsage, Payment, PlanWorkout, TrainerSettings, TrainingPlan } from './types';

export type AttentionKind = 'checkin_new' | 'checkin_late' | 'message' | 'plan_ending' | 'package_low' | 'payment_overdue' | 'missed_workouts' | 'no_plan' | 'intake_new';

export const ATTENTION_LABEL: Record<AttentionKind, string> = {
  checkin_new: 'Nový check-in',
  checkin_late: 'Oneskorený check-in',
  message: 'Neprečítané správy',
  plan_ending: 'Plán sa končí',
  package_low: 'Dochádza balík',
  payment_overdue: 'Platba po splatnosti',
  missed_workouts: 'Vynechané tréningy',
  no_plan: 'Bez aktívneho plánu',
  intake_new: 'Vyplnený dotazník',
};

export interface Attention { kind: AttentionKind; clientId: string; text: string; link: string; refId?: string; date?: string }

export interface Overview {
  clients: Client[];
  settings: TrainerSettings | null;
  todayAppointments: (Appointment & { client?: Client })[];
  todayWorkouts: { workout: PlanWorkout; plan: TrainingPlan; client?: Client; done: boolean }[];
  newCheckins: (Checkin & { client?: Client })[];
  attention: Attention[];
  byClient: Map<string, Attention[]>;
  unreadByClient: Map<string, number>;
}

export async function loadOverview(userId: string): Promise<Overview> {
  const t = today();
  const from = addDays(t, -28);
  const [clients, settingsRow, appts, plans, workouts, logs, checkins, msgs, pkgs, pays, intakes] = await Promise.all([
    supabase.from('clients').select('*').order('full_name'),
    supabase.from('trainer_settings').select('*').eq('trainer_id', userId).maybeSingle(),
    supabase.from('appointments').select('*').gte('starts_at', combineLocal(t, '00:00')).lt('starts_at', combineLocal(addDays(t, 1), '00:00')).order('starts_at'),
    supabase.from('training_plans').select('*').eq('is_template', false).eq('status', 'published'),
    supabase.from('plan_workouts').select('*, plan:training_plans!inner(client_id, status, is_template)').gte('scheduled_date', from).lte('scheduled_date', t)
      .eq('plan.status', 'published').eq('plan.is_template', false),
    supabase.from('workout_logs').select('workout_id, client_id, performed_on').gte('performed_on', addDays(from, -7)),
    supabase.from('checkins').select('*').gte('period_date', addDays(t, -70)).order('submitted_at', { ascending: false }),
    supabase.from('messages').select('client_id, sender_id, read_at').is('read_at', null).neq('sender_id', userId),
    supabase.from('package_usage').select('*').eq('active', true),
    supabase.from('payments').select('*').eq('status', 'unpaid').lt('due_date', t),
    supabase.from('intake_forms').select('client_id, status, submitted_at').eq('status', 'submitted').gte('submitted_at', addDays(t, -7)),
  ]);
  const cl = must(clients) as Client[];
  const settings = (must(settingsRow) as TrainerSettings | null) ?? null;
  const clientById = new Map(cl.map((c) => [c.id, c]));
  const active = cl.filter((c) => c.status === 'active');
  const activeIds = new Set(active.map((c) => c.id));

  const rules = {
    missed: settings?.rule_missed_workouts ?? 2,
    checkinLate: settings?.rule_checkin_overdue_days ?? 1,
    planEnd: settings?.rule_plan_end_days ?? 7,
    pkgLow: settings?.rule_package_low ?? 2,
    payOverdue: settings?.rule_payment_overdue ?? true,
  };

  const attention: Attention[] = [];
  const planList = must(plans) as TrainingPlan[];
  const wList = (must(workouts) as (PlanWorkout & { plan: { client_id: string } | null })[]).filter((w): w is PlanWorkout & { plan: { client_id: string } } => Boolean(w.plan));
  const logList = must(logs) as { workout_id: string | null; client_id: string }[];
  const loggedIds = new Set(logList.map((l) => l.workout_id).filter(Boolean) as string[]);
  const ciList = must(checkins) as Checkin[];

  // nové check-iny
  const newCheckins = ciList.filter((c) => !c.reviewed_at).map((c) => ({ ...c, client: clientById.get(c.client_id) }));
  for (const c of newCheckins) attention.push({ kind: 'checkin_new', clientId: c.client_id, refId: c.id, text: `Check-in za ${fmtDate(c.period_date)}`, link: `/t/checkin/${c.id}`, date: c.submitted_at });

  // oneskorené check-iny
  if (rules.checkinLate != null) {
    for (const c of active.filter((x) => x.mod_checkins)) {
      const st = checkinState(c, ciList.filter((x) => x.client_id === c.id), t);
      if (st.due && !st.submitted && st.daysLate >= rules.checkinLate) {
        attention.push({ kind: 'checkin_late', clientId: c.id, text: `Check-in za ${fmtDate(st.due)} chýba (${st.daysLate} d po termíne)`, link: `/t/klienti/${c.id}/checkiny`, date: st.due });
      }
    }
  }

  // správy
  const unreadByClient = new Map<string, number>();
  for (const m of must(msgs) as Pick<Message, 'client_id'>[]) unreadByClient.set(m.client_id, (unreadByClient.get(m.client_id) ?? 0) + 1);
  for (const [cid, n] of unreadByClient) attention.push({ kind: 'message', clientId: cid, text: `${n} neprečítané`, link: `/t/spravy/${cid}` });

  // plány končiace čoskoro / klienti bez plánu
  for (const p of planList) {
    if (!p.client_id || !activeIds.has(p.client_id) || rules.planEnd == null) continue;
    const left = planEndsWithin(p, t, rules.planEnd);
    if (left != null) attention.push({ kind: 'plan_ending', clientId: p.client_id, refId: p.id, text: `${p.name} končí ${left === 0 ? 'dnes' : `o ${left} d`}`, link: `/t/plan/${p.id}` });
  }
  for (const c of active.filter((x) => x.mod_training && x.cooperation !== 'personal')) {
    const has = planList.some((p) => p.client_id === c.id && p.start_date && addDays(p.start_date, p.weeks * 7 - 1) >= t);
    if (!has) attention.push({ kind: 'no_plan', clientId: c.id, text: 'Nemá aktívny tréningový plán', link: `/t/klienti/${c.id}/treningy` });
  }

  // vynechané tréningy za sebou
  if (rules.missed != null) {
    for (const c of active) {
      const ws = wList.filter((w) => w.plan.client_id === c.id);
      const n = missedInRow(ws, loggedIds, t);
      if (n >= rules.missed) attention.push({ kind: 'missed_workouts', clientId: c.id, text: `${n} vynechané tréningy za sebou`, link: `/t/klienti/${c.id}/treningy` });
    }
  }

  // balíky
  for (const p of must(pkgs) as PackageUsage[]) {
    if (!activeIds.has(p.client_id) || p.kind !== 'package' || rules.pkgLow == null) continue;
    const expiring = p.valid_until && p.valid_until >= t && p.valid_until <= addDays(t, 7);
    if ((p.sessions_left ?? 99) <= rules.pkgLow || expiring) {
      attention.push({ kind: 'package_low', clientId: p.client_id, refId: p.id, text: `${p.name}: zostáva ${p.sessions_left}${expiring ? `, platí do ${fmtDate(p.valid_until)}` : ''}`, link: `/t/klienti/${p.client_id}/platby` });
    }
  }

  // platby po splatnosti
  if (rules.payOverdue) {
    for (const p of must(pays) as Payment[]) attention.push({ kind: 'payment_overdue', clientId: p.client_id, refId: p.id, text: `${p.description ?? 'Platba'} – ${Number(p.amount_eur)} € (splatná ${fmtDate(p.due_date)})`, link: `/t/klienti/${p.client_id}/platby`, date: p.due_date });
  }

  for (const i of must(intakes) as { client_id: string; submitted_at: string }[]) {
    attention.push({ kind: 'intake_new', clientId: i.client_id, text: 'Klient vyplnil vstupný dotazník', link: `/t/klienti/${i.client_id}`, date: i.submitted_at });
  }

  const byClient = new Map<string, Attention[]>();
  for (const a of attention) byClient.set(a.clientId, [...(byClient.get(a.clientId) ?? []), a]);

  const planById = new Map(planList.map((p) => [p.id, p]));
  const todayWorkouts = wList.filter((w) => w.scheduled_date === t).map((w) => {
    const plan = planById.get(w.plan_id)!;
    return { workout: w, plan, client: clientById.get(w.plan.client_id), done: loggedIds.has(w.id) };
  }).filter((x) => x.plan);

  return {
    clients: cl, settings,
    todayAppointments: (must(appts) as Appointment[]).map((a) => ({ ...a, client: clientById.get(a.client_id) })),
    todayWorkouts, newCheckins, attention, byClient, unreadByClient,
  };
}
