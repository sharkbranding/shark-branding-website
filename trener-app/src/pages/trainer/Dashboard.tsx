import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { useLoad } from '../../lib/hooks';
import { loadOverview, type Attention, type AttentionKind } from '../../lib/overview';
import { DAY_LONG, fmtDate, monthEnd, monthStart, timeAgo, today, weekdayOf } from '../../lib/dates';
import { eur } from '../../lib/format';
import { supabase, must } from '../../lib/supabase';
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Icon, Spinner, useAction } from '../../components/ui';
import { AppointmentModal, PaymentModal } from '../../components/forms';
import { NewMealPlanModal, NewPlanModal } from '../../components/planModals';
import { InstallHint } from '../../components/InstallHint';
import { ApptRow, apptTone } from './CalendarPage';
import type { Appointment } from '../../lib/types';

const GROUPS: { kinds: AttentionKind[]; title: string; icon: string; tone: 'red' | 'amber' | 'blue' | 'teal' }[] = [
  { kinds: ['checkin_new', 'intake_new'], title: 'Nové check-iny a dotazníky', icon: 'clipboard', tone: 'teal' },
  { kinds: ['message'], title: 'Neprečítané správy', icon: 'chat', tone: 'blue' },
  { kinds: ['payment_overdue'], title: 'Platby po splatnosti', icon: 'euro', tone: 'red' },
  { kinds: ['package_low'], title: 'Dochádzajúce balíky', icon: 'calendar', tone: 'amber' },
  { kinds: ['checkin_late'], title: 'Oneskorené check-iny', icon: 'alert', tone: 'amber' },
  { kinds: ['missed_workouts'], title: 'Vynechané tréningy', icon: 'alert', tone: 'red' },
  { kinds: ['plan_ending', 'no_plan'], title: 'Plány – končia alebo chýbajú', icon: 'dumbbell', tone: 'amber' },
];

function greeting() {
  const h = new Date().getHours();
  return h < 10 ? 'Dobré ráno' : h < 18 ? 'Dobrý deň' : 'Dobrý večer';
}

