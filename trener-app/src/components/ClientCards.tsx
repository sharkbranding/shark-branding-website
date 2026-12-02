/** Karty v profile klienta: dochádzka s balíkom a váha/merania zapísané trénerom. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase, must } from '../lib/supabase';
import { useLoad } from '../lib/hooks';
import { fmtDate, isoOfTs, today } from '../lib/dates';
import { num, parseNum } from '../lib/format';
import { MEASUREMENTS } from '../lib/labels';
import type { Appointment, BodyMeasurement, Checkin, Client, PackageUsage } from '../lib/types';
import { Button, Card, Empty, Field, Icon, Input, useAction } from './ui';
import { AppointmentModal, findPackage, setAttendance } from './forms';
import { ApptRow } from '../pages/trainer/CalendarPage';
import { LineChart } from './LineChart';

export function AttendanceCard({ client, compactHistory = 6 }: { client: Client; compactHistory?: number }) {
  const { session } = useAuth();
  const { data, reload } = useLoad(async () => {
    const [appts, pkgs] = await Promise.all([
      supabase.from('appointments').select('*').eq('client_id', client.id).order('starts_at', { ascending: false }).limit(60).then(must),
      supabase.from('package_usage').select('*').eq('client_id', client.id).eq('active', true).eq('kind', 'package').order('valid_from', { ascending: false }).then(must),
    ]);
    return { appts: appts as Appointment[], pkgs: pkgs as PackageUsage[] };
  }, [client.id]);
  const [edit, setEdit] = useState<Appointment | null | 'new'>(null);
  const { busy, run } = useAction();
  if (!data) return <Card title="Dochádzka"><Empty>Načítavam…</Empty></Card>;
  const t = today();
  const pkg = data.pkgs.find((p) => !p.valid_until || p.valid_until >= t) ?? data.pkgs[0];
  const todays = data.appts.filter((a) => isoOfTs(a.starts_at) === t && (a.status === 'scheduled' || a.status === 'rescheduled'));
  const upcoming = data.appts.filter((a) => a.starts_at > new Date().toISOString() && a.status !== 'cancelled').reverse().slice(0, 3);
  const history = data.appts.filter((a) => a.starts_at <= new Date().toISOString()).slice(0, compactHistory);
  const doneCount = data.appts.filter((a) => a.status === 'completed').length;
  const missedCount = data.appts.filter((a) => a.status === 'no_show').length;
  const first = client.full_name.split(' ')[0];

  async function markToday(status: 'completed' | 'no_show') {
    await run(async () => {
      if (todays[0]) await setAttendance(todays[0], status);
      else {
        const packageId = await findPackage(client.id, t);
        must(await supabase.from('appointments').insert({
          trainer_id: session!.user.id, client_id: client.id, kind: 'personal', starts_at: new Date().toISOString(), duration_min: 60,
          status, package_id: packageId, deducted: status === 'completed',
        }).select('id'));
      }
      await reload();
    }, status === 'completed' ? `${first} dnes prišiel/a ✓` : `${first} dnes neprišiel/a`);
  }

  return (
    <Card title="Dochádzka a balík" actions={<Button size="sm" icon="calendar" onClick={() => setEdit('new')}>Zapísať termín</Button>}>
      <div className="stack">
        {pkg ? (
          <div className="row-between">
            <div>
              <div className="stat-value" style={{ color: (pkg.sessions_left ?? 0) <= 0 ? 'var(--red)' : (pkg.sessions_left ?? 0) <= 2 ? 'var(--amber)' : undefined }}>
                {pkg.sessions_left} <span className="small muted">z {pkg.sessions_total} zostáva</span></div>
              <div className="small muted">{pkg.name}{pkg.valid_until ? ` · do ${fmtDate(pkg.valid_until)}` : ''}</div>
            </div>
            {(pkg.sessions_left ?? 0) <= 0 && <span className="badge badge-red">Balík vyčerpaný</span>}
          </div>
        ) : (
          <div className="row-between small"><span className="muted">Bez balíka tréningov</span><Link to={`/t/klienti/${client.id}/platby`} className="link">+ Pridať balík</Link></div>
        )}
        {pkg && <div className="progress"><span style={{ width: `${Math.min(100, (pkg.sessions_used / (pkg.sessions_total || 1)) * 100)}%` }} /></div>}

        <div className="grid-2" style={{ gap: 8 }}>
          <button className="btn btn-md" style={{ background: 'var(--green)', color: '#fff', minHeight: 56 }} disabled={busy} onClick={() => markToday('completed')}>✓ Dnes prišiel/a</button>
          <button className="btn btn-md" style={{ background: 'var(--red-50)', color: 'var(--red)', minHeight: 56 }} disabled={busy} onClick={() => markToday('no_show')}>✗ Dnes neprišiel/a</button>
        </div>
        <div className="row small muted"><span style={{ color: 'var(--green)', fontWeight: 700 }}>● {doneCount} prišiel/a</span><span style={{ color: 'var(--red)', fontWeight: 700 }}>● {missedCount} neprišiel/a</span></div>

        {upcoming.length > 0 && <div className="stack-sm"><div className="small muted" style={{ fontWeight: 700 }}>NAPLÁNOVANÉ</div>
          {upcoming.map((a) => <ApptRow key={a.id} a={a} client={client} dateTitle onOpen={() => setEdit(a)} onChanged={reload} />)}</div>}
        {history.length > 0 && <div className="stack-sm"><div className="small muted" style={{ fontWeight: 700 }}>HISTÓRIA</div>
          {history.map((a) => <ApptRow key={a.id} a={a} client={client} dateTitle onOpen={() => setEdit(a)} onChanged={reload} />)}</div>}
      </div>
      <AppointmentModal open={edit !== null} appointment={edit === 'new' ? null : edit} defaultClientId={client.id} onClose={() => setEdit(null)} onSaved={reload} clients={[client]} />
    </Card>
  );
}

type Point = { date: string; weight: number };

export function WeightCard({ client }: { client: Client }) {
  const { session } = useAuth();
  const { data, reload } = useLoad(async () => {
    const [m, c] = await Promise.all([
      supabase.from('body_measurements').select('*').eq('client_id', client.id).order('measured_on', { ascending: false }).then(must),
      supabase.from('checkins').select('id, period_date, weight_kg').eq('client_id', client.id).not('weight_kg', 'is', null).then(must),
    ]);
    return { m: m as BodyMeasurement[], c: c as Pick<Checkin, 'id' | 'period_date' | 'weight_kg'>[] };
  }, [client.id]);
  const [weight, setWeight] = useState('');
  const [date, setDate] = useState(today());
  const [more, setMore] = useState(false);
  const [extra, setExtra] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  if (!data) return <Card title="Váha"><Empty>Načítavam…</Empty></Card>;
  const points: Point[] = [
    ...data.m.filter((x) => x.weight_kg != null).map((x) => ({ date: x.measured_on, weight: Number(x.weight_kg) })),
    ...data.c.map((x) => ({ date: x.period_date, weight: Number(x.weight_kg) })),
  ].sort((a, b) => (a.date < b.date ? -1 : 1));
  const cur = points[points.length - 1];
  const start = points[0];
  const diff = cur && start ? cur.weight - start.weight : 0;

  async function save() {
    const w = parseNum(weight);
    const vals = Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, parseNum(v)]));
    if (w == null && Object.values(vals).every((v) => v == null)) return;
    await run(async () => {
      must(await supabase.from('body_measurements').insert({ trainer_id: session!.user.id, client_id: client.id, measured_on: date, weight_kg: w, ...vals }).select('id'));
      setWeight(''); setExtra({}); setMore(false); await reload();
    }, 'Zapísané');
  }
  async function remove(id: string) {
    await run(async () => { must(await supabase.from('body_measurements').delete().eq('id', id).select('id')); await reload(); });
  }

  return (
    <Card title="Váha a merania">
      <div className="stack">
        {cur ? (
          <div className="row" style={{ gap: 18 }}>
            <div className="stat"><span className="stat-value">{num(cur.weight, 1)} kg</span><span className="stat-label">aktuálne · {fmtDate(cur.date)}</span></div>
            {points.length > 1 && <div className="stat"><span className="stat-value" style={{ color: diff < 0 ? 'var(--green)' : diff > 0 ? 'var(--amber)' : undefined }}>{diff > 0 ? '+' : ''}{num(diff, 1)} kg</span><span className="stat-label">od {fmtDate(start.date)}</span></div>}
            {client.height_cm && <div className="stat"><span className="stat-value">{num(cur.weight / ((Number(client.height_cm) / 100) ** 2), 1)}</span><span className="stat-label">BMI</span></div>}
          </div>
        ) : <p className="muted small">Zatiaľ bez váhy. Zapíš prvé meranie.</p>}
        {points.length > 1 && <LineChart series={[{ label: 'Váha', color: '#7ab800', points: points.map((p) => ({ x: p.date, y: p.weight })) }]} height={140} unit="kg" />}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <Field label="Váha (kg)"><Input inputMode="decimal" placeholder="napr. 72,4" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
          <Field label="Dátum"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Button variant="primary" onClick={save} busy={busy} className="span-all">Zapísať</Button>
        </div>
        <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMore(!more)}>{more ? 'Skryť obvody' : '+ obvody a % tuku'}</button>
        {more && (
          <div className="form-grid">
            {MEASUREMENTS.map((m) => <Field key={m.key} label={`${m.label} (cm)`}><Input inputMode="decimal" value={extra[m.key] ?? ''} onChange={(e) => setExtra({ ...extra, [m.key]: e.target.value })} /></Field>)}
            <Field label="Tuk (%)"><Input inputMode="decimal" value={extra.body_fat_pct ?? ''} onChange={(e) => setExtra({ ...extra, body_fat_pct: e.target.value })} /></Field>
          </div>
        )}
        {data.m.some((x) => !x.inbody) && (
          <div className="list">
            {data.m.filter((x) => !x.inbody).slice(0, 5).map((x) => (
              <div key={x.id} className="list-item">
                <span className="grow small"><b>{fmtDate(x.measured_on)}</b>{x.weight_kg != null && ` · ${num(Number(x.weight_kg), 1)} kg`}
                  {MEASUREMENTS.filter((m) => x[m.key] != null).map((m) => ` · ${m.label.toLowerCase()} ${num(Number(x[m.key]), 1)}`).join('')}{x.body_fat_pct != null && ` · tuk ${num(Number(x.body_fat_pct), 1)} %`}</span>
                <button className="icon-btn danger" onClick={() => remove(x.id)} aria-label="Vymazať"><Icon name="trash" size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
