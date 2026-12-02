/** Kalkulačka kalórií pre klienta. Tréner upravuje údaje a môže nastaviť vlastné kalórie; klient vidí výsledok. */
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { supabase, must } from '../lib/supabase';
import { useLoad } from '../lib/hooks';
import { today } from '../lib/dates';
import { num, parseNum } from '../lib/format';
import { ACTIVITY, ageFrom, bmiCategory, calculate, GOAL_LABEL, type Goal, type Sex } from '../lib/calories';
import type { Client, MealPlan } from '../lib/types';
import { Badge, Button, Card, Field, Input, Select, useAction } from './ui';

async function latestWeight(clientId: string): Promise<number | null> {
  const [m, c] = await Promise.all([
    supabase.from('body_measurements').select('measured_on, weight_kg').eq('client_id', clientId).not('weight_kg', 'is', null).order('measured_on', { ascending: false }).limit(1),
    supabase.from('checkins').select('period_date, weight_kg').eq('client_id', clientId).not('weight_kg', 'is', null).order('period_date', { ascending: false }).limit(1),
  ]);
  const a = (m.data ?? [])[0] as { measured_on: string; weight_kg: number } | undefined;
  const b = (c.data ?? [])[0] as { period_date: string; weight_kg: number } | undefined;
  if (a && b) return Number(a.measured_on >= b.period_date ? a.weight_kg : b.weight_kg);
  return a ? Number(a.weight_kg) : b ? Number(b.weight_kg) : null;
}

