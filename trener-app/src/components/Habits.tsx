/** Denné návyky: klient odškrtáva, tréner nastavuje a sleduje sériu. */
import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { supabase, must } from '../lib/supabase';
import { useLoad } from '../lib/hooks';
import { addDays, fmtDate, parseISO, today } from '../lib/dates';
import { bestStreak, currentStreak, dayRatio, habitStreak, streakLabel, type Habit, type HabitLog } from '../lib/habits';
import type { Client } from '../lib/types';
import { Button, Card, Empty, Field, Icon, Input, Modal, useAction } from './ui';

const ICONS = ['💧', '👟', '😴', '🥗', '🍎', '🧘', '🚫🍬', '💊', '🏃', '📵', '☀️', '✅'];
const WD = ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

async function loadHabits(clientId: string, days: number) {
  const from = addDays(today(), -days);
  const [habits, logs] = await Promise.all([
    supabase.from('habits').select('*').eq('client_id', clientId).eq('active', true).order('position').then(must),
    supabase.from('habit_logs').select('id, habit_id, client_id, day').eq('client_id', clientId).gte('day', from).then(must),
  ]);
  return { habits: habits as Habit[], logs: logs as HabitLog[] };
}

function Flame({ n }: { n: number }) {
  return <span className={`streak ${n > 0 ? 'on' : ''}`}><span aria-hidden>🔥</span> {n > 0 ? streakLabel(n) : 'Začni sériu dnes'}</span>;
}

/** Klient: dnešné návyky na hlavnej obrazovke */
export function HabitsToday() {
  const { client } = useAuth();
  const c = client!;
  const t = today();
  const { data, setData } = useLoad(() => loadHabits(c.id, 120), [c.id]);
  const [busy, setBusy] = useState<string | null>(null);
  if (!data || !data.habits.length) return null;
  const { habits, logs } = data;
  const done = new Set(logs.filter((l) => l.day === t).map((l) => l.habit_id));
  const streak = currentStreak(habits, logs, t);
  const allDone = habits.every((h) => done.has(h.id));

  async function toggle(h: Habit) {
    if (busy) return;
    setBusy(h.id);
    const prev = data!;
    try {
      if (done.has(h.id)) {
        setData({ ...prev, logs: prev.logs.filter((l) => !(l.habit_id === h.id && l.day === t)) });
        must(await supabase.from('habit_logs').delete().eq('habit_id', h.id).eq('day', t).select('id'));
      } else {
        const tmp: HabitLog = { id: 'tmp-' + h.id, habit_id: h.id, client_id: c.id, day: t };
        setData({ ...prev, logs: [...prev.logs, tmp] });
        if (navigator.vibrate) navigator.vibrate(15);
        must(await supabase.from('habit_logs').insert({ habit_id: h.id, trainer_id: c.trainer_id, client_id: c.id, day: t }).select('id'));
      }
    } catch {
      setData(prev);
    } finally { setBusy(null); }
  }

  return (
    <Card title={<span className="row" style={{ gap: 10 }}>Dnešné návyky <Flame n={streak} /></span>}>
      <div className="habit-grid">
        {habits.map((h) => {
          const on = done.has(h.id);
          const hs = habitStreak(h.id, logs, t);
          return (
            <button key={h.id} type="button" className={`habit-tile ${on ? 'done' : ''}`} aria-pressed={on} onClick={() => toggle(h)}>
              <span className="habit-icon" aria-hidden>{h.icon}</span>
              <span className="habit-name">{h.name}</span>
              {h.target && <span className="habit-target">{h.target}</span>}
              <span className="habit-check">{on ? <Icon name="check" size={16} /> : null}</span>
              {hs > 1 && <span className="habit-mini">🔥{hs}</span>}
            </button>
          );
        })}
      </div>
      {allDone && <div className="habit-done-msg">Všetko splnené! 💪 Séria pokračuje.</div>}
      <WeekDots habits={habits} logs={logs} />
    </Card>
  );
}

