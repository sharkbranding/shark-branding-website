import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { useLoad } from '../../lib/hooks';
import { ATTENTION_LABEL, loadOverview, type AttentionKind } from '../../lib/overview';
import { COOP_LABEL, STATUS_LABEL } from '../../lib/labels';
import { Avatar, Badge, Empty, ErrorBox, Icon, Input, LinkButton, PageHeader, Select, Spinner } from '../../components/ui';
import type { ClientStatus, Cooperation } from '../../lib/types';

export default function Clients() {
  const { session } = useAuth();
  const nav = useNavigate();
  const { data, loading, error } = useLoad(() => loadOverview(session!.user.id), []);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<ClientStatus | 'all'>('active');
  const [coop, setCoop] = useState<Cooperation | 'all'>('all');
  const [att, setAtt] = useState<AttentionKind | 'any' | 'all'>('all');

  const list = useMemo(() => {
    if (!data) return [];
    const needle = q.trim().toLowerCase();
    return data.clients.filter((c) => {
      if (status !== 'all' && c.status !== status) return false;
      if (coop !== 'all' && c.cooperation !== coop) return false;
      const a = data.byClient.get(c.id) ?? [];
      if (att === 'any' && a.length === 0) return false;
      if (att !== 'any' && att !== 'all' && !a.some((x) => x.kind === att)) return false;
      if (needle && !`${c.full_name} ${c.email ?? ''} ${c.phone ?? ''} ${c.goal ?? ''}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [data, q, status, coop, att]);

  if (loading && !data) return <Spinner />;
  if (!data) return <ErrorBox error={error} />;
  return (
    <div>
      <PageHeader title="Klienti" subtitle={`${data.clients.filter((c) => c.status === 'active').length} aktívnych`} actions={<LinkButton to="/t/klienti/novy" variant="primary" icon="plus">Pridať klienta</LinkButton>} />
      <div className="stack" style={{ marginBottom: 16 }}>
        <div className="search"><Icon name="search" /><Input placeholder="Hľadať meno, e-mail, cieľ…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="chips">
          <button className={`chip ${att === 'all' && coop === 'all' ? 'active' : ''}`} onClick={() => { setAtt('all'); setCoop('all'); }}>Všetci</button>
          <button className={`chip ${att === 'any' ? 'active' : ''}`} onClick={() => { setAtt(att === 'any' ? 'all' : 'any'); }}>⚡ Vyžaduje pozornosť</button>
          {(Object.keys(COOP_LABEL) as Cooperation[]).map((k) => (
            <button key={k} className={`chip ${coop === k ? 'active' : ''}`} onClick={() => setCoop(coop === k ? 'all' : k)}>{COOP_LABEL[k]}</button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, maxWidth: 520 }}>
          <Select value={status} onChange={(e) => setStatus(e.target.value as ClientStatus | 'all')}>
            <option value="all">Všetky stavy</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={att} onChange={(e) => setAtt(e.target.value as AttentionKind | 'any' | 'all')}>
            <option value="all">Pozornosť: všetci</option>
            <option value="any">Vyžaduje pozornosť</option>
            {Object.entries(ATTENTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
      </div>
      {list.length === 0 ? <Empty>Žiadny klient nezodpovedá filtru.</Empty> : (
        <div className="tile-list">
          {list.map((c) => {
            const a = data.byClient.get(c.id) ?? [];
            const kinds = [...new Set(a.map((x) => x.kind))];
            return (
              <div key={c.id} className="tile" role="button" onClick={() => nav(`/t/klienti/${c.id}`)}>
                <Avatar name={c.full_name} size={48} />
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row-between" style={{ flexWrap: 'nowrap' }}>
                    <span className="title">{c.full_name}</span>
                    {c.status !== 'active' && <Badge tone={c.status === 'paused' ? 'amber' : 'gray'}>{STATUS_LABEL[c.status]}</Badge>}
                  </div>
                  <div className="meta">{COOP_LABEL[c.cooperation]}{c.goal ? ` · ${c.goal}` : ''}</div>
                  {kinds.length > 0 && (
                    <div className="row" style={{ marginTop: 6, gap: 4 }}>
                      {kinds.slice(0, 3).map((k) => <Badge key={k} tone={k === 'payment_overdue' || k === 'missed_workouts' ? 'red' : k === 'message' || k === 'checkin_new' ? 'blue' : 'amber'}>{ATTENTION_LABEL[k]}</Badge>)}
                      {kinds.length > 3 && <Badge>+{kinds.length - 3}</Badge>}
                    </div>
                  )}
                </div>
                <Icon name="arrow" size={16} className="muted" />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
