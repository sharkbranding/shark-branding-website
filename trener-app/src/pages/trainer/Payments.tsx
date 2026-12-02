import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, must } from '../../lib/supabase';
import { fetchClients } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { addMonths, fmtDate, monthEnd, monthLabel, monthStart, today } from '../../lib/dates';
import { eur } from '../../lib/format';
import type { PackageUsage, Payment } from '../../lib/types';
import { Avatar, Button, Card, Empty, PageHeader, Spinner, useAction } from '../../components/ui';
import { PaymentModal, PaymentStatusBadge } from '../../components/forms';

export default function Payments() {
  const [month, setMonth] = useState(monthStart(today()));
  const { data: clients } = useLoad(fetchClients, []);
  const { data, reload } = useLoad(async () => {
    const [due, paid, overdue, pk] = await Promise.all([
      supabase.from('payments').select('*').gte('due_date', month).lte('due_date', monthEnd(month)).order('due_date'),
      supabase.from('payments').select('*').eq('status', 'paid').gte('paid_on', month).lte('paid_on', monthEnd(month)).order('paid_on'),
      supabase.from('payments').select('*').eq('status', 'unpaid').lt('due_date', month).order('due_date'),
      supabase.from('package_usage').select('*').eq('active', true).eq('kind', 'package'),
    ]);
    return { due: must(due) as Payment[], paid: must(paid) as Payment[], older: must(overdue) as Payment[], packages: must(pk) as PackageUsage[] };
  }, [month]);
  const [edit, setEdit] = useState<Payment | null | 'new'>(null);
  const { run } = useAction();
  const name = (id: string) => clients?.find((c) => c.id === id)?.full_name ?? '…';
  if (!data || !clients) return <Spinner />;
  const paidSum = data.paid.reduce((s, p) => s + Number(p.amount_eur), 0);
  const unpaid = data.due.filter((p) => p.status === 'unpaid');
  const unpaidSum = unpaid.reduce((s, p) => s + Number(p.amount_eur), 0);
  const olderSum = data.older.reduce((s, p) => s + Number(p.amount_eur), 0);

  async function markPaid(p: Payment) {
    await run(async () => { must(await supabase.from('payments').update({ status: 'paid', paid_on: today() }).eq('id', p.id).select('id')); await reload(); }, 'Označené ako uhradené');
  }
  const table = (list: Payment[]) => (
    <div className="list">
      {list.map((p) => (
        <div key={p.id} className="list-item" role="button" style={{ cursor: 'pointer' }} onClick={() => setEdit(p)}>
          <Avatar name={name(p.client_id)} size={40} />
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="title">{name(p.client_id)}</div>
            <div className="meta">{p.description ?? 'Platba'}{p.period_month ? ` · ${monthLabel(p.period_month)}` : ''} · splatné {fmtDate(p.due_date)}</div>
            <div style={{ marginTop: 4 }}><PaymentStatusBadge p={p} /></div>
          </div>
          <div className="stack-sm" style={{ alignItems: 'flex-end' }}>
            <b style={{ fontSize: '1.05rem' }}>{eur(p.amount_eur)}</b>
            {p.status === 'unpaid' && <Button size="sm" variant="primary" onClick={(e) => { e.stopPropagation(); void markPaid(p); }}>Uhradené</Button>}
          </div>
        </div>
      ))}
    </div>
  );
  return (
    <div>
      <PageHeader title="Platby" subtitle={monthLabel(month)}
        actions={<>
          <Button icon="back" onClick={() => setMonth(addMonths(month, -1))} aria-label="Predchádzajúci mesiac" />
          <Button onClick={() => setMonth(monthStart(today()))}>Tento mesiac</Button>
          <Button icon="arrow" onClick={() => setMonth(addMonths(month, 1))} aria-label="Ďalší mesiac" />
          <Button variant="primary" icon="plus" onClick={() => setEdit('new')}>Zapísať platbu</Button>
        </>} />
      <div className="kpis" style={{ marginBottom: 16 }}>
        <div className="kpi stat"><span className="stat-value" style={{ color: 'var(--green)' }}>{eur(paidSum)}</span><span className="stat-label">Zaplatené v mesiaci ({data.paid.length})</span></div>
        <div className="kpi stat"><span className="stat-value" style={{ color: 'var(--amber)' }}>{eur(unpaidSum)}</span><span className="stat-label">Neuhradené so splatnosťou v mesiaci ({unpaid.length})</span></div>
        <div className="kpi stat"><span className="stat-value" style={{ color: 'var(--red)' }}>{eur(olderSum)}</span><span className="stat-label">Staršie neuhradené ({data.older.length})</span></div>
      </div>
      <div className="stack">
        <Card title="Platby so splatnosťou v mesiaci">{data.due.length ? table(data.due) : <Empty>Žiadne platby.</Empty>}</Card>
        {data.older.length > 0 && <Card title="Staršie neuhradené platby">{table(data.older)}</Card>}
        <Card title="Uhradené v mesiaci">{data.paid.length ? table(data.paid) : <Empty>Žiadne úhrady.</Empty>}</Card>
        <Card title="Aktívne balíky tréningov">
          {data.packages.length === 0 ? <Empty>Žiadne aktívne balíky.</Empty> : (
            <div className="list">{data.packages.map((p) => (
              <Link key={p.id} to={`/t/klienti/${p.client_id}/platby`} className="list-item">
                <Avatar name={name(p.client_id)} size={40} />
                <div className="grow"><div className="title">{name(p.client_id)}</div><div className="meta">{p.name}{p.valid_until ? ` · do ${fmtDate(p.valid_until)}` : ''}</div>
                  <div className="progress"><span style={{ width: `${(p.sessions_used / (p.sessions_total || 1)) * 100}%` }} /></div></div>
                <div className="right"><b style={{ fontSize: '1.2rem', color: (p.sessions_left ?? 0) <= 2 ? 'var(--red)' : undefined }}>{p.sessions_left}</b><div className="meta">zostáva</div></div>
              </Link>
            ))}</div>
          )}
        </Card>
      </div>
      <PaymentModal open={edit !== null} payment={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={reload} clients={clients} />
    </div>
  );
}
