import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { useLoad } from '../../lib/hooks';
import { loadOverview, type Attention, type AttentionKind } from '../../lib/overview';
import { fmtDate, fmtTime, timeAgo, today } from '../../lib/dates';
import { APPT_KIND_LABEL, APPT_STATUS_LABEL } from '../../lib/labels';
import { supabase, must } from '../../lib/supabase';
import { Avatar, Badge, Button, Card, Empty, ErrorBox, Icon, PageHeader, Spinner, useAction } from '../../components/ui';
import { AppointmentModal, PaymentModal } from '../../components/forms';
import { NewMealPlanModal, NewPlanModal } from '../../components/planModals';
import type { Appointment } from '../../lib/types';

const GROUPS: { kinds: AttentionKind[]; title: string; icon: string; tone: 'red' | 'amber' | 'blue' | 'teal' }[] = [
  { kinds: ['checkin_new', 'intake_new'], title: 'Nové check-iny a dotazníky', icon: 'clipboard', tone: 'teal' },
  { kinds: ['checkin_late'], title: 'Oneskorené check-iny', icon: 'alert', tone: 'amber' },
  { kinds: ['message'], title: 'Neprečítané správy', icon: 'chat', tone: 'blue' },
  { kinds: ['missed_workouts'], title: 'Vynechané tréningy', icon: 'alert', tone: 'red' },
  { kinds: ['plan_ending', 'no_plan'], title: 'Plány – končia alebo chýbajú', icon: 'dumbbell', tone: 'amber' },
  { kinds: ['package_low'], title: 'Zostávajúce tréningy v balíkoch', icon: 'calendar', tone: 'amber' },
  { kinds: ['payment_overdue'], title: 'Platby po splatnosti', icon: 'euro', tone: 'red' },
];

export default function Dashboard() {
  const { session, profile } = useAuth();
  const { data, loading, error, reload } = useLoad(() => loadOverview(session!.user.id), []);
  const [modal, setModal] = useState<'plan' | 'meal' | 'payment' | null>(null);
  const [appt, setAppt] = useState<Appointment | null>(null);
  const { run } = useAction();

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox error={error} />;
  const name = (c?: { full_name: string }) => c?.full_name ?? 'Klient';
  const clientName = (id: string) => data.clients.find((c) => c.id === id)?.full_name ?? 'Klient';

  async function remindCheckin(a: Attention) {
    await run(async () => {
      must(await supabase.from('messages').insert({ trainer_id: session!.user.id, client_id: a.clientId, kind: 'reminder', reminder_type: 'checkin',
        body: 'Ahoj, nezabudni prosím vyplniť check-in. Ďakujem!' }).select('id'));
    }, 'Pripomienka odoslaná');
  }
  async function markPaid(a: Attention) {
    await run(async () => {
      must(await supabase.from('payments').update({ status: 'paid', paid_on: today() }).eq('id', a.refId!).select('id'));
      await reload();
    }, 'Platba označená ako uhradená');
  }

  return (
    <div>
      <PageHeader title={`Dobrý deň${profile?.full_name ? ', ' + profile.full_name.split(' ')[0] : ''}`} subtitle={`Dnes je ${fmtDate(today(), true)}`} />
      <div className="quick">
        <Link to="/t/klienti/novy"><span className="qi"><Icon name="user" /></span>Pridať klienta</Link>
        <button onClick={() => setModal('plan')}><span className="qi"><Icon name="dumbbell" /></span>Vytvoriť tréning</button>
        <button onClick={() => setModal('meal')}><span className="qi"><Icon name="food" /></span>Vytvoriť jedálniček</button>
        <button onClick={() => setModal('payment')}><span className="qi"><Icon name="euro" /></span>Zapísať platbu</button>
      </div>

      <div className="grid-2">
        <div className="stack">
          <Card title="Dnešné termíny" actions={<Link to="/t/kalendar" className="small">Kalendár</Link>}>
            {data.todayAppointments.length === 0 ? <Empty>Dnes nemáte žiadne termíny.</Empty> : (
              <div className="list">
                {data.todayAppointments.map((a) => (
                  <div key={a.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => setAppt(a)}>
                    <b className="nowrap">{fmtTime(a.starts_at)}</b>
                    <div className="grow">
                      <div>{name(a.client)}</div>
                      <div className="meta">{APPT_KIND_LABEL[a.kind]}{a.location ? ` · ${a.location}` : ''}</div>
                    </div>
                    <Badge tone={a.status === 'completed' ? 'green' : a.status === 'scheduled' || a.status === 'rescheduled' ? 'blue' : 'gray'}>{APPT_STATUS_LABEL[a.status]}</Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card title="Dnešné tréningy klientov">
            {data.todayWorkouts.length === 0 ? <Empty>Na dnes nie sú naplánované žiadne tréningy.</Empty> : (
              <div className="list">
                {data.todayWorkouts.map(({ workout, plan, client, done }) => (
                  <Link key={workout.id} to={`/t/plan/${plan.id}?w=${workout.id}`} className="list-item">
                    <Avatar name={name(client)} size={30} />
                    <div className="grow"><div>{name(client)}</div><div className="meta">{workout.name} · {plan.name}</div></div>
                    {done ? <Badge tone="green">Splnený</Badge> : <Badge>Čaká</Badge>}
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>

        <Card title="Treba vybaviť" actions={<Link to="/t/nastavenia" className="small">Pravidlá upozornení</Link>}>
          {data.attention.length === 0 ? <Empty>Všetko je vybavené. 👍</Empty> : (
            <div className="stack">
              {GROUPS.map((g) => {
                const items = data.attention.filter((a) => g.kinds.includes(a.kind));
                if (!items.length) return null;
                return (
                  <div key={g.title} className="todo-group">
                    <h4><Icon name={g.icon} size={14} /> {g.title} <Badge tone={g.tone}>{items.length}</Badge></h4>
                    <div className="list">
                      {items.map((a, i) => (
                        <div key={i} className="list-item">
                          <Link to={a.link} className="grow" style={{ color: 'inherit' }}>
                            <div><b>{clientName(a.clientId)}</b></div>
                            <div className="meta">{a.text}{a.kind === 'checkin_new' && a.date ? ` · ${timeAgo(a.date)}` : ''}</div>
                          </Link>
                          {a.kind === 'checkin_late' && <Button size="sm" icon="bell" onClick={() => remindCheckin(a)}>Pripomenúť</Button>}
                          {a.kind === 'payment_overdue' && <Button size="sm" icon="check" onClick={() => markPaid(a)}>Uhradené</Button>}
                          <Link to={a.link} className="btn btn-ghost btn-sm" aria-label="Otvoriť"><Icon name="arrow" size={15} /></Link>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <NewPlanModal open={modal === 'plan'} onClose={() => setModal(null)} clients={data.clients} />
      <NewMealPlanModal open={modal === 'meal'} onClose={() => setModal(null)} clients={data.clients} />
      <PaymentModal open={modal === 'payment'} onClose={() => setModal(null)} onSaved={reload} clients={data.clients} />
      <AppointmentModal open={!!appt} appointment={appt} onClose={() => setAppt(null)} onSaved={reload} clients={data.clients} />
    </div>
  );
}
