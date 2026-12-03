import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, must } from '../../../lib/supabase';
import { useLoad } from '../../../lib/hooks';
import { fmtDate, fmtDateTime, timeAgo, today } from '../../../lib/dates';
import { INTAKE_LEGACY, INTAKE_QUESTIONS, PLAN_STATUS_LABEL } from '../../../lib/labels';
import type { Appointment, Checkin, Client, ClientNote, IntakeForm, MealPlan, PackageUsage, TrainingPlan } from '../../../lib/types';
import { Badge, Button, Card, Empty, Icon, Modal, Textarea, useAction } from '../../../components/ui';
import { ClientForm, type ClientDraft } from '../../../components/ClientForm';
import { planEndDate } from '../../../lib/training';
import { AttendanceCard, WeightCard } from '../../../components/ClientCards';
import { InBodyCard } from '../../../components/InBody';

export function IntakeAnswers({ intake }: { intake: IntakeForm | null | undefined }) {
  if (!intake) return <p className="muted small">Dotazník nebol odoslaný.</p>;
  if (intake.status !== 'submitted') return <p className="muted small">Dotazník odoslaný {fmtDate(intake.sent_at.slice(0, 10))}, čaká na vyplnenie.</p>;
  const a = intake.answers ?? {};
  const known = new Set(INTAKE_QUESTIONS.map((q) => q.key));
  const body = INTAKE_QUESTIONS.filter((q) => q.number && a[q.key]).map((q) => `${q.label} ${a[q.key]} ${q.number!.unit}`).join(' · ');
  const rows = [
    ...INTAKE_QUESTIONS.filter((q) => !q.number && a[q.key]).map((q) => ({ key: q.key, label: q.label })),
    ...Object.keys(a).filter((k) => !known.has(k) && a[k]).map((k) => ({ key: k, label: INTAKE_LEGACY[k] ?? k })),
  ];
  return (
    <div className="stack-sm small">
      {body && <div className="intake-body"><b>Telesné parametre:</b> {body}</div>}
      {rows.map((q) => (
        <div key={q.key}><div className="muted">{q.label}</div><div className="pre">{a[q.key]}</div></div>
      ))}
      <span className="muted">Vyplnené {fmtDateTime(intake.submitted_at)}</span>
    </div>
  );
}