export default function Dashboard() {
  const { session, profile } = useAuth();
  const { data, loading, error, reload } = useLoad(() => loadOverview(session!.user.id), []);
  const { data: revenue, reload: reloadRevenue } = useLoad(async () => {
    const m = monthStart(today());
    const rows = must(await supabase.from('payments').select('amount_eur').eq('status', 'paid').gte('paid_on', m).lte('paid_on', monthEnd(m))) as { amount_eur: number }[];
    return rows.reduce((s, r) => s + Number(r.amount_eur), 0);
  }, []);
  const [modal, setModal] = useState<'plan' | 'meal' | 'payment' | 'appt' | null>(null);
  const [appt, setAppt] = useState<Appointment | null>(null);
  const { run } = useAction();

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox error={error} />;
  const clientOf = (id: string) => data.clients.find((c) => c.id === id);
  const clientName = (id: string) => clientOf(id)?.full_name ?? 'Klient';
  const activeClients = data.clients.filter((c) => c.status === 'active').length;
  const todays = data.todayAppointments.filter((a) => a.status !== 'cancelled');
  const done = todays.filter((a) => apptTone(a) === 'done').length;
  const missed = todays.filter((a) => apptTone(a) === 'missed').length;
  const waiting = todays.filter((a) => apptTone(a) === 'planned').length;
  const refresh = () => { void reload(); void reloadRevenue(); };

  async function remindCheckin(a: Attention) {
    await run(async () => {
      must(await supabase.from('messages').insert({ trainer_id: session!.user.id, client_id: a.clientId, kind: 'reminder', reminder_type: 'checkin',
        body: 'Ahoj, nezabudni prosím vyplniť check-in. Ďakujem!' }).select('id'));
    }, 'Pripomienka odoslaná');
  }
  async function markPaid(a: Attention) {
    await run(async () => {
      must(await supabase.from('payments').update({ status: 'paid', paid_on: today() }).eq('id', a.refId!).select('id'));
      refresh();
    }, 'Platba označená ako uhradená');
  }

  return (
    <div>
      <div className="dash-head">
        <div>
          <div className="date">{DAY_LONG[weekdayOf(today())]}, {fmtDate(today(), true).slice(3)}</div>
          <h1>{greeting()}, {profile?.full_name?.split(' ')[0] ?? 'Mario'}</h1>
        </div>
        <Button variant="primary" icon="plus" onClick={() => setModal('appt')} className="hide-mobile">Zapísať klienta</Button>
      </div>

      <div className="dash-kpis">
        <Link to="/t/kalendar" className="dash-kpi hot">
          <span className="k-top">Dnes tréningov <span className="k-icon"><Icon name="calendar" size={15} /></span></span>
          <span className="k-val">{todays.length}</span>
          <span className="k-sub">{waiting ? `${waiting} ešte čaká` : todays.length ? 'všetko odchodené' : 'voľný deň'}</span>
        </Link>
        <div className="dash-kpi">
          <span className="k-top">Dochádzka dnes <span className="k-icon"><Icon name="check" size={15} /></span></span>
          <span className="k-val"><span style={{ color: 'var(--green)' }}>{done}</span><span className="muted" style={{ fontWeight: 500 }}> / </span><span style={{ color: missed ? 'var(--red)' : undefined }}>{missed}</span></span>
          <span className="k-sub">prišli / neprišli</span>
        </div>
        <a href="#todo" className="dash-kpi">
          <span className="k-top">Na vybavenie <span className="k-icon"><Icon name="bell" size={15} /></span></span>
          <span className="k-val" style={{ color: data.attention.length ? 'var(--amber)' : undefined }}>{data.attention.length}</span>
          <span className="k-sub">{activeClients} aktívnych klientov</span>
        </a>
        <Link to="/t/platby" className="dash-kpi">
          <span className="k-top">Tržby v mesiaci <span className="k-icon"><Icon name="euro" size={15} /></span></span>
          <span className="k-val">{revenue == null ? '…' : eur(revenue).replace(',00', '')}</span>
          <span className="k-sub">{data.attention.filter((a) => a.kind === 'payment_overdue').length ? `${data.attention.filter((a) => a.kind === 'payment_overdue').length} po splatnosti` : 'zaplatené'}</span>
        </Link>
      </div>

      <div className="quick">
        <Link to="/t/klienti/novy"><span className="qi"><Icon name="user" /></span>Pridať klienta</Link>
        <button onClick={() => setModal('plan')}><span className="qi"><Icon name="dumbbell" /></span>Vytvoriť tréning</button>
        <button onClick={() => setModal('meal')}><span className="qi"><Icon name="food" /></span>Vytvoriť jedálniček</button>
        <button onClick={() => setModal('payment')}><span className="qi"><Icon name="euro" /></span>Zapísať platbu</button>
      </div>

      <div style={{ marginBottom: 16 }}><InstallHint /></div>

      <div className="grid-2">
        <div className="stack">
          <Card title="Dnešný rozpis" actions={<><Button size="sm" icon="plus" onClick={() => setModal('appt')}>Termín</Button><Link to="/t/kalendar" className="btn btn-ghost btn-sm">Kalendár</Link></>}>
            {todays.length === 0 ? (
              <Empty action={<Button size="sm" icon="plus" onClick={() => setModal('appt')}>Zapísať termín</Button>}>Dnes nemáš naplánované tréningy.</Empty>
            ) : (
              <div className="stack-sm">
                {todays.map((a) => <ApptRow key={a.id} a={a} client={clientOf(a.client_id)} onOpen={() => setAppt(a)} onChanged={refresh} />)}
              </div>
            )}
          </Card>
          {data.todayWorkouts.length > 0 && (
            <Card title="Online klienti – dnešné tréningy">
              <div className="list">
                {data.todayWorkouts.map(({ workout, plan, client, done: d }) => (
                  <Link key={workout.id} to={`/t/plan/${plan.id}?w=${workout.id}`} className="list-item">
                    <Avatar name={client?.full_name ?? '?'} size={34} />
                    <div className="grow"><div className="title">{client?.full_name}</div><div className="meta">{workout.name}</div></div>
                    {d ? <Badge tone="green">Odcvičené</Badge> : <Badge tone="gray">Čaká</Badge>}
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div id="todo">
          <Card title="Treba vybaviť" actions={<Link to="/t/nastavenia">Pravidlá</Link>}>
            {data.attention.length === 0 ? <Empty>Všetko je vybavené.</Empty> : (
              <div className="stack">
                {GROUPS.map((g) => {
                  const items = data.attention.filter((a) => g.kinds.includes(a.kind));
                  if (!items.length) return null;
                  return (
                    <div key={g.title} className="todo-group">
                      <h4><Icon name={g.icon} size={13} /> {g.title} <Badge tone={g.tone}>{items.length}</Badge></h4>
                      <div className="list">
                        {items.slice(0, 6).map((a, i) => (
                          <div key={i} className="list-item">
                            <Avatar name={clientName(a.clientId)} size={32} />
                            <Link to={a.link} className="grow">
                              <div className="title">{clientName(a.clientId)}</div>
                              <div className="meta">{a.text}{a.kind === 'checkin_new' && a.date ? ` · ${timeAgo(a.date)}` : ''}</div>
                            </Link>
                            {a.kind === 'checkin_late' && <Button size="sm" onClick={() => remindCheckin(a)}>Pripomenúť</Button>}
                            {a.kind === 'payment_overdue' && <Button size="sm" onClick={() => markPaid(a)}>Uhradené</Button>}
                            <Link to={a.link} className="icon-btn" aria-label="Otvoriť"><Icon name="arrow" size={15} /></Link>
                          </div>
                        ))}
                        {items.length > 6 && <span className="small muted" style={{ paddingTop: 6 }}>a ďalších {items.length - 6}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      <NewPlanModal open={modal === 'plan'} onClose={() => setModal(null)} clients={data.clients} />
      <NewMealPlanModal open={modal === 'meal'} onClose={() => setModal(null)} clients={data.clients} />
      <PaymentModal open={modal === 'payment'} onClose={() => setModal(null)} onSaved={refresh} clients={data.clients} />
      <AppointmentModal open={modal === 'appt' || !!appt} appointment={appt} defaultDate={today()} onClose={() => { setAppt(null); setModal(null); }} onSaved={refresh} clients={data.clients} />
    </div>
  );
}
