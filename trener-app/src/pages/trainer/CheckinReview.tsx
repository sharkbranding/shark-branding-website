import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase, must, signedUrl } from '../../lib/supabase';
import { fetchCheckins, fetchClient } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { addDays, fmtDate, fmtDateTime } from '../../lib/dates';
import { fillTemplate, num } from '../../lib/format';
import { MEASUREMENTS, SCALES } from '../../lib/labels';
import type { Checkin, CheckinPhoto, ClientNote, MessageTemplate, TrainingPlan } from '../../lib/types';
import { Badge, Button, Card, ErrorBox, PageHeader, Select, Spinner, Textarea, useAction } from '../../components/ui';
import { ProgressView } from '../../components/ProgressView';
import { Comments } from '../../components/Comments';

function Delta({ a, b, lowerIsBetter, unit = '' }: { a: number | null; b: number | null; lowerIsBetter?: boolean; unit?: string }) {
  if (a == null || b == null) return null;
  const d = Number(a) - Number(b);
  if (Math.abs(d) < 0.05) return <span className="muted">±0</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  return <span className={good ? 'delta-good' : 'delta-bad'}>{d > 0 ? '+' : ''}{num(d, 1)}{unit}</span>;
}

function Photos({ checkinId }: { checkinId: string }) {
  const [urls, setUrls] = useState<{ id: string; url: string | null; pose: string | null }[]>([]);
  useEffect(() => {
    supabase.from('checkin_photos').select('*').eq('checkin_id', checkinId).then(async ({ data }) => {
      const list = (data ?? []) as CheckinPhoto[];
      setUrls(await Promise.all(list.map(async (p) => ({ id: p.id, pose: p.pose, url: await signedUrl(p.path) }))));
    });
  }, [checkinId]);
  if (!urls.length) return <span className="muted small">Bez fotiek</span>;
  return <div className="photos">{urls.map((u) => u.url && <a key={u.id} href={u.url} target="_blank" rel="noreferrer"><img src={u.url} alt={u.pose ?? 'fotka'} /></a>)}</div>;
}

