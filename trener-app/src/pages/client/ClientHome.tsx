import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { supabase, must } from '../../lib/supabase';
import { fetchFoods, fetchMealPlanFull } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { checkinState } from '../../lib/checkins';
import { fmtDate, fmtDateTime, fmtTime, isoOfTs, relDay, today } from '../../lib/dates';
import { APPT_KIND_LABEL, REMINDER_LABEL } from '../../lib/labels';
import { fmtMacros, mealNutrition } from '../../lib/nutrition';
import type { Appointment, Checkin, IntakeForm, Message, PlanWorkout, WorkoutExercise } from '../../lib/types';
import { Badge, Card, Empty, Icon, LinkButton, Spinner } from '../../components/ui';
import { dayForDate } from '../../components/ClientViews';
import { CalorieBurnCard } from '../../components/CalorieBurn';
import { MyPrograms, PaymentsDue } from '../../components/Programs';
import { HabitsToday } from '../../components/Habits';

interface PackageStatus { name: string; sessions_total: number; sessions_used: number; sessions_left: number; valid_until: string | null;
  last_date: string | null; last_status: 'completed' | 'no_show' | null; next_date: string | null }

function PackageCard({ p }: { p: PackageStatus }) {
  const low = p.sessions_left <= 2;
  return (
    <div className="card"><div className="card-body">
      <div className="row-between">
        <div>
          <div className="small muted" style={{ fontWeight: 700 }}>TVOJ BALÍK</div>
          <div style={{ fontSize: '2.4rem', fontWeight: 800, letterSpacing: '-.03em', lineHeight: 1.1, color: p.sessions_left <= 0 ? 'var(--red)' : low ? 'var(--amber)' : undefined }}>
            {Math.max(0, p.sessions_left)} <span style={{ fontSize: '1rem', color: 'var(--muted)', fontWeight: 600 }}>z {p.sessions_total} tréningov zostáva</span></div>
        </div>
      </div>
      <div className="progress" style={{ height: 10 }}><span style={{ width: `${Math.min(100, (p.sessions_used / (p.sessions_total || 1)) * 100)}%` }} /></div>
      <div className="row small" style={{ marginTop: 10, gap: 14 }}>
        {p.last_date && <span style={{ fontWeight: 700, color: p.last_status === 'completed' ? 'var(--green)' : 'var(--red)' }}>
          {p.last_status === 'completed' ? '✓' : '✗'} {relDay(isoOfTs(p.last_date))}{p.last_status === 'completed' ? ' – odcvičené' : ' – neúčasť'}</span>}
        {p.next_date && <span className="muted">Ďalší: {fmtDateTime(p.next_date)}</span>}
        {p.valid_until && <span className="muted">platí do {fmtDate(p.valid_until)}</span>}
      </div>
      {p.sessions_left <= 0 && <div className="warn-box" style={{ marginTop: 10 }}>Balík je vyčerpaný – dohodni si s trénerom nový.</div>}
    </div></div>
  );
}

