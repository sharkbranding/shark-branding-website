import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, must } from '../../lib/supabase';
import { fetchClients } from '../../lib/api';
import { useLoad, useMediaQuery } from '../../lib/hooks';
import { addDays, addMonths, combineLocal, DAY_LONG, DAY_SHORT, fmtDate, fmtTime, isoOfTs, mondayOf, monthEnd, monthLabel, monthStart, parseISO, today, weekdayOf } from '../../lib/dates';
import { APPT_KIND_LABEL, APPT_STATUS_LABEL } from '../../lib/labels';
import type { Appointment, Client } from '../../lib/types';
import { Avatar, Button, Icon, PageHeader, Spinner, Tabs, useAction } from '../../components/ui';
import { plural } from '../../lib/format';
import { AppointmentModal, setAttendance } from '../../components/forms';

const HOURS = Array.from({ length: 16 }, (_, i) => i + 6); // 6:00 – 21:00

export function apptTone(a: Pick<Appointment, 'status'>) {
  return a.status === 'completed' ? 'done' : a.status === 'no_show' ? 'missed' : a.status === 'cancelled' ? 'cancelled' : 'planned';
}

/** Riadok termínu s rýchlou dochádzkou (✓ prišiel / ✗ neprišiel). */
export function ApptRow({ a, client, onOpen, onChanged, showDate, dateTitle }: { a: Appointment; client?: Client; onOpen: () => void; onChanged: () => void; showDate?: boolean; dateTitle?: boolean }) {
  const { run } = useAction();
  const tone = apptTone(a);
  const past = new Date(a.starts_at).getTime() < Date.now() + 30 * 60000;
  async function mark(status: 'completed' | 'no_show' | 'scheduled') {
    await run(async () => { await setAttendance(a, status); onChanged(); },
      status === 'completed' ? `${client?.full_name.split(' ')[0] ?? 'Klient'} prišiel/a – odpočítané z balíka` : status === 'no_show' ? 'Zapísané: neprišiel/a' : 'Vrátené');
  }
  return (
    <div className={`slot-appt ${tone}`}>
      <button className="slot-main" onClick={onOpen}>
        {!dateTitle && <Avatar name={client?.full_name ?? '?'} size={36} />}
        <span className="grow" style={{ minWidth: 0, textAlign: 'left' }}>
          <span className="title">{dateTitle ? `${fmtDate(isoOfTs(a.starts_at))} · ${fmtTime(a.starts_at)}` : client?.full_name ?? '…'}</span>
          <span className="meta">{showDate && !dateTitle ? `${fmtDate(isoOfTs(a.starts_at))} · ` : ''}{dateTitle ? '' : `${fmtTime(a.starts_at)} · `}{a.duration_min} min{a.kind !== 'personal' ? ` · ${APPT_KIND_LABEL[a.kind]}` : ''}{tone === 'cancelled' ? ' · zrušený' : ''}</span>
        </span>
      </button>
      {tone === 'planned' && past && <>
        <button className="att att-yes" onClick={() => mark('completed')} aria-label="Prišiel">✓</button>
        <button className="att att-no" onClick={() => mark('no_show')} aria-label="Neprišiel">✗</button>
      </>}
      {tone === 'done' && <button className="att-state yes" onClick={() => mark('scheduled')} title="Zrušiť označenie">✓ prišiel/a</button>}
      {tone === 'missed' && <button className="att-state no" onClick={() => mark('scheduled')} title="Zrušiť označenie">✗ neprišiel/a</button>}
    </div>
  );
}