function WeekDots({ habits, logs }: { habits: Habit[]; logs: HabitLog[] }) {
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  return (
    <div className="week-dots">
      {days.map((d) => {
        const r = dayRatio(habits, logs, d);
        const wd = (parseISO(d).getDay() + 6) % 7;
        return (
          <div key={d} className="wd">
            <span className={`dot ${r >= 1 ? 'full' : r > 0 ? 'part' : ''} ${d === t ? 'today' : ''}`} title={`${fmtDate(d)}: ${Math.round(r * 100)} %`}>{r >= 1 ? '✓' : ''}</span>
            <span className="wd-l">{WD[wd]}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Tréner: nastavenie návykov klienta a prehľad za 4 týždne */
export function HabitsTrainer({ client }: { client: Client }) {
  const { session } = useAuth();
  const t = today();
  const { data, reload } = useLoad(() => loadHabits(client.id, 120), [client.id]);
  const [add, setAdd] = useState(false);
  const { busy, run } = useAction();
  if (!data) return null;
  const { habits, logs } = data;
  const days = Array.from({ length: 28 }, (_, i) => addDays(t, i - 27));
  const pct = habits.length ? Math.round((days.reduce((s, d) => s + dayRatio(habits, logs, d), 0) / days.length) * 100) : 0;

  async function defaults() {
    await run(async () => { must(await supabase.rpc('add_default_habits', { p_client: client.id })); await reload(); }, 'Návyky pridané');
  }
  async function remove(h: Habit) {
    if (!confirm(`Odstrániť návyk „${h.name}“?`)) return;
    await run(async () => { must(await supabase.from('habits').update({ active: false }).eq('id', h.id).select('id')); await reload(); });
  }

  return (
    <Card title="Denné návyky" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setAdd(true)}>Pridať</Button>}>
      {!habits.length ? (
        <Empty action={<Button variant="primary" onClick={defaults} busy={busy}>Pridať základné: 💧 voda, 👟 kroky, 😴 spánok</Button>}>
          Klient si každý deň odškrtne návyky a vidí svoju sériu dní 🔥.
        </Empty>
      ) : (
        <div className="stack">
          <div className="kpis">
            <div className="stat"><span className="stat-value">🔥 {currentStreak(habits, logs, t)}</span><span className="stat-label">aktuálna séria</span></div>
            <div className="stat"><span className="stat-value">{bestStreak(habits, logs, t)}</span><span className="stat-label">najdlhšia séria</span></div>
            <div className="stat"><span className="stat-value">{pct} %</span><span className="stat-label">splnené za 4 týždne</span></div>
          </div>
          <div className="habit-heat" aria-label="Posledné 4 týždne">
            {days.map((d) => {
              const r = dayRatio(habits, logs, d);
              return <span key={d} className="cell" title={`${fmtDate(d)}: ${Math.round(r * 100)} %`} style={{ opacity: r ? 0.25 + r * 0.75 : 1 }} data-on={r > 0 ? '1' : '0'} />;
            })}
          </div>
          <div className="list">
            {habits.map((h) => (
              <div key={h.id} className="list-item">
                <span style={{ fontSize: '1.4rem' }} aria-hidden>{h.icon}</span>
                <div className="grow"><div className="title">{h.name}</div><div className="meta">{h.target ? `cieľ ${h.target} · ` : ''}🔥 {habitStreak(h.id, logs, t)}</div></div>
                <button className="icon-btn" aria-label={`Odstrániť ${h.name}`} onClick={() => remove(h)}><Icon name="trash" size={16} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
      <AddHabitModal open={add} onClose={() => setAdd(false)} onSaved={reload} client={client} trainerId={session!.user.id} position={habits.length} />
    </Card>
  );
}

function AddHabitModal({ open, onClose, onSaved, client, trainerId, position }: { open: boolean; onClose: () => void; onSaved: () => void; client: Client; trainerId: string; position: number }) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('✅');
  const [target, setTarget] = useState('');
  const { busy, run } = useAction();
  const QUICK: [string, string, string][] = [['Voda', '💧', '2,5 l'], ['Kroky', '👟', '8 000'], ['Spánok', '😴', '7+ hodín'], ['Zelenina', '🥗', 'ku každému jedlu'], ['Bez sladkostí', '🚫🍬', ''], ['Strečing', '🧘', '10 min'], ['Vitamíny', '💊', ''], ['Bez mobilu pred spaním', '📵', '30 min']];
  async function save() {
    if (!name.trim()) { alert('Napíš názov návyku.'); return; }
    const ok = await run(async () => {
      must(await supabase.from('habits').insert({ trainer_id: trainerId, client_id: client.id, name: name.trim(), icon, target: target.trim() || null, position }).select('id'));
      return true;
    }, 'Návyk pridaný');
    if (ok) { setName(''); setTarget(''); setIcon('✅'); onSaved(); onClose(); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Nový návyk"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Pridať</Button></>}>
      <div className="stack">
        <div className="chips">
          {QUICK.map(([n, i, tg]) => <button key={n} type="button" className={`chip ${name === n ? 'active' : ''}`} onClick={() => { setName(n); setIcon(i); setTarget(tg); }}>{i} {n}</button>)}
        </div>
        <Field label="Názov"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="napr. Voda" /></Field>
        <Field label="Cieľ (nepovinné)"><Input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="napr. 2,5 l" /></Field>
        <Field label="Ikona">
          <div className="chips">{ICONS.map((i) => <button key={i} type="button" className={`chip ${icon === i ? 'active' : ''}`} onClick={() => setIcon(i)}>{i}</button>)}</div>
        </Field>
      </div>
    </Modal>
  );
}
