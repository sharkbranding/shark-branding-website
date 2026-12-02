import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, must } from '../../lib/supabase';
import { fetchClients } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { addMonths, fmtDate, monthEnd, monthLabel, monthStart, today } from '../../lib/dates';
import { eur } from '../../lib/format';
import type { PackageUsage, Payment } from '../../lib/types';
import { Button, Card, Empty, PageHeader, Spinner, useAction } from '../../components/ui';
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
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Klient</th><th>Popis</th><th className="right">Suma</th><th className="hide-mobile">Splatnosť</th><th>Stav</th><th></th></tr></thead>
        <tbody>
          {list.map((p) => (
            <tr key={p.id} className="clickable" onClick={() => setEdit(p)}>
              <td><Link to={`/t/klienti/${p.client_id}/platby`} onClick={(e) => e.stopPropagation()}>{name(p.client_id)}</Link></td>
              <td>{p.description ?? '–'}{p.period_month && <div className="small muted">{monthLabel(p.period_month)}</div>}</td>
              <td className="right nowrap"><b>{eur(p.amount_eur)}</b></td>
              <td className="hide-mobile">{fmtDate(p.due_date)}</td>
              <td><PaymentStatusBadge p={p} /></td>
              <td>{p.status === 'unpaid' && <Button size="sm" onClick={(e) => { e.stopPropagation(); void markPaid(p); }}>Uhradené</Button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
            <table className="table"><thead><tr><th>Klient</th><th>Balík</th><th className="right">Využité</th><th className="right">Zostáva</th><th className="hide-mobile">Platnosť</th></tr></thead>
              <tbody>{data.packages.map((p) => (
                <tr key={p.id}><td><Link to={`/t/klienti/${p.client_id}/platby`}>{name(p.client_id)}</Link></td><td>{p.name}</td>
                  <td className="right">{p.sessions_used}/{p.sessions_total}</td><td className="right"><b style={{ color: (p.sessions_left ?? 0) <= 2 ? 'var(--red)' : undefined }}>{p.sessions_left}</b></td>
                  <td className="hide-mobile">{p.valid_until ? `do ${fmtDate(p.valid_until)}` : '–'}</td></tr>
              ))}</tbody></table>
          )}
        </Card>
      </div>
      <PaymentModal open={edit !== null} payment={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={reload} clients={clients} />
    </div>
  );
}
