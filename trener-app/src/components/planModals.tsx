import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, must } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { addDays, DAY_SHORT, mondayOf, today, weekdayOf } from '../lib/dates';
import type { Client, MealPlan, TrainingPlan } from '../lib/types';
import { Button, ErrorBox, Field, Input, Modal, Select, useAction } from './ui';

function nextMonday(): string { return addDays(mondayOf(today()), 7); }

/** Nový tréningový plán: od začiatku alebo zo šablóny, pre klienta alebo ako šablóna. */
export function NewPlanModal({ open, onClose, clients, defaultClientId }: { open: boolean; onClose: () => void; clients: Client[]; defaultClientId?: string }) {
  const { session } = useAuth();
  const nav = useNavigate();
  const [clientId, setClientId] = useState('');
  const [templates, setTemplates] = useState<TrainingPlan[]>([]);
  const [source, setSource] = useState('');
  const [name, setName] = useState('');
  const [start, setStart] = useState(nextMonday());
  const [weeks, setWeeks] = useState('4');
  const [days, setDays] = useState<number[]>([0, 2, 4]);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();

  useEffect(() => {
    if (!open) return;
    setClientId(defaultClientId ?? ''); setSource(''); setName(''); setStart(nextMonday()); setWeeks('4'); setDays([0, 2, 4]); setError(null);
    supabase.from('training_plans').select('*').eq('is_template', true).order('name').then(({ data }) => setTemplates((data ?? []) as TrainingPlan[]));
  }, [open, defaultClientId]);

  async function create() {
    const isTemplate = clientId === '__template';
    if (!clientId) { setError('Vyberte klienta alebo „Šablóna“.'); return; }
    const id = await run(async () => {
      if (source) {
        const r = must(await supabase.rpc('copy_training_plan', {
          p_src: source, p_client: isTemplate ? null : clientId, p_start: isTemplate ? null : start, p_name: name || null,
        })) as string;
        return r;
      }
      const plan = must(await supabase.from('training_plans').insert({
        trainer_id: session!.user.id, client_id: isTemplate ? null : clientId, is_template: isTemplate,
        name: name || 'Nový tréningový plán', start_date: isTemplate ? null : start, weeks: Number(weeks) || 4,
        training_days: [...days].sort(),
      }).select('id').single()) as { id: string };
      const sorted = [...days].sort();
      if (sorted.length) {
        must(await supabase.from('plan_workouts').insert(sorted.map((wd, i) => ({
          trainer_id: session!.user.id, plan_id: plan.id, week: 1, weekday: wd, position: 0,
          name: `Tréning ${String.fromCharCode(65 + i)}`,
          scheduled_date: isTemplate ? null : addDays(start, (wd - weekdayOf(start) + 7) % 7),
        }))).select('id'));
      }
      return plan.id;
    });
    if (id) { onClose(); nav(`/t/plan/${id}`); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Vytvoriť tréningový plán"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={create} busy={busy}>Vytvoriť a upraviť</Button></>}>
      <div className="form-grid">
        <ErrorBox error={error} />
        <Field label="Pre koho" className="span-all">
          <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">— vyberte klienta —</option>
            <option value="__template">Šablóna (bez klienta)</option>
            {clients.filter((c) => c.status !== 'archived').map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </Select>
        </Field>
        <Field label="Začať" className="span-all">
          <Select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Od začiatku</option>
            {templates.map((t) => <option key={t.id} value={t.id}>Zo šablóny: {t.name}</option>)}
          </Select>
        </Field>
        <Field label="Názov plánu" className="span-all"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={source ? 'podľa šablóny' : 'Napr. Sila 3× týždenne'} /></Field>
        {clientId !== '__template' && <Field label="Začiatok plánu"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>}
        {!source && <Field label="Trvanie (týždne)"><Input type="number" min={1} max={52} value={weeks} onChange={(e) => setWeeks(e.target.value)} /></Field>}
        {!source && (
          <Field label="Tréningové dni" className="span-all">
            <div className="row">
              {DAY_SHORT.map((d, i) => (
                <button type="button" key={d} className={`btn btn-sm ${days.includes(i) ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setDays((s) => s.includes(i) ? s.filter((x) => x !== i) : [...s, i])}>{d}</button>
              ))}
            </div>
          </Field>
        )}
        {source && <p className="small muted span-all">Priradením šablóny vznikne samostatná kópia, ktorú môžete klientovi ľubovoľne upraviť.</p>}
      </div>
    </Modal>
  );
}

/** Nový jedálniček: od začiatku alebo zo šablóny. */
export function NewMealPlanModal({ open, onClose, clients, defaultClientId }: { open: boolean; onClose: () => void; clients: Client[]; defaultClientId?: string }) {
  const { session } = useAuth();
  const nav = useNavigate();
  const [clientId, setClientId] = useState('');
  const [templates, setTemplates] = useState<MealPlan[]>([]);
  const [source, setSource] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<MealPlan['mode']>('both');
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useAction();

  useEffect(() => {
    if (!open) return;
    setClientId(defaultClientId ?? ''); setSource(''); setName(''); setMode('both'); setError(null);
    supabase.from('meal_plans').select('*').eq('is_template', true).order('name').then(({ data }) => setTemplates((data ?? []) as MealPlan[]));
  }, [open, defaultClientId]);

  async function create() {
    const isTemplate = clientId === '__template';
    if (!clientId) { setError('Vyberte klienta alebo „Šablóna“.'); return; }
    const id = await run(async () => {
      if (source) {
        return must(await supabase.rpc('copy_meal_plan', { p_src: source, p_client: isTemplate ? null : clientId, p_start: isTemplate ? null : today(), p_name: name || null })) as string;
      }
      const plan = must(await supabase.from('meal_plans').insert({
        trainer_id: session!.user.id, client_id: isTemplate ? null : clientId, is_template: isTemplate,
        name: name || 'Nový jedálniček', mode, start_date: isTemplate ? null : today(),
      }).select('id').single()) as { id: string };
      if (mode !== 'targets') {
        must(await supabase.from('meal_days').insert([
          { trainer_id: session!.user.id, plan_id: plan.id, position: 0, name: 'Tréningový deň', day_type: 'training' },
          { trainer_id: session!.user.id, plan_id: plan.id, position: 1, name: 'Voľný deň', day_type: 'rest' },
        ]).select('id'));
      }
      return plan.id;
    });
    if (id) { onClose(); nav(`/t/jedalnicek/${id}`); }
  }

  return (
    <Modal open={open} onClose={onClose} title="Vytvoriť jedálniček"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={create} busy={busy}>Vytvoriť a upraviť</Button></>}>
      <div className="form-grid">
        <ErrorBox error={error} />
        <Field label="Pre koho" className="span-all">
          <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">— vyberte klienta —</option>
            <option value="__template">Šablóna (bez klienta)</option>
            {clients.filter((c) => c.status !== 'archived').map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
          </Select>
        </Field>
        <Field label="Začať" className="span-all">
          <Select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Od začiatku</option>
            {templates.map((t) => <option key={t.id} value={t.id}>Zo šablóny: {t.name}</option>)}
          </Select>
        </Field>
        <Field label="Názov" className="span-all"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Napr. Redukcia 1 800 kcal" /></Field>
        {!source && (
          <Field label="Typ jedálnička" className="span-all">
            <Select value={mode} onChange={(e) => setMode(e.target.value as MealPlan['mode'])}>
              <option value="both">Konkrétne jedlá po dňoch + denné ciele</option>
              <option value="days">Iba konkrétne jedlá po dňoch</option>
              <option value="targets">Iba denné ciele (energia a makrá)</option>
            </Select>
          </Field>
        )}
      </div>
    </Modal>
  );
}