export default function ClientHome() {
  const { client, session } = useAuth();
  const c = client!;
  const t = today();
  const { data } = useLoad(async () => {
    const [workouts, appts, checkins, intake, reminders, unread, mealPlans, pkg] = await Promise.all([
      c.mod_training ? supabase.from('plan_workouts').select('*, exercises:workout_exercises(id, exercise:exercises!workout_exercises_exercise_id_fkey(name))').eq('scheduled_date', t).then(must) : [],
      c.mod_calendar ? supabase.from('appointments').select('*').gte('starts_at', new Date().toISOString()).in('status', ['scheduled', 'rescheduled']).order('starts_at').limit(1).then(must) : [],
      c.mod_checkins ? supabase.from('checkins').select('*').order('period_date', { ascending: false }).limit(10).then(must) : [],
      supabase.from('intake_forms').select('*').maybeSingle().then(must),
      supabase.from('messages').select('*').eq('kind', 'reminder').is('read_at', null).order('created_at', { ascending: false }).then(must),
      c.mod_messages ? supabase.from('messages').select('id', { count: 'exact', head: true }).is('read_at', null).neq('sender_id', session!.user.id).then((r) => r.count ?? 0) : 0,
      c.mod_nutrition ? supabase.from('meal_plans').select('id').eq('status', 'published').order('published_at', { ascending: false }).limit(1).then(must) : [],
      supabase.rpc('my_package_status').then((r) => ((r.data ?? []) as PackageStatus[])[0] ?? null),
    ]);
    const ws = workouts as (PlanWorkout & { exercises: Pick<WorkoutExercise, 'id' | 'exercise'>[] })[];
    const logs = ws.length ? must(await supabase.from('workout_logs').select('workout_id, completed').in('workout_id', ws.map((w) => w.id))) as { workout_id: string; completed: boolean }[] : [];
    const mp = (mealPlans as { id: string }[])[0];
    const meal = mp ? { full: await fetchMealPlanFull(mp.id), foods: await fetchFoods() } : null;
    return { pkg: pkg as PackageStatus | null, workouts: ws, logs, appt: (appts as Appointment[])[0], checkins: checkins as Checkin[], intake: intake as IntakeForm | null, reminders: reminders as Message[], unread: unread as number, meal };
  }, [c.id]);
  const foods = useMemo(() => new Map((data?.meal?.foods ?? []).map((f) => [f.id, f])), [data?.meal]);
  if (!data) return <Spinner />;

  const ci = c.mod_checkins ? checkinState(c, data.checkins, t) : null;
  const lastReply = data.checkins.find((x) => x.trainer_reply);
  const todayDay = data.meal ? dayForDate(data.meal.full, t, data.workouts.length > 0) : null;

  return (
    <div className="stack">
      <div className="hero-card">
        <div className="muted small">{fmtDate(t, true)}</div>
        {data.workouts.length ? data.workouts.map((w) => {
          const log = data.logs.find((l) => l.workout_id === w.id);
          return (
            <div key={w.id} style={{ marginTop: 6 }}>
              <h2 style={{ color: '#fff' }}>{w.name}</h2>
              <p className="small muted">{w.exercises.map((e) => e.exercise?.name).join(' · ')}</p>
              <LinkButton to={`/k/trening/${w.id}`} variant="secondary" icon={log?.completed ? 'check' : 'dumbbell'}>{log?.completed ? 'Splnený – zobraziť' : log ? 'Pokračovať v zápise' : 'Začať tréning'}</LinkButton>
            </div>
          );
        }) : data.appt && isoOfTs(data.appt.starts_at) === t ? (
          <div style={{ marginTop: 6 }}>
            <h2 style={{ color: '#fff' }}>Dnes o {fmtTime(data.appt.starts_at)} tréning s trénerom 💪</h2>
            <p className="small muted">{APPT_KIND_LABEL[data.appt.kind]}{data.appt.location ? ` · ${data.appt.location}` : ''}</p>
          </div>
        ) : <h2 style={{ color: '#fff', marginTop: 6 }}>{c.mod_training ? 'Dnes máš voľno 🙂' : 'Pekný deň!'}</h2>}
      </div>

      <HabitsToday />

      {data.pkg && <PackageCard p={data.pkg} />}

      <PaymentsDue />
      <MyPrograms />

      <CalorieBurnCard client={c} compact />

      {data.intake?.status === 'sent' && (
        <Card><div className="row-between"><div><b>Vstupný dotazník</b><div className="small muted">Pomôže trénerovi pripraviť plán na mieru.</div></div><LinkButton to="/k/dotaznik" variant="primary">Vyplniť</LinkButton></div></Card>
      )}

      {ci && ci.due && !ci.submitted && (
        <Card><div className="row-between"><div><b>Check-in na vyplnenie</b><div className="small muted">Termín {fmtDate(ci.due)}{ci.daysLate > 0 ? ` · ${ci.daysLate} d po termíne` : ''}</div></div><LinkButton to="/k/checkin" variant="primary">Vyplniť</LinkButton></div></Card>
      )}

      {data.reminders.map((m) => (
        <div key={m.id} className="warn-box"><Icon name="bell" size={16} /><div><b>{m.reminder_type ? REMINDER_LABEL[m.reminder_type] : 'Pripomienka'}</b><div className="small">{m.body}</div></div></div>
      ))}

      {data.unread > 0 && <Link to="/k/spravy" className="info-box"><Icon name="chat" size={15} /> Máš {data.unread} neprečítané správy od trénera</Link>}

      {data.appt && isoOfTs(data.appt.starts_at) !== t && (
        <Card title="Najbližší termín" actions={<Link to="/k/terminy" className="small">Všetky</Link>}>
          <b>{fmtDateTime(data.appt.starts_at)}</b> · {APPT_KIND_LABEL[data.appt.kind]}{data.appt.location && <div className="small muted">{data.appt.location}</div>}
        </Card>
      )}

      {todayDay && (
        <Card title={`Dnešné jedlá · ${todayDay.name}`} actions={<Link to="/k/jedalnicek" className="small">Jedálniček</Link>}>
          {todayDay.meals.length === 0 ? <Empty>Bez jedál.</Empty> : (
            <div className="list">
              {todayDay.meals.map((m) => (
                <Link to="/k/jedalnicek" key={m.id} className="list-item">
                  <span className="muted small nowrap">{m.time_label}</span>
                  <div className="grow"><div>{m.name}</div><div className="meta">{fmtMacros(mealNutrition(m.items, foods, m.servings))}</div></div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      )}

      {lastReply && (
        <Card title="Spätná väzba k check-inu">
          <div className="small muted">{fmtDate(lastReply.period_date)}</div>
          <p className="pre">{lastReply.trainer_reply}</p>
        </Card>
      )}

      <div className="grid-2">
        {c.mod_calendar && <LinkButton to="/k/terminy" icon="calendar">Termíny</LinkButton>}
        {c.mod_checkins && <LinkButton to="/k/checkin" icon="clipboard">Check-in</LinkButton>}
        {(c.mod_progress || c.mod_checkins) && <LinkButton to="/k/pokrok" icon="chart">Môj pokrok</LinkButton>}
        {c.mod_messages && <LinkButton to="/k/spravy" icon="chat">Napísať trénerovi</LinkButton>}
      </div>
      {!c.mod_training && !c.mod_nutrition && !c.mod_checkins && <Badge>Tréner ti zatiaľ nesprístupnil žiadne moduly.</Badge>}
    </div>
  );
}