export function CalorieCalculator({ client, editable, onSaved }: { client: Client; editable?: boolean; onSaved?: () => void }) {
  const { session } = useAuth();
  const { data: w0 } = useLoad(() => latestWeight(client.id), [client.id]);
  const [sex, setSex] = useState<Sex | ''>(client.sex ?? '');
  const [birth, setBirth] = useState(client.birth_date ?? '');
  const [height, setHeight] = useState(client.height_cm ? String(client.height_cm).replace('.', ',') : '');
  const [weight, setWeight] = useState('');
  const [activity, setActivity] = useState(String(client.activity_level ?? 1.375));
  const [goal, setGoal] = useState<Goal>(client.nutrition_goal ?? 'maintain');
  const [override, setOverride] = useState(client.kcal_override ? String(client.kcal_override) : '');
  const { busy, run } = useAction();
  useEffect(() => { if (w0 != null && !weight) setWeight(String(w0).replace('.', ',')); }, [w0]); // eslint-disable-line react-hooks/exhaustive-deps

  const age = ageFrom(birth, today());
  const kg = parseNum(weight);
  const cm = parseNum(height);
  const ov = parseNum(override);
  const ready = sex && age != null && kg && cm;
  const r = ready ? calculate({ sex: sex as Sex, weightKg: kg!, heightCm: cm!, age: age!, activity: Number(activity), goal }, ov) : null;
  const cat = r ? bmiCategory(r.bmi) : null;

  async function save() {
    await run(async () => {
      must(await supabase.from('clients').update({
        sex: sex || null, birth_date: birth || null, height_cm: cm, activity_level: Number(activity), nutrition_goal: goal, kcal_override: ov ? Math.round(ov) : null,
      }).eq('id', client.id).select('id'));
      onSaved?.();
    }, 'Údaje kalkulačky uložené');
  }
  async function applyToPlan() {
    if (!r) return;
    const rest = Math.round((r.target * 0.9) / 10) * 10;
    const restCarbs = Math.max(0, Math.round((rest - r.protein * 4 - r.fat * 9) / 4));
    const targets = {
      training_kcal: r.target, training_protein: r.protein, training_fat: r.fat, training_carbs: r.carbs,
      rest_kcal: rest, rest_protein: r.protein, rest_fat: r.fat, rest_carbs: restCarbs,
    };
    await run(async () => {
      await save();
      const plans = must(await supabase.from('meal_plans').select('*').eq('client_id', client.id).neq('status', 'archived').order('updated_at', { ascending: false })) as MealPlan[];
      const plan = plans.find((p) => p.status === 'published') ?? plans[0];
      if (plan) must(await supabase.from('meal_plans').update({ ...targets, mode: plan.mode === 'days' ? 'both' : plan.mode }).eq('id', plan.id).select('id'));
      else must(await supabase.from('meal_plans').insert({ trainer_id: session!.user.id, client_id: client.id, name: 'Denné ciele', mode: 'targets', status: 'published', published_at: new Date().toISOString(), start_date: today(), ...targets }).select('id'));
      onSaved?.();
    }, 'Kalórie a makrá nastavené v jedálničku');
  }

  return (
    <Card title="Kalkulačka kalórií" actions={r && <Badge tone="teal">{ov ? 'nastavené trénerom' : 'vypočítané'}</Badge>}>
      <div className="stack">
        {editable && (
          <div className="form-grid">
            <Field label="Pohlavie">
              <Select value={sex} onChange={(e) => setSex(e.target.value as Sex)}><option value="">—</option><option value="f">žena</option><option value="m">muž</option></Select>
            </Field>
            <Field label="Dátum narodenia" hint={age != null ? `${age} rokov` : undefined}><Input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></Field>
            <Field label="Výška (cm)"><Input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} /></Field>
            <Field label="Váha (kg)" hint={w0 != null ? 'posledné meranie' : 'zapíš v profile, alebo sem'}><Input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
            <Field label="Aktivita"><Select value={activity} onChange={(e) => setActivity(e.target.value)}>{ACTIVITY.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</Select></Field>
            <Field label="Cieľ"><Select value={goal} onChange={(e) => setGoal(e.target.value as Goal)}>{Object.entries(GOAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          </div>
        )}
        {r ? (
          <>
            <div className="inbody-grid">
              <div className="inbody-kpi"><span className="stat-label">BMI</span><span className="stat-value">{num(r.bmi, 1)}</span><span className={`small badge badge-${cat!.tone}`} style={{ alignSelf: 'flex-start' }}>{cat!.label}</span></div>
              <div className="inbody-kpi"><span className="stat-label">Bazálny metabolizmus</span><span className="stat-value">{num(r.bmr)}<small> kcal</small></span></div>
              <div className="inbody-kpi"><span className="stat-label">Denný výdaj</span><span className="stat-value">{num(r.tdee)}<small> kcal</small></span></div>
              <div className="inbody-kpi" style={{ background: 'var(--accent-soft)', borderColor: 'color-mix(in srgb, var(--accent) 60%, transparent)' }}>
                <span className="stat-label">Denný cieľ · {GOAL_LABEL[goal].toLowerCase()}</span><span className="stat-value">{num(r.target)}<small> kcal</small></span></div>
            </div>
            <div className="kpis-3 kpis">
              <div className="kpi stat"><span className="stat-value">{r.protein} g</span><span className="stat-label">bielkoviny</span></div>
              <div className="kpi stat"><span className="stat-value">{r.fat} g</span><span className="stat-label">tuky</span></div>
              <div className="kpi stat"><span className="stat-value">{r.carbs} g</span><span className="stat-label">sacharidy</span></div>
            </div>
          </>
        ) : ov ? (
          <div className="inbody-kpi"><span className="stat-label">Denný cieľ (nastavil tréner)</span><span className="stat-value">{num(ov)}<small> kcal</small></span></div>
        ) : (
          <p className="small muted">{editable ? 'Doplň pohlavie, dátum narodenia, výšku a váhu – výpočet sa zobrazí hneď.' : 'Tréner ešte nedoplnil údaje pre výpočet kalórií.'}</p>
        )}
        {editable && (
          <>
            <Field label="Vlastné kalórie (prepíše výpočet)" hint="Nechaj prázdne, ak chceš použiť výpočet.">
              <Input inputMode="numeric" placeholder={r ? `napr. ${r.target}` : 'napr. 1800'} value={override} onChange={(e) => setOverride(e.target.value)} />
            </Field>
            <div className="row">
              <Button onClick={save} busy={busy}>Uložiť</Button>
              <Button variant="primary" onClick={applyToPlan} busy={busy} disabled={!r}>Použiť v jedálničku</Button>
            </div>
            <p className="small muted">„Použiť v jedálničku“ nastaví ciele tréningového dňa na denný cieľ a voľného dňa o 10 % nižšie. Výpočet: Mifflin-St Jeor × aktivita; chudnutie −20 %, naberanie +10 %.</p>
          </>
        )}
      </div>
    </Card>
  );
}
