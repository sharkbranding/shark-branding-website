import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, must } from '../../lib/supabase';
import { useLoad } from '../../lib/hooks';
import { addDays, fmtDate, today } from '../../lib/dates';
import { currentPlanWeek, planEndDate } from '../../lib/training';
import type { PlanWorkout, TrainingPlan, WorkoutLog } from '../../lib/types';
import { Badge, Card, Empty, Icon, Spinner } from '../../components/ui';

export default function ClientTraining() {
  const { data } = useLoad(async () => {
    const plans = must(await supabase.from('training_plans').select('*').eq('status', 'published').order('start_date', { ascending: false })) as TrainingPlan[];
    const workouts = plans.length ? must(await supabase.from('plan_workouts').select('*').in('plan_id', plans.map((p) => p.id)).order('scheduled_date')) as PlanWorkout[] : [];
    const logs = must(await supabase.from('workout_logs').select('*')) as WorkoutLog[];
    return { plans, workouts, logs };
  }, []);
  const [planId, setPlanId] = useState<string | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  if (!data) return <Spinner />;
  if (!data.plans.length) return <Empty>Tréner ti zatiaľ nezverejnil tréningový plán.</Empty>;
  const t = today();
  const plan = data.plans.find((p) => p.id === planId) ?? data.plans.find((p) => currentPlanWeek(p, t)) ?? data.plans[0];
  const wk = week ?? currentPlanWeek(plan, t) ?? 1;
  const list = data.workouts.filter((w) => w.plan_id === plan.id && w.week === wk);
  const logBy = new Map(data.logs.map((l) => [l.workout_id, l]));
  return (
    <div className="stack">
      {data.plans.length > 1 && (
        <select className="input" value={plan.id} onChange={(e) => { setPlanId(e.target.value); setWeek(null); }}>
          {data.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <div><h2>{plan.name}</h2><span className="small muted">{fmtDate(plan.start_date)} – {fmtDate(planEndDate(plan))}</span>
        {plan.description && <p className="small pre" style={{ marginTop: 6 }}>{plan.description}</p>}</div>
      <div className="week-bar">
        {Array.from({ length: plan.weeks }, (_, i) => i + 1).map((n) => (
          <button key={n} className={`week-pill ${n === wk ? 'active' : ''}`} onClick={() => setWeek(n)}>{n}. týž. {plan.start_date && fmtDate(addDays(plan.start_date, (n - 1) * 7)).slice(3)}</button>
        ))}
      </div>
      {list.length === 0 ? <Empty>V tomto týždni nie sú tréningy.</Empty> : list.map((w) => {
        const log = logBy.get(w.id);
        const isToday = w.scheduled_date === t;
        return (
          <Link key={w.id} to={`/k/trening/${w.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            <Card>
              <div className="row-between">
                <div><b>{w.name}</b><div className="small muted">{fmtDate(w.scheduled_date)}{isToday ? ' · dnes' : ''}</div></div>
                {log?.completed ? <Badge tone="green"><Icon name="check" size={13} /> Splnený</Badge> : log ? <Badge tone="blue">Rozpracovaný</Badge>
                  : w.scheduled_date && w.scheduled_date < t ? <Badge tone="red">Vynechaný</Badge> : isToday ? <Badge tone="amber">Dnes</Badge> : <Icon name="arrow" />}
              </div>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}
