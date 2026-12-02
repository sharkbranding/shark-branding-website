import { supabase, must } from '../../lib/supabase';
import { useLoad } from '../../lib/hooks';
import { fmtDate, fmtDateTime } from '../../lib/dates';
import { APPT_KIND_LABEL, APPT_STATUS_LABEL } from '../../lib/labels';
import type { Appointment, PackageUsage } from '../../lib/types';
import { Badge, Card, Empty, Spinner } from '../../components/ui';

export default function ClientAppointments() {
  const { data } = useLoad(async () => ({
    appts: must(await supabase.from('appointments').select('*').order('starts_at', { ascending: false }).limit(50)) as Appointment[],
    pkgs: must(await supabase.from('package_usage').select('*').eq('active', true)) as PackageUsage[],
  }), []);
  if (!data) return <Spinner />;
  const now = new Date().toISOString();
  const upcoming = data.appts.filter((a) => a.starts_at >= now && a.status !== 'cancelled').reverse();
  const past = data.appts.filter((a) => a.starts_at < now);
  return (
    <div className="stack">
      <h2>Termíny</h2>
      {data.pkgs.filter((p) => p.kind === 'package').map((p) => (
        <Card key={p.id} title={p.name}>
          <b style={{ fontSize: '1.4rem' }}>{p.sessions_left}</b> <span className="muted">z {p.sessions_total} tréningov zostáva</span>
          {p.valid_until && <div className="small muted">platnosť do {fmtDate(p.valid_until)}</div>}
        </Card>
      ))}
      <Card title="Naplánované">
        {upcoming.length ? <div className="list">{upcoming.map((a) => <div key={a.id} className="list-item"><div className="grow"><b>{fmtDateTime(a.starts_at)}</b><div className="meta">{APPT_KIND_LABEL[a.kind]}{a.location ? ` · ${a.location}` : ''}</div></div>
          {a.status === 'rescheduled' && <Badge tone="amber">Presunutý</Badge>}</div>)}</div> : <Empty>Žiadne naplánované termíny.</Empty>}
      </Card>
      <Card title="História">
        {past.length ? <div className="list">{past.map((a) => <div key={a.id} className="list-item"><div className="grow">{fmtDateTime(a.starts_at)}<div className="meta">{APPT_KIND_LABEL[a.kind]}</div></div><Badge>{APPT_STATUS_LABEL[a.status]}</Badge></div>)}</div> : <Empty>Zatiaľ nič.</Empty>}
      </Card>
    </div>
  );
}
