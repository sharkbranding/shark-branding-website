import { useState } from 'react';
import { supabase, must } from '../../lib/supabase';
import { fetchClients } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { addDays, combineLocal, DAY_LONG, fmtDate, fmtTime, isoOfTs, mondayOf, today, weekdayOf } from '../../lib/dates';
import { APPT_KIND_LABEL, APPT_STATUS_LABEL } from '../../lib/labels';
import type { Appointment } from '../../lib/types';
import { Badge, Button, Card, Empty, PageHeader, Spinner, Tabs } from '../../components/ui';
import { AppointmentModal } from '../../components/forms';

export default function CalendarPage() {
  const [view, setView] = useState<'day' | 'week'>(() => (window.innerWidth < 900 ? 'day' : 'week'));
  const [anchor, setAnchor] = useState(today());
  const start = view === 'week' ? mondayOf(anchor) : anchor;
  const end = view === 'week' ? addDays(start, 7) : addDays(start, 1);
  const { data: clients } = useLoad(fetchClients, []);
  const { data, loading, reload } = useLoad(async () => must(await supabase.from('appointments').select('*')
    .gte('starts_at', combineLocal(start, '00:00')).lt('starts_at', combineLocal(end, '00:00')).order('starts_at')) as Appointment[], [start, end]);
  const [edit, setEdit] = useState<Appointment | null | 'new'>(null);
  const [newDate, setNewDate] = useState(today());
  const name = (id: string) => clients?.find((c) => c.id === id)?.full_name ?? '…';
  const days = Array.from({ length: view === 'week' ? 7 : 1 }, (_, i) => addDays(start, i));
  const step = view === 'week' ? 7 : 1;

  const apptCard = (a: Appointment) => (
    <div key={a.id} className={`appt ${a.kind} st-${a.status}`} onClick={() => setEdit(a)}>
      <b>{fmtTime(a.starts_at)}</b> {name(a.client_id)}
      <div className="small">{APPT_KIND_LABEL[a.kind]}{a.status !== 'scheduled' ? ` · ${APPT_STATUS_LABEL[a.status]}` : ''}</div>
    </div>
  );

  return (
    <div>
      <PageHeader title="Kalendár" subtitle={view === 'week' ? `${fmtDate(start)} – ${fmtDate(addDays(start, 6), true)}` : `${DAY_LONG[weekdayOf(start)]} ${fmtDate(start, true)}`}
        actions={<>
          <Button icon="back" onClick={() => setAnchor(addDays(anchor, -step))} aria-label="Predchádzajúce" />
          <Button onClick={() => setAnchor(today())}>Dnes</Button>
          <Button icon="arrow" onClick={() => setAnchor(addDays(anchor, step))} aria-label="Ďalšie" />
          <Button variant="primary" icon="plus" onClick={() => { setNewDate(anchor); setEdit('new'); }}>Nový termín</Button>
        </>} />
      <Tabs tabs={[{ key: 'day', label: 'Deň' }, { key: 'week', label: 'Týždeň' }]} value={view} onChange={setView} />
      {loading && !data ? <Spinner /> : view === 'week' ? (
        <div className="cal-week">
          {days.map((d, i) => (
            <div key={d} className={`cal-day ${d === today() ? 'today' : ''}`}>
              <div className="cal-day-head"><span>{DAY_LONG[i]} {fmtDate(d).slice(3)}</span>
                <button className="icon-btn" title="Pridať termín" onClick={() => { setNewDate(d); setEdit('new'); }}>+</button></div>
              {(data ?? []).filter((a) => isoOfTs(a.starts_at) === d).map(apptCard)}
            </div>
          ))}
        </div>
      ) : (
        <Card>
          {(data ?? []).length === 0 ? <Empty>Žiadne termíny.</Empty> : (
            <div className="list">
              {(data ?? []).map((a) => (
                <div key={a.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => setEdit(a)}>
                  <b className="nowrap">{fmtTime(a.starts_at)}</b>
                  <div className="grow"><div>{name(a.client_id)}</div><div className="meta">{APPT_KIND_LABEL[a.kind]} · {a.duration_min} min{a.location ? ` · ${a.location}` : ''}</div></div>
                  <Badge tone={a.status === 'completed' ? 'green' : a.status === 'no_show' ? 'red' : a.status === 'cancelled' ? 'gray' : 'blue'}>{APPT_STATUS_LABEL[a.status]}</Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
      {clients && <AppointmentModal open={edit !== null} appointment={edit === 'new' ? null : edit} defaultDate={newDate} onClose={() => setEdit(null)} onSaved={reload} clients={clients} />}
    </div>
  );
}
