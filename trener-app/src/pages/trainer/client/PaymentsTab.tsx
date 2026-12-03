import { useState } from 'react';
import { supabase, must } from '../../../lib/supabase';
import { useLoad } from '../../../lib/hooks';
import { fmtDate, monthLabel } from '../../../lib/dates';
import { eur } from '../../../lib/format';
import type { Client, PackageUsage, Payment } from '../../../lib/types';
import { Button, Card, Empty } from '../../../components/ui';
import { PackageModal, PackageSummary, PaymentModal, PaymentStatusBadge } from '../../../components/forms';

export default function PaymentsTab({ client }: { client: Client }) {
  const { data, reload } = useLoad(async () => {
    const [pk, pay] = await Promise.all([
      supabase.from('package_usage').select('*').eq('client_id', client.id).order('valid_from', { ascending: false }),
      supabase.from('payments').select('*').eq('client_id', client.id).order('due_date', { ascending: false }),
    ]);
    return { packages: must(pk) as PackageUsage[], payments: must(pay) as Payment[] };
  }, [client.id]);
  const [pkg, setPkg] = useState<PackageUsage | null | 'new'>(null);
  const [pay, setPay] = useState<Payment | null | 'new'>(null);
  return (
    <div className="grid-2">
      <Card title="Balíky a paušály" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setPkg('new')}>Pridať</Button>}>
        {!data?.packages.length ? <Empty>Žiadna evidovaná spolupráca.</Empty> : (
          <div className="stack">
            {data.packages.map((p) => (
              <div key={p.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
                <PackageSummary p={p} />
                <Button size="sm" variant="ghost" icon="edit" onClick={() => setPkg(p)}>Upraviť</Button>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="Platby" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setPay('new')}>Zapísať platbu</Button>}>
        {!data?.payments.length ? <Empty>Žiadne platby.</Empty> : (
          <div className="list">
            {data.payments.map((p) => (
              <div key={p.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => setPay(p)}>
                <div className="grow"><b>{eur(p.amount_eur)}</b> · {p.description ?? 'Platba'}<div className="meta">{p.period_month ? monthLabel(p.period_month) + ' · ' : ''}splatnosť {fmtDate(p.due_date)}</div></div>
                <PaymentStatusBadge p={p} />
              </div>
            ))}
          </div>
        )}
      </Card>
      <PackageModal open={pkg !== null} pkg={pkg === 'new' ? null : pkg} onClose={() => setPkg(null)} onSaved={reload} clientId={client.id} />
      <PaymentModal open={pay !== null} payment={pay === 'new' ? null : pay} onClose={() => setPay(null)} onSaved={reload} clients={[client]} defaultClientId={client.id} />
    </div>
  );
}
