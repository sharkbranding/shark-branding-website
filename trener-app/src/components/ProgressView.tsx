/** Vývoj výsledkov: hmotnosť, obvody, splnené tréningy a výkon pri cvikoch. Používa tréner aj klient. */
import { useMemo, useState } from 'react';
import { fetchCheckins, fetchLogs } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { addDays, fmtDate, mondayOf, today } from '../lib/dates';
import { num } from '../lib/format';
import { MEASUREMENTS } from '../lib/labels';
import { estimate1RM } from '../lib/training';
import { supabase, must } from '../lib/supabase';
import type { BodyMeasurement } from '../lib/types';
import { LineChart } from './LineChart';
import { Card, Empty, Select, Spinner } from './ui';

const COLORS = ['#0f766e', '#2563eb', '#d97706', '#7c3aed', '#db2777'];

export function ProgressView({ clientId, showCheckins = true, showTraining = true }: { clientId: string; showCheckins?: boolean; showTraining?: boolean }) {
  const { data, loading } = useLoad(async () => {
    const [checkins, logs, workouts, meas] = await Promise.all([
      showCheckins ? fetchCheckins(clientId) : Promise.resolve([]),
      showTraining ? fetchLogs(clientId) : Promise.resolve([]),
      showTraining ? supabase.from('plan_workouts').select('id, scheduled_date, plan:training_plans!inner(client_id, status)')
        .eq('plan.client_id', clientId).eq('plan.status', 'published').gte('scheduled_date', addDays(today(), -84)).lt('scheduled_date', today()).then(must) : Promise.resolve([]),
      supabase.from('body_measurements').select('*').eq('client_id', clientId).order('measured_on').then((r) => (r.data ?? []) as BodyMeasurement[]),
    ]);
    return { checkins: [...checkins].reverse(), logs, workouts: workouts as { id: string; scheduled_date: string }[], meas };
  }, [clientId]);
  const [exId, setExId] = useState('');

  const exercises = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of data?.logs ?? []) for (const s of l.sets) if (s.exercise_id && s.load_kg) m.set(s.exercise_id, s.exercise_name ?? '?');
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'sk'));
  }, [data]);

  if (loading || !data) return <Spinner />;
  const ci = data.checkins;
  const rows = [...ci.map((c) => ({ ...c, d: c.period_date })), ...data.meas.map((m) => ({ ...m, d: m.measured_on }))].sort((a, b) => (a.d < b.d ? -1 : 1));
  const weight = rows.filter((c) => c.weight_kg != null).map((c) => ({ x: c.d, y: Number(c.weight_kg) }));
  const measSeries = MEASUREMENTS.map((m, i) => ({
    label: m.label, color: COLORS[i],
    points: rows.filter((c) => c[m.key] != null).map((c) => ({ x: c.d, y: Number(c[m.key]) })),
  })).filter((s) => s.points.length);

  // splnené tréningy po týždňoch
  const loggedIds = new Set(data.logs.filter((l) => l.completed).map((l) => l.workout_id));
  const weeks = new Map<string, { planned: number; done: number }>();
  for (const w of data.workouts) {
    const k = mondayOf(w.scheduled_date);
    const v = weeks.get(k) ?? { planned: 0, done: 0 };
    v.planned++; if (loggedIds.has(w.id)) v.done++;
    weeks.set(k, v);
  }
  const weekRows = [...weeks.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 8);

  const selected = exId || exercises[0]?.[0] || '';
  const perf = data.logs.filter((l) => l.sets.some((s) => s.exercise_id === selected)).map((l) => {
    const sets = l.sets.filter((s) => s.exercise_id === selected && s.load_kg && s.reps);
    return {
      x: l.performed_on,
      top: Math.max(0, ...sets.map((s) => Number(s.load_kg))),
      e1rm: Math.max(0, ...sets.map((s) => estimate1RM(Number(s.load_kg), Number(s.reps)))),
    };
  }).filter((p) => p.top > 0).sort((a, b) => (a.x < b.x ? -1 : 1));

  return (
    <div className="grid-2">
      {(showCheckins || weight.length > 0) && (
        <Card title="Hmotnosť">
          {weight.length ? <>
            <LineChart series={[{ label: 'Hmotnosť', color: COLORS[0], points: weight }]} unit="kg" />
            <p className="small muted">Začiatok {num(weight[0].y, 1)} kg → aktuálne {num(weight[weight.length - 1].y, 1)} kg
              ({weight[weight.length - 1].y - weight[0].y > 0 ? '+' : ''}{num(weight[weight.length - 1].y - weight[0].y, 1)} kg)</p>
          </> : <Empty>Zatiaľ žiadne merania.</Empty>}
        </Card>
      )}
      {showCheckins && (
        <Card title="Obvody (cm)">
          {measSeries.length ? <LineChart series={measSeries} unit="cm" /> : <Empty>Zatiaľ žiadne merania.</Empty>}
        </Card>
      )}
      {showTraining && (
        <Card title="Splnené tréningy po týždňoch">
          {weekRows.length === 0 ? <Empty>Žiadne naplánované tréningy.</Empty> : (
            <table className="table">
              <tbody>
                {weekRows.map(([wk, v]) => (
                  <tr key={wk}><td>Týždeň od {fmtDate(wk)}</td><td style={{ width: '45%' }}>
                    <div className="progress"><span style={{ width: `${(v.done / v.planned) * 100}%` }} /></div></td>
                    <td className="right nowrap"><b>{v.done}</b> / {v.planned}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
      {showTraining && (
        <Card title="Výkon pri cviku" actions={exercises.length > 0 && (
          <Select value={selected} onChange={(e) => setExId(e.target.value)} className="input-sm">
            {exercises.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </Select>)}>
          {perf.length ? <>
            <LineChart unit="kg" series={[
              { label: 'Najvyššia záťaž', color: COLORS[1], points: perf.map((p) => ({ x: p.x, y: p.top })) },
              { label: 'Odhad 1RM', color: COLORS[2], points: perf.map((p) => ({ x: p.x, y: Math.round(p.e1rm * 10) / 10 })) },
            ]} />
          </> : <Empty>Zatiaľ žiadne záznamy so záťažou.</Empty>}
        </Card>
      )}
    </div>
  );
}
