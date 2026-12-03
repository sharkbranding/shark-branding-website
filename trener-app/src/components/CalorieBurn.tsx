/** Spálené kalórie: klient zapisuje po tréningu, súčet za mesiac vidí klient aj tréner. */
import { useState } from 'react';
import { supabase, must } from '../lib/supabase';
import { useLoad } from '../lib/hooks';
import { addDays, addMonths, fmtDate, monthEnd, monthLabel, monthStart, parseISO, today } from '../lib/dates';
import { num, parseNum, plural } from '../lib/format';
import type { CalorieBurn, Client } from '../lib/types';
import { Button, Card, Empty, Field, Icon, Input, Modal, Select, useAction } from './ui';

export const ACTIVITIES = ['Tréning s trénerom', 'Silový tréning', 'Kardio', 'Beh', 'Bicykel', 'Plávanie', 'Chôdza', 'Skupinová lekcia', 'Iné'];

export function CalorieBurnCard({ client, compact }: { client: Client; compact?: boolean }) {
  const [month, setMonth] = useState(monthStart(today()));
  const { data, reload } = useLoad(async () => must(await supabase.from('calorie_burns').select('*').eq('client_id', client.id)
    .gte('performed_on', month).lte('performed_on', monthEnd(month)).order('performed_on', { ascending: false })) as CalorieBurn[], [client.id, month]);
  const [add, setAdd] = useState(false);
  const { run } = useAction();
  const list = data ?? [];
  const total = list.reduce((s, x) => s + x.kcal, 0);
  const minutes = list.reduce((s, x) => s + (x.minutes ?? 0), 0);
  const byDay = new Map<string, number>();
  for (const x of list) byDay.set(x.performed_on, (byDay.get(x.performed_on) ?? 0) + x.kcal);
  const dayCount = parseISO(monthEnd(month)).getDate();
  const max = Math.max(1, ...byDay.values());

  async function remove(x: CalorieBurn) {
    if (!confirm('Vymazať záznam?')) return;
    await run(async () => { must(await supabase.from('calorie_burns').delete().eq('id', x.id).select('id')); await reload(); });
  }

  return (
    <Card title="Spálené kalórie" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setAdd(true)}>Zapísať</Button>}>
      <div className="stack">
        <div className="row-between">
          <div className="row" style={{ gap: 4 }}>
            <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Predchádzajúci mesiac"><Icon name="back" size={16} /></button>
            <b style={{ textTransform: 'capitalize', minWidth: 110, textAlign: 'center' }}>{monthLabel(month)}</b>
            <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Ďalší mesiac"><Icon name="arrow" size={16} /></button>
          </div>
        </div>
        <div className="kpis kpis-3">
          <div className="kpi stat"><span className="stat-value" style={{ color: 'var(--amber)' }}>{num(total)}</span><span className="stat-label">kcal za mesiac</span></div>
          <div className="kpi stat"><span className="stat-value">{list.length}</span><span className="stat-label">{plural(list.length, 'tréning', 'tréningy', 'tréningov').replace(/^\d+ /, '')}{minutes ? ` · ${num(minutes / 60, 1)} h` : ''}</span></div>
          <div className="kpi stat"><span className="stat-value">{list.length ? num(total / list.length) : '–'}</span><span className="stat-label">kcal priemerne na tréning</span></div>
        </div>
        {list.length > 0 && (
          <svg viewBox={`0 0 ${dayCount * 10} 60`} className="chart" role="img" aria-label="Spálené kalórie po dňoch">
            {Array.from({ length: dayCount }, (_, i) => {
              const d = addDays(month, i);
              const v = byDay.get(d) ?? 0;
              const h = v ? Math.max(3, (v / max) * 50) : 1.5;
              return <rect key={d} x={i * 10 + 2} y={55 - h} width={6} height={h} rx={2} fill={v ? 'var(--amber)' : 'var(--surface-3)'}><title>{`${fmtDate(d)}: ${v} kcal`}</title></rect>;
            })}
          </svg>
        )}
        {list.length === 0 ? <Empty>V tomto mesiaci zatiaľ nič zapísané.</Empty> : (
          <div className="list">
            {list.slice(0, compact ? 3 : 50).map((x) => (
              <div key={x.id} className="list-item">
                <span className="grow"><span className="title">{num(x.kcal)} kcal</span>
                  <span className="meta" style={{ display: 'block' }}>{fmtDate(x.performed_on)} · {x.activity ?? 'Tréning'}{x.minutes ? ` · ${x.minutes} min` : ''}</span></span>
                <button className="icon-btn danger" onClick={() => remove(x)} aria-label="Vymazať"><Icon name="trash" size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
      <AddBurnModal open={add} client={client} onClose={() => setAdd(false)} onSaved={reload} />
    </Card>
  );
}

function AddBurnModal({ open, client, onClose, onSaved }: { open: boolean; client: Client; onClose: () => void; onSaved: () => void }) {
  const [kcal, setKcal] = useState('');
  const [minutes, setMinutes] = useState('');
  const [activity, setActivity] = useState(ACTIVITIES[0]);
  const [date, setDate] = useState(today());
  const { busy, run } = useAction();
  async function save() {
    const k = parseNum(kcal);
    if (!k || k < 1) { alert('Zadaj počet kalórií.'); return; }
    const ok = await run(async () => {
      must(await supabase.from('calorie_burns').insert({ trainer_id: client.trainer_id, client_id: client.id, performed_on: date, kcal: Math.round(k), minutes: parseNum(minutes) ? Math.round(parseNum(minutes)!) : null, activity }).select('id'));
      return true;
    }, 'Zapísané');
    if (ok) { setKcal(''); setMinutes(''); onSaved(); onClose(); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Spálené kalórie"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Uložiť</Button></>}>
      <div className="form-grid">
        <Field label="Spálené kalórie (kcal)" hint="napr. z hodiniek alebo trenažéra"><Input inputMode="numeric" aria-label="Spálené kalórie" autoFocus value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="napr. 450" /></Field>
        <Field label="Trvanie (min)"><Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="napr. 60" /></Field>
        <Field label="Aktivita"><Select value={activity} onChange={(e) => setActivity(e.target.value)}>{ACTIVITIES.map((a) => <option key={a}>{a}</option>)}</Select></Field>
        <Field label="Dátum"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
