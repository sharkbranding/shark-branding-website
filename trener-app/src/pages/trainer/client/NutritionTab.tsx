import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, must } from '../../../lib/supabase';
import { setPlanStatus } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';
import { fmtDate, today } from '../../../lib/dates';
import { PLAN_STATUS_LABEL } from '../../../lib/labels';
import type { Client, MealPlan } from '../../../lib/types';
import { Badge, Button, Card, Empty, useAction } from '../../../components/ui';
import { NewMealPlanModal } from '../../../components/planModals';
import { CalorieCalculator } from '../../../components/CalorieCalculator';

const MODE = { days: 'Jedlá po dňoch', targets: 'Denné ciele', both: 'Jedlá + ciele' } as const;

export default function NutritionTab({ client, onChanged }: { client: Client; onChanged?: () => void }) {
  const nav = useNavigate();
  const { data, reload } = useLoad(async () => must(await supabase.from('meal_plans').select('*').eq('client_id', client.id).order('created_at', { ascending: false })) as MealPlan[], [client.id]);
  const [newOpen, setNewOpen] = useState(false);
  const { run } = useAction();
  async function toggle(p: MealPlan) {
    await run(async () => { await setPlanStatus('meal_plans', p.id, p.status === 'published' ? 'draft' : 'published'); await reload(); },
      p.status === 'published' ? 'Jedálniček skrytý' : 'Jedálniček zverejnený klientovi');
  }
  async function duplicate(p: MealPlan, asTemplate: boolean) {
    const id = await run(async () => must(await supabase.rpc('copy_meal_plan', { p_src: p.id, p_client: asTemplate ? null : client.id, p_start: asTemplate ? null : today(), p_name: asTemplate ? `${p.name} (šablóna)` : `${p.name} – kópia` })) as string,
      asTemplate ? 'Uložené ako šablóna' : 'Skopírované');
    if (id && !asTemplate) nav(`/t/jedalnicek/${id}`);
  }
  return (
    <div className="stack">
    <CalorieCalculator client={client} editable onSaved={() => { void reload(); onChanged?.(); }} />
    <Card title="Jedálničky" actions={<Button variant="primary" size="sm" icon="plus" onClick={() => setNewOpen(true)}>Nový jedálniček</Button>}>
      {!client.mod_nutrition && <div className="warn-box" style={{ marginBottom: 10 }}>Modul Jedálniček nie je klientovi sprístupnený (Nastavenia klienta).</div>}
      {!data ? null : data.length === 0 ? <Empty>Klient zatiaľ nemá jedálniček.</Empty> : (
        <div className="list">
          {data.map((p) => (
            <div key={p.id} className="list-item">
              <div className="grow"><Link to={`/t/jedalnicek/${p.id}`}><b>{p.name}</b></Link><div className="meta">{MODE[p.mode]} · od {fmtDate(p.start_date)}</div></div>
              <Badge tone={p.status === 'published' ? 'green' : 'amber'}>{PLAN_STATUS_LABEL[p.status]}</Badge>
              <div className="row hide-mobile">
                <Button size="sm" variant="ghost" icon="eye" onClick={() => nav(`/t/jedalnicek/${p.id}/nahlad`)} title="Klientsky náhľad" />
                <Button size="sm" variant="ghost" icon="copy" onClick={() => duplicate(p, false)} title="Kopírovať" />
                <Button size="sm" variant="ghost" icon="book" onClick={() => duplicate(p, true)} title="Uložiť ako šablónu" />
              </div>
              {p.status !== 'archived' && <Button size="sm" variant={p.status === 'published' ? 'secondary' : 'primary'} onClick={() => toggle(p)}>{p.status === 'published' ? 'Skryť' : 'Zverejniť'}</Button>}
            </div>
          ))}
        </div>
      )}
      <NewMealPlanModal open={newOpen} onClose={() => setNewOpen(false)} clients={[client]} defaultClientId={client.id} />
    </Card>
    </div>
  );
}