export default function OverviewTab({ client, onChanged }: { client: Client; onChanged: () => void }) {
  const { data, reload } = useLoad(async () => {
    const [notes, intake, plans, meals, appts, pkgs, lastCi] = await Promise.all([
      supabase.from('client_notes').select('*').eq('client_id', client.id).order('pinned', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('intake_forms').select('*').eq('client_id', client.id).maybeSingle(),
      supabase.from('training_plans').select('*').eq('client_id', client.id).neq('status', 'archived').order('start_date', { ascending: false }),
      supabase.from('meal_plans').select('*').eq('client_id', client.id).neq('status', 'archived'),
      supabase.from('appointments').select('*').eq('client_id', client.id).gte('starts_at', new Date().toISOString()).order('starts_at').limit(5),
      supabase.from('package_usage').select('*').eq('client_id', client.id).eq('active', true),
      supabase.from('checkins').select('*').eq('client_id', client.id).order('period_date', { ascending: false }).limit(1),
    ]);
    return {
      notes: must(notes) as ClientNote[], intake: must(intake) as IntakeForm | null, plans: must(plans) as TrainingPlan[],
      meals: must(meals) as MealPlan[], appts: must(appts) as Appointment[], pkgs: must(pkgs) as PackageUsage[], lastCi: (must(lastCi) as Checkin[])[0],
    };
  }, [client.id]);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<ClientDraft>(client);
  const [note, setNote] = useState('');
  const { busy, run } = useAction();

  async function saveProfile() {
    const { id: _id, trainer_id: _t, user_id: _u, created_at: _c, ...rest } = draft as Client;
    void _id; void _t; void _u; void _c;
    const ok = await run(async () => { must(await supabase.from('clients').update(rest).eq('id', client.id).select('id')); return true; }, 'Profil uložený');
    if (ok) { setEdit(false); onChanged(); }
  }
  async function addNote() {
    if (!note.trim()) return;
    await run(async () => {
      must(await supabase.from('client_notes').insert({ trainer_id: client.trainer_id, client_id: client.id, body: note.trim() }).select('id'));
      setNote(''); await reload();
    });
  }
  async function togglePin(n: ClientNote) { await run(async () => { must(await supabase.from('client_notes').update({ pinned: !n.pinned }).eq('id', n.id).select('id')); await reload(); }); }
  async function delNote(n: ClientNote) { if (!confirm('Vymazať poznámku?')) return; await run(async () => { must(await supabase.from('client_notes').delete().eq('id', n.id).select('id')); await reload(); }); }

  const rows: [string, string | null | undefined][] = [
    ['Cieľ', client.goal], ['Skúsenosti', client.experience], ['Časové možnosti', client.availability], ['Vybavenie', client.equipment],
    ['Pohybové obmedzenia', client.limitations], ['Stravovacie preferencie', client.food_preferences],
  ];
  return (
    <div className="grid-2">
      <div className="stack">
        <AttendanceCard client={client} />
        <InBodyCard client={client} />
        <WeightCard client={client} />
        <Card title="Profil" actions={<Button size="sm" icon="edit" onClick={() => { setDraft(client); setEdit(true); }}>Upraviť</Button>}>
          <div className="stack-sm">
            <div className="row small">
              {client.email && <span><Icon name="mail" size={14} /> <a href={`mailto:${client.email}`}>{client.email}</a></span>}
              {client.phone && <span>☎ <a href={`tel:${client.phone}`}>{client.phone}</a></span>}
              {client.height_cm && <span>{client.height_cm} cm</span>}
              {client.birth_date && <span>nar. {fmtDate(client.birth_date, true)}</span>}
            </div>
            {rows.map(([l, v]) => v ? <div key={l}><div className="small muted">{l}</div><div className="pre">{v}</div></div> : null)}
            {(client.allergies.length > 0 || client.intolerances.length > 0) && (
              <div className="row">
                {client.allergies.map((a) => <Badge key={a} tone="red">Alergia: {a}</Badge>)}
                {client.intolerances.map((a) => <Badge key={a} tone="amber">Intolerancia: {a}</Badge>)}
              </div>
            )}
          </div>
        </Card>
        <Card title="Vstupný dotazník"><IntakeAnswers intake={data?.intake} /></Card>
        <Card title={<span>Interné poznámky <span className="small muted">· vidí iba tréner</span></span>}>
          <div className="stack">
            <div className="row" style={{ alignItems: 'flex-end' }}>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nová poznámka…" style={{ flex: 1 }} />
              <Button onClick={addNote} busy={busy}>Pridať</Button>
            </div>
            {data?.notes.length === 0 && <span className="muted small">Žiadne poznámky.</span>}
            {data?.notes.map((n) => (
              <div key={n.id} className="row-between" style={{ alignItems: 'flex-start', background: n.pinned ? 'var(--amber-50)' : 'var(--surface-2)', padding: 8, borderRadius: 8 }}>
                <div className="grow"><div className="pre">{n.body}</div><div className="small muted">{timeAgo(n.created_at)}{n.checkin_id ? ' · k check-inu' : ''}</div></div>
                <button className="icon-btn" title={n.pinned ? 'Odopnúť' : 'Pripnúť'} onClick={() => togglePin(n)}>📌</button>
                <button className="icon-btn danger" onClick={() => delNote(n)} aria-label="Vymazať"><Icon name="trash" size={15} /></button>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <div className="stack">
        <Card title="Aktuálne plány">
          {!data ? null : data.plans.length + data.meals.length === 0 ? <Empty>Žiadne plány.</Empty> : (
            <div className="list">
              {data.plans.map((p) => {
                const end = planEndDate(p);
                return (
                  <Link key={p.id} to={`/t/plan/${p.id}`} className="list-item">
                    <Icon name="dumbbell" />
                    <div className="grow"><div>{p.name}</div><div className="meta">{fmtDate(p.start_date)} – {fmtDate(end)}{end && end < today() ? ' · skončil' : ''}</div></div>
                    <Badge tone={p.status === 'published' ? 'green' : 'gray'}>{PLAN_STATUS_LABEL[p.status]}</Badge>
                  </Link>
                );
              })}
              {data.meals.map((p) => (
                <Link key={p.id} to={`/t/jedalnicek/${p.id}`} className="list-item">
                  <Icon name="food" />
                  <div className="grow"><div>{p.name}</div><div className="meta">Jedálniček</div></div>
                  <Badge tone={p.status === 'published' ? 'green' : 'gray'}>{PLAN_STATUS_LABEL[p.status]}</Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>
        {data?.lastCi && (
          <Card title="Posledný check-in" actions={<Link to={`/t/checkin/${data.lastCi.id}`} className="small">Otvoriť</Link>}>
            <div className="row">
              <span>{fmtDate(data.lastCi.period_date)}</span>
              {data.lastCi.weight_kg && <b>{data.lastCi.weight_kg} kg</b>}
              {data.lastCi.reviewed_at ? <Badge tone="green">Vyhodnotený</Badge> : <Badge tone="amber">Čaká na vyhodnotenie</Badge>}
            </div>
          </Card>
        )}
      </div>
      <Modal open={edit} onClose={() => setEdit(false)} title="Upraviť profil" wide
        footer={<><Button onClick={() => setEdit(false)}>Zrušiť</Button><Button variant="primary" onClick={saveProfile} busy={busy}>Uložiť</Button></>}>
        <ClientForm value={draft} onChange={setDraft} showStatus />
      </Modal>
    </div>
  );
}
