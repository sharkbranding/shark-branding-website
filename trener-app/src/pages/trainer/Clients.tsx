import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { useLoad } from '../../lib/hooks';
import { ATTENTION_LABEL, loadOverview, type AttentionKind } from '../../lib/overview';
import { COOP_LABEL, STATUS_LABEL } from '../../lib/labels';
import { Avatar, Badge, Card, Empty, ErrorBox, Input, LinkButton, PageHeader, Select, Spinner } from '../../components/ui';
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
      <Card>
        <div className="form-grid" style={{ marginBottom: 12 }}>
          <Input placeholder="Hľadať meno, e-mail, cieľ…" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={status} onChange={(e) => setStatus(e.target.value as ClientStatus | 'all')}>
            <option value="all">Všetky stavy</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={coop} onChange={(e) => setCoop(e.target.value as Cooperation | 'all')}>
            <option value="all">Všetky typy spolupráce</option>
            {Object.entries(COOP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          <Select value={att} onChange={(e) => setAtt(e.target.value as AttentionKind | 'any' | 'all')}>
            <option value="all">Pozornosť: všetci</option>
            <option value="any">Vyžaduje pozornosť</option>
            {Object.entries(ATTENTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </div>
        {list.length === 0 ? <Empty>Žiadny klient nezodpovedá filtru.</Empty> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Klient</th><th className="hide-mobile">Spolupráca</th><th>Stav</th><th>Pozornosť</th></tr></thead>
              <tbody>
                {list.map((c) => {
                  const a = data.byClient.get(c.id) ?? [];
                  return (
                    <tr key={c.id} className="clickable" onClick={() => nav(`/t/klienti/${c.id}`)}>
                      <td>
                        <div className="row" style={{ flexWrap: 'nowrap' }}>
                          <Avatar name={c.full_name} size={32} />
                          <div><Link to={`/t/klienti/${c.id}`} onClick={(e) => e.stopPropagation()}><b>{c.full_name}</b></Link>
                            <div className="small muted">{c.goal ?? c.email ?? ''}</div></div>
                        </div>
                      </td>
                      <td className="hide-mobile">{COOP_LABEL[c.cooperation]}{!c.user_id && <div className="small muted">bez účtu</div>}</td>
                      <td><Badge tone={c.status === 'active' ? 'green' : c.status === 'paused' ? 'amber' : 'gray'}>{STATUS_LABEL[c.status]}</Badge></td>
                      <td><div className="row">{[...new Set(a.map((x) => x.kind))].map((k) => <Badge key={k} tone={k === 'payment_overdue' || k === 'missed_workouts' ? 'red' : k === 'message' || k === 'checkin_new' ? 'blue' : 'amber'}>{ATTENTION_LABEL[k]}</Badge>)}</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