export default function CalendarPage() {
  const desktop = useMediaQuery('(min-width: 1100px)');
  const [view, setView] = useState<'day' | 'week' | 'month'>(desktop ? 'week' : 'day');
  const [day, setDay] = useState(today());
  const monday = mondayOf(day);
  const gridStart = mondayOf(monthStart(day));
  const gridEnd = addDays(mondayOf(monthEnd(day)), 7);
  const rangeStart = view === 'month' ? gridStart : monday;
  const rangeEnd = view === 'month' ? gridEnd : addDays(monday, 7);
  const { data: clients, reload: reloadClients } = useLoad(fetchClients, []);
  const { data, loading, reload } = useLoad(async () => must(await supabase.from('appointments').select('*')
    .gte('starts_at', combineLocal(rangeStart, '00:00')).lt('starts_at', combineLocal(rangeEnd, '00:00')).order('starts_at')) as Appointment[], [rangeStart, rangeEnd]);
  const [edit, setEdit] = useState<Appointment | null | 'new'>(null);
  const [slot, setSlot] = useState<{ date: string; time: string }>({ date: today(), time: '17:00' });
  const clientOf = (id: string) => clients?.find((c) => c.id === id);
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const list = data ?? [];
  const ofDay = (d: string) => list.filter((a) => isoOfTs(a.starts_at) === d);
  const add = (date: string, time: string) => { setSlot({ date, time }); setEdit('new'); };
  const refresh = () => { void reload(); void reloadClients(); };
  const dayAppts = ofDay(day);
  // denný pohľad: posunúť na aktuálnu hodinu (alebo prvý termín dňa)
  useEffect(() => {
    if (view !== 'day' || !data) return;
    const first = ofDay(day).find((a) => a.status !== 'cancelled');
    const h = day === today() ? new Date().getHours() - 1 : first ? new Date(first.starts_at).getHours() : null;
    if (h != null) document.getElementById(`h-${Math.max(HOURS[0], Math.min(HOURS[HOURS.length - 1], h))}`)?.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior });
  }, [view, day, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const extra = dayAppts.filter((a) => { const h = new Date(a.starts_at).getHours(); return h < HOURS[0] || h > HOURS[HOURS.length - 1]; });

  return (
    <div>
      <PageHeader title="Kalendár" subtitle={view === 'month' ? <span style={{ textTransform: 'capitalize' }}>{monthLabel(day)}</span> : `${fmtDate(monday)} – ${fmtDate(addDays(monday, 6), true)}`}
        actions={<>
          <Button icon="back" onClick={() => setDay(view === 'month' ? addMonths(day, -1) : addDays(day, -7))} aria-label="Predchádzajúce" />
          <Button onClick={() => setDay(today())}>Dnes</Button>
          <Button icon="arrow" onClick={() => setDay(view === 'month' ? addMonths(day, 1) : addDays(day, 7))} aria-label="Ďalšie" />
          <Button variant="primary" icon="plus" onClick={() => add(day, '17:00')}>Zapísať klienta</Button>
        </>} />

      {view !== 'month' && <div className="week-strip">
        {week.map((d, i) => {
          const items = ofDay(d).filter((a) => a.status !== 'cancelled');
          return (
            <button key={d} className={`ws-day ${d === day ? 'active' : ''} ${d === today() ? 'is-today' : ''}`} onClick={() => { setDay(d); if (!desktop) setView('day'); }}>
              <span className="ws-name">{DAY_SHORT[i]}</span>
              <span className="ws-num">{parseISO(d).getDate()}</span>
              <span className="ws-count">{items.length || ''}</span>
              <DayBar items={items} />
            </button>
          );
        })}
      </div>}

      <Tabs tabs={[{ key: 'day', label: 'Deň' }, { key: 'week', label: 'Týždeň' }, { key: 'month', label: 'Mesiac' }]} value={view} onChange={setView} />

      {loading && !data ? <Spinner /> : view === 'month' ? (
        <MonthGrid day={day} start={gridStart} list={list} clientOf={clientOf} desktop={desktop}
          onPick={(d) => { setDay(d); setView('day'); }} />
      ) : view === 'day' ? (
        <div className="card">
          <div className="card-head"><h3 style={{ textTransform: 'capitalize' }}>{DAY_LONG[weekdayOf(day)]} {fmtDate(day).slice(3)}</h3>
            <span className="row small" style={{ gap: 10 }}>
              <b>{plural(dayAppts.filter((a) => a.status !== 'cancelled').length, 'tréning', 'tréningy', 'tréningov')}</b>
              {dayAppts.some((a) => a.status === 'completed') && <span style={{ color: 'var(--green)', fontWeight: 700 }}>✓ {dayAppts.filter((a) => a.status === 'completed').length}</span>}
              {dayAppts.some((a) => a.status === 'no_show') && <span style={{ color: 'var(--red)', fontWeight: 700 }}>✗ {dayAppts.filter((a) => a.status === 'no_show').length}</span>}
              {dayAppts.some((a) => apptTone(a) === 'planned') && <span className="muted">čaká {dayAppts.filter((a) => apptTone(a) === 'planned').length}</span>}
            </span></div>
          <div className="card-body timeline">
            {extra.map((a) => <div key={a.id} className="hour-row"><span className="hour">{fmtTime(a.starts_at)}</span><div className="hour-slot"><ApptRow a={a} client={clientOf(a.client_id)} onOpen={() => setEdit(a)} onChanged={reload} /></div></div>)}
            {HOURS.map((h) => {
              const items = dayAppts.filter((a) => new Date(a.starts_at).getHours() === h);
              const time = `${String(h).padStart(2, '0')}:00`;
              return (
                <div key={h} id={`h-${h}`} className="hour-row">
                  <span className="hour">{time}</span>
                  <div className="hour-slot">
                    {items.map((a) => <ApptRow key={a.id} a={a} client={clientOf(a.client_id)} onOpen={() => setEdit(a)} onChanged={reload} />)}
                    {items.filter((a) => a.status !== 'cancelled').length === 0 && (
                      <button className="free-slot" onClick={() => add(day, time)}><Icon name="plus" size={15} /> voľné</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="cal-week">
          {week.map((d, i) => (
            <div key={d} className={`cal-day ${d === today() ? 'today' : ''}`}>
              <div className="cal-day-head"><button className="btn btn-ghost btn-sm" style={{ padding: 0 }} onClick={() => { setDay(d); setView('day'); }}>{DAY_LONG[i]} {fmtDate(d).slice(3)}{ofDay(d).filter((a) => a.status !== 'cancelled').length ? <span className="badge badge-gray" style={{ marginLeft: 6 }}>{ofDay(d).filter((a) => a.status !== 'cancelled').length}</span> : null}</button>
                <button className="icon-btn" title="Zapísať klienta" onClick={() => add(d, '17:00')}><Icon name="plus" size={15} /></button></div>
              {ofDay(d).map((a) => (
                <div key={a.id} className={`appt ${apptTone(a)}`} onClick={() => setEdit(a)} title={`${APPT_STATUS_LABEL[a.status]} · ${APPT_KIND_LABEL[a.kind]}`}>
                  <b>{fmtTime(a.starts_at)}</b> <span className="appt-name">{clientOf(a.client_id)?.full_name ?? '…'}</span>
                  {a.status === 'completed' && <span className="appt-mark">✓</span>}{a.status === 'no_show' && <span className="appt-mark">✗</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      <p className="small muted" style={{ marginTop: 12 }}>Ťukni na voľnú hodinu a napíš meno – nového klienta aplikácia založí sama. Termíny vidíš aj v profile klienta. <Link to="/t/klienti" className="link">Klienti</Link></p>
      {clients && <AppointmentModal open={edit !== null} appointment={edit === 'new' ? null : edit} defaultDate={slot.date} defaultTime={slot.time}
        onClose={() => setEdit(null)} onSaved={refresh} clients={clients} />}
    </div>
  );
}

function MonthGrid({ day, start, list, clientOf, desktop, onPick }: {
  day: string; start: string; list: Appointment[]; clientOf: (id: string) => Client | undefined; desktop: boolean; onPick: (d: string) => void;
}) {
  const month = day.slice(0, 7);
  const weeks = Math.ceil((parseISO(addDays(mondayOf(monthEnd(day)), 7)).getTime() - parseISO(start).getTime()) / (7 * 86400000));
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const ofDay = (d: string) => list.filter((a) => isoOfTs(a.starts_at) === d && a.status !== 'cancelled');
  const inMonth = list.filter((a) => isoOfTs(a.starts_at).startsWith(month) && a.status !== 'cancelled');
  return (
    <div className="stack">
      <div className="month-grid">
        {DAY_SHORT.map((d) => <div key={d} className="mg-head">{d}</div>)}
        {cells.map((d) => {
          const items = ofDay(d);
          return (
            <button key={d} className={`mg-day ${d.slice(0, 7) !== month ? 'other' : ''} ${d === today() ? 'is-today' : ''}`} onClick={() => onPick(d)}>
              <span className="mg-num">{parseISO(d).getDate()}</span>
              {desktop ? (
                <span className="mg-names">
                  {items.slice(0, 6).map((a) => <span key={a.id} className={`mg-name ${apptTone(a)}`}>{fmtTime(a.starts_at)} {clientOf(a.client_id)?.full_name.split(' ')[0] ?? ''}</span>)}
                  {items.length > 6 && <span className="small muted" style={{ paddingLeft: 4 }}>+{items.length - 6} ďalší</span>}
                </span>
              ) : (
                <>{items.length > 0 && <span className="mg-count">{items.length}</span>}<DayBar items={items} /></>
              )}
            </button>
          );
        })}
      </div>
      <div className="row small muted">
        <span><b style={{ color: 'var(--text)' }}>{inMonth.length}</b> termínov v mesiaci</span>
        <span style={{ color: 'var(--green)', fontWeight: 700 }}>● {inMonth.filter((a) => a.status === 'completed').length} prišli</span>
        <span style={{ color: 'var(--red)', fontWeight: 700 }}>● {inMonth.filter((a) => a.status === 'no_show').length} neprišli</span>
        <span>● {inMonth.filter((a) => a.status === 'scheduled' || a.status === 'rescheduled').length} naplánované</span>
      </div>
    </div>
  );
}

/** tenký pruh: podiel prišli / neprišli / naplánované */
function DayBar({ items }: { items: Appointment[] }) {
  if (!items.length) return <span className="day-bar empty" />;
  const n = (t: string) => items.filter((a) => apptTone(a) === t).length;
  return (
    <span className="day-bar" aria-label={`${n('done')} prišli, ${n('missed')} neprišli, ${n('planned')} naplánované`}>
      {(['done', 'missed', 'planned'] as const).map((t) => n(t) > 0 && <i key={t} className={t} style={{ flex: n(t) }} />)}
    </span>
  );
}
