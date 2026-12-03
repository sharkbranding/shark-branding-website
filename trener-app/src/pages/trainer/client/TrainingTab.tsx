import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, must } from '../../../lib/supabase';
import { fetchLogs, setPlanStatus } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';
import { fmtDate, today } from '../../../lib/dates';
import { PLAN_STATUS_LABEL } from '../../../lib/labels';
import { currentPlanWeek, planEndDate } from '../../../lib/training';
import type { Client, TrainingPlan } from '../../../lib/types';
import { Badge, Button, Card, Empty, Icon, useAction } from '../../../components/ui';
import { NewPlanModal } from '../../../components/planModals';

export default function TrainingTab({ client }: { client: Client }) {
  const nav = useNavigate();
  const { data, reload } = useLoad(async () => {
    const plans = must(await supabase.from('training_plans').select('*').eq('client_id', client.id).order('start_date', { ascending: false })) as TrainingPlan[];
    const logs = await fetchLogs(client.id);
    return { plans, logs: logs.slice(0, 15) };
  }, [client.id]);
  const [newOpen, setNewOpen] = useState(false);
  const { run } = useAction();

  async function toggle(p: TrainingPlan) {
    await run(async () => { await setPlanStatus('training_plans', p.id, p.status === 'published' ? 'draft' : 'published'); await reload(); },
      p.status === 'published' ? 'Plán skrytý (koncept)' : 'Plán zverejnený klientovi');
  }
  async function duplicate(p: TrainingPlan, asTemplate: boolean) {
    const id = await run(async () => must(await supabase.rpc('copy_training_plan', {
      p_src: p.id, p_client: asTemplate ? null : client.id, p_start: asTemplate ? null : today(), p_name: asTemplate ? `${p.name} (šablóna)` : `${p.name} – kópia`,
    })) as string, asTemplate ? 'Uložené ako šablóna' : 'Plán skopírovaný');
    if (id && !asTemplate) nav(`/t/plan/${id}`);
  }
  async function archive(p: TrainingPlan) {
    await run(async () => { await setPlanStatus('training_plans', p.id, 'archived'); await reload(); }, 'Plán archivovaný');
  }

  return (
    <div className="stack">
      <Card title="Tréningové plány" actions={<Button variant="primary" size="sm" icon="plus" onClick={() => setNewOpen(true)}>Nový plán</Button>}>
        {!data ? null : data.plans.length === 0 ? <Empty>Klient zatiaľ nemá tréningový plán.</Empty> : (
          <div className="list">
            {data.plans.map((p) => {
              const wk = currentPlanWeek(p, today());
              return (
                <div key={p.id} className="list-item">
                  <div className="grow">
                    <Link to={`/t/plan/${p.id}`}><b>{p.name}</b></Link>
                    <div className="meta">{fmtDate(p.start_date)} – {fmtDate(planEndDate(p))} · {p.weeks} týž.{wk ? ` · prebieha ${wk}. týždeň` : ''}</div>
                  </div>
                  <Badge tone={p.status === 'published' ? 'green' : p.status === 'draft' ? 'amber' : 'gray'}>{PLAN_STATUS_LABEL[p.status]}</Badge>
                  <div className="row hide-mobile">
                    <Button size="sm" variant="ghost" icon="eye" onClick={() => nav(`/t/plan/${p.id}/nahlad`)} title="Klientsky náhľad" />
                    <Button size="sm" variant="ghost" icon="copy" onClick={() => duplicate(p, false)} title="Kopírovať plán" />
                    <Button size="sm" variant="ghost" icon="book" onClick={() => duplicate(p, true)} title="Uložiť ako šablónu" />
                    {p.status !== 'archived' && <Button size="sm" variant="ghost" icon="trash" onClick={() => archive(p)} title="Archivovať" />}
                  </div>
                  {p.status !== 'archived' && <Button size="sm" variant={p.status === 'published' ? 'secondary' : 'primary'} onClick={() => toggle(p)}>{p.status === 'published' ? 'Skryť' : 'Zverejniť'}</Button>}
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <Card title="Posledné záznamy tréningov">
        {!data?.logs.length ? <Empty>Zatiaľ žiadne odcvičené tréningy.</Empty> : (
          <div className="list">
            {data.logs.map((l) => (
              <Link key={l.id} to={`/t/zaznam/${l.id}`} className="list-item">
                <Icon name={l.completed ? 'check' : 'clipboard'} />
                <div className="grow"><div>{l.workout_name ?? 'Tréning'}</div><div className="meta">{fmtDate(l.performed_on)} · {l.sets.length} sérií{l.comment ? ` · „${l.comment}"` : ''}</div></div>
                {l.video_path && <Badge tone="blue">Video</Badge>}
                {l.completed ? <Badge tone="green">Splnený</Badge> : <Badge>Rozpracovaný</Badge>}
              </Link>
            ))}
          </div>
        )}
      </Card>
      <NewPlanModal open={newOpen} onClose={() => setNewOpen(false)} clients={[client]} defaultClientId={client.id} />
    </div>
  );
}
