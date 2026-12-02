import { useState } from 'react';
import { supabase, must } from '../../../lib/supabase';
import { useLoad } from '../../../lib/hooks';
import { fmtDateTime } from '../../../lib/dates';
import { APPT_KIND_LABEL, APPT_STATUS_LABEL } from '../../../lib/labels';
import type { Appointment, Client } from '../../../lib/types';
import { Badge, Button, Card, Empty } from '../../../components/ui';
import { AppointmentModal } from '../../../components/forms';

export default function CalendarTab({ client }: { client: Client }) {
  const { data, reload } = useLoad(async () => must(await supabase.from('appointments').select('*').eq('client_id', client.id).order('starts_at', { ascending: false })) as Appointment[], [client.id]);
  const [edit, setEdit] = useState<Appointment | null | 'new'>(null);
  const now = new Date().toISOString();
  const upcoming = (data ?? []).filter((a) => a.starts_at >= now).reverse();
  const past = (data ?? []).filter((a) => a.starts_at < now);
  const row = (a: Appointment) => (
    <div key={a.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => setEdit(a)}>
      <div className="grow"><b>{fmtDateTime(a.starts_at)}</b><div className="meta">{APPT_KIND_LABEL[a.kind]}{a.location ? ` · ${a.location}` : ''}{a.deducted ? ' · odpočítané z balíka' : ''}</div></div>
      <Badge tone={a.status === 'completed' ? 'green' : a.status === 'no_show' ? 'red' : a.status === 'cancelled' ? 'gray' : 'blue'}>{APPT_STATUS_LABEL[a.status]}</Badge>
    </div>
  );
  return (
    <div className="grid-2">
      <Card title="Naplánované" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setEdit('new')}>Nový termín</Button>}>
        {upcoming.length ? <div className="list">{upcoming.map(row)}</div> : <Empty>Žiadne naplánované termíny.</Empty>}
      </Card>
      <Card title="História">{past.length ? <div className="list">{past.map(row)}</div> : <Empty>Žiadne minulé termíny.</Empty>}</Card>
      <AppointmentModal open={edit !== null} appointment={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={reload} clients={[client]} defaultClientId={client.id} />
    </div>
  );
}