export default function CheckinReview() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, error, reload } = useLoad(async () => {
    const ci = must(await supabase.from('checkins').select('*').eq('id', id!).single()) as Checkin;
    const [client, all, notes, templates, plans] = await Promise.all([
      fetchClient(ci.client_id), fetchCheckins(ci.client_id),
      supabase.from('client_notes').select('*').eq('checkin_id', ci.id).then(must),
      supabase.from('message_templates').select('*').order('title').then(must),
      supabase.from('training_plans').select('*').eq('client_id', ci.client_id).eq('status', 'published').order('start_date', { ascending: false }).then(must),
    ]);
    const prev = all.find((c) => c.period_date < ci.period_date) ?? null;
    // splnené tréningy v období check-inu
    const from = prev ? addDays(prev.period_date, 1) : addDays(ci.period_date, -6);
    const ws = must(await supabase.from('plan_workouts').select('id, plan:training_plans!inner(client_id, status)').eq('plan.client_id', ci.client_id)
      .eq('plan.status', 'published').gte('scheduled_date', from).lte('scheduled_date', ci.period_date)) as { id: string }[];
    const logs = ws.length ? must(await supabase.from('workout_logs').select('workout_id').in('workout_id', ws.map((w) => w.id)).eq('completed', true)) as { workout_id: string }[] : [];
    return { ci, prev, client, notes: notes as ClientNote[], templates: templates as MessageTemplate[], plans: plans as TrainingPlan[], planned: ws.length, done: logs.length, from };
  }, [id]);
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const { busy, run } = useAction();
  useEffect(() => { if (data) setReply(data.ci.trainer_reply ?? ''); }, [data?.ci.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <ErrorBox error={error} />;
  if (!data) return <Spinner />;
  const { ci, prev, client } = data;

  async function sendReply(markReviewed: boolean) {
    await run(async () => {
      const now = new Date().toISOString();
      must(await supabase.from('checkins').update({ trainer_reply: reply || null, replied_at: reply ? now : null, reviewed_at: markReviewed ? now : ci.reviewed_at }).eq('id', ci.id).select('id'));
      if (reply.trim() && reply !== ci.trainer_reply) {
        must(await supabase.from('messages').insert({ trainer_id: ci.trainer_id, client_id: ci.client_id, body: `Odpoveď na check-in (${fmtDate(ci.period_date)}):\n${reply.trim()}` }).select('id'));
      }
      await reload();
    }, markReviewed ? 'Check-in vyhodnotený' : 'Odpoveď uložená');
  }
  async function addNote() {
    if (!note.trim()) return;
    await run(async () => { must(await supabase.from('client_notes').insert({ trainer_id: ci.trainer_id, client_id: ci.client_id, checkin_id: ci.id, body: note.trim() }).select('id')); setNote(''); await reload(); }, 'Interná poznámka uložená');
  }

  const row = (label: string, a: number | null, b: number | null | undefined, unit: string, lowerIsBetter?: boolean) => (
    <tr key={label}><td>{label}</td><td className="num">{b != null ? `${num(Number(b), 1)} ${unit}` : '–'}</td><td className="num"><b>{a != null ? `${num(Number(a), 1)} ${unit}` : '–'}</b></td>
      <td className="num"><Delta a={a} b={b ?? null} lowerIsBetter={lowerIsBetter} /></td></tr>
  );
  const enabled = (m: string) => client.checkin_metrics.includes(m);

  return (
    <div>
      <PageHeader back={`/t/klienti/${client.id}/checkiny`} title={`Check-in ${fmtDate(ci.period_date, true)}`}
        subtitle={<span className="row"><Link to={`/t/klienti/${client.id}`}>{client.full_name}</Link> · odoslaný {fmtDateTime(ci.submitted_at)}
          {ci.reviewed_at ? <Badge tone="green">Vyhodnotený</Badge> : <Badge tone="amber">Čaká na vyhodnotenie</Badge>}</span>}
        actions={data.plans[0] && <>
          <Button icon="dumbbell" onClick={() => nav(`/t/plan/${data.plans[0].id}`)}>Upraviť tréningový plán</Button>
          <Button icon="food" onClick={() => nav(`/t/klienti/${client.id}/jedalnicek`)}>Jedálniček</Button>
        </>} />

      <div className="grid-2">
        <div className="stack">
          <Card title="Porovnanie s predošlým check-inom">
            <div className="table-wrap">
              <table className="compare">
                <thead><tr><th></th><th className="right">{prev ? fmtDate(prev.period_date) : 'Predošlý'}</th><th className="right">{fmtDate(ci.period_date)}</th><th className="right">Zmena</th></tr></thead>
                <tbody>
                  {row('Hmotnosť', ci.weight_kg, prev?.weight_kg, 'kg', true)}
                  {MEASUREMENTS.map((m) => (ci[m.key] != null || prev?.[m.key] != null) && row(m.label, ci[m.key], prev?.[m.key], 'cm', m.key !== 'arm_cm' && m.key !== 'chest_cm'))}
                  <tr><td>Splnené tréningy (podľa záznamov)</td><td className="num">{prev?.workouts_done != null ? `${prev.workouts_done}/${prev.workouts_planned}` : '–'}</td>
                    <td className="num"><b>{data.done}/{data.planned}</b>{ci.workouts_done != null && <div className="small muted">klient uvádza {ci.workouts_done}/{ci.workouts_planned}</div>}</td><td></td></tr>
                  {SCALES.filter((s) => ci[s.key] != null || prev?.[s.key] != null).map((s) => (
                    <tr key={s.key}><td>{s.label}</td><td className="num">{prev?.[s.key] ?? '–'}</td><td className="num"><b>{ci[s.key] ?? '–'}</b>/10</td>
                      <td className="num"><Delta a={ci[s.key]} b={prev?.[s.key] ?? null} lowerIsBetter={s.key === 'hunger' || s.key === 'stress'} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {(client.checkin_questions.length > 0 || ci.client_note) && (
            <Card title="Odpovede klienta">
              <div className="stack-sm">
                {client.checkin_questions.map((q) => (
                  <div key={q.id}><div className="small muted">{q.text}</div><div className="pre">{ci.answers?.[q.id] || '–'}</div>
                    {prev?.answers?.[q.id] && <div className="small muted">predtým: {prev.answers[q.id]}</div>}</div>
                ))}
                {ci.client_note && <div><div className="small muted">Poznámka klienta</div><div className="pre">{ci.client_note}</div></div>}
              </div>
            </Card>
          )}
          {enabled('photos') && (
            <div className="grid-2">
              <Card title={`Fotky ${fmtDate(ci.period_date)}`}><Photos checkinId={ci.id} /></Card>
              {prev && <Card title={`Fotky ${fmtDate(prev.period_date)}`}><Photos checkinId={prev.id} /></Card>}
            </div>
          )}
        </div>
        <div className="stack">
          <Card title="Odpoveď klientovi">
            <div className="stack-sm">
              {data.templates.length > 0 && (
                <Select value="" onChange={(e) => { const t = data.templates.find((x) => x.id === e.target.value); if (t) setReply(fillTemplate(t.body, client.full_name)); }}>
                  <option value="">Vložiť šablónu odpovede…</option>
                  {data.templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </Select>
              )}
              <Textarea rows={5} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Napíšte spätnú väzbu – klient ju uvidí pri check-ine aj v správach." />
              <div className="row">
                <Button variant="primary" icon="check" onClick={() => sendReply(true)} busy={busy}>{ci.reviewed_at ? 'Uložiť odpoveď' : 'Odpovedať a vyhodnotiť'}</Button>
                {!ci.reviewed_at && <Button onClick={() => sendReply(false)} busy={busy}>Iba uložiť</Button>}
              </div>
              {ci.replied_at && <span className="small muted">Odpoveď odoslaná {fmtDateTime(ci.replied_at)}</span>}
            </div>
          </Card>
          <Card title={<span>Interná poznámka <span className="small muted">· klient ju nevidí</span></span>}>
            <div className="stack-sm">
              {data.notes.map((n) => <div key={n.id} className="small pre" style={{ background: 'var(--surface-2)', padding: 8, borderRadius: 6 }}>{n.body}</div>)}
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Napr. znížiť objem, sledovať spánok…" />
              <Button size="sm" onClick={addNote}>Pridať poznámku</Button>
            </div>
          </Card>
          <Card title="Komentáre k check-inu"><Comments targetType="checkin" targetId={ci.id} clientId={client.id} trainerId={client.trainer_id} /></Card>
        </div>
      </div>
      <h2 style={{ margin: '20px 0 12px' }}>Trend a výkon</h2>
      <ProgressView clientId={client.id} />
    </div>
  );
}
