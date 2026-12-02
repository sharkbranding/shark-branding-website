import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase, must } from '../../lib/supabase';
import { fetchClient, fetchFoods, fetchMealPlanFull, setPlanStatus, type MealPlanFull } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { DAY_SHORT } from '../../lib/dates';
import { num, parseNum } from '../../lib/format';
import { DAY_TYPE_LABEL, PLAN_STATUS_LABEL } from '../../lib/labels';
import { allergenConflicts, itemNutrition, mealNutrition, sumTotals } from '../../lib/nutrition';
import type { Food, IntakeForm, Meal, MealDay, MealItem, MealPlan, Recipe } from '../../lib/types';
import { Badge, Button, Card, Empty, ErrorBox, Field, Icon, Input, Modal, PageHeader, Select, Spinner, Textarea, useAction } from '../../components/ui';
import { MacroSummary, ShoppingModal, targetsFor, TargetsOnly } from '../../components/ClientViews';
import { IntakeAnswers } from './client/OverviewTab';

type DayFull = MealPlanFull['days'][number];
type MealFull = DayFull['meals'][number];

export default function MealPlanBuilder() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data, error, reload, setData } = useLoad(async () => {
    const full = await fetchMealPlanFull(id!);
    const client = full.plan.client_id ? await fetchClient(full.plan.client_id) : null;
    const intake = client ? ((await supabase.from('intake_forms').select('*').eq('client_id', client.id).maybeSingle()).data as IntakeForm | null) : null;
    return { full, client, intake };
  }, [id]);
  const { data: foodList, reload: reloadFoods } = useLoad(fetchFoods, []);
  const foods = useMemo(() => new Map((foodList ?? []).map((f) => [f.id, f])), [foodList]);
  const [dayId, setDayId] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ mealId?: string; item?: MealItem; substitute?: boolean } | null>(null);
  const [recipeFor, setRecipeFor] = useState<string | null>(null);
  const [copyMeal, setCopyMeal] = useState<MealFull | null>(null);
  const [settings, setSettings] = useState(false);
  const [shopping, setShopping] = useState(false);
  const { busy, run } = useAction();

  useEffect(() => { if (data && (!dayId || !data.full.days.some((d) => d.id === dayId))) setDayId(data.full.days[0]?.id ?? null); }, [data, dayId]);

  if (error) return <ErrorBox error={error} />;
  if (!data || !foodList) return <Spinner />;
  const { full, client } = data;
  const plan = full.plan;
  const day = full.days.find((d) => d.id === dayId);
  const allergies = client?.allergies ?? [];
  const intolerances = client?.intolerances ?? [];
  const showDays = plan.mode !== 'targets';

  function patchLocal(fn: (f: MealPlanFull) => void) {
    const copy = structuredClone(data!.full);
    fn(copy);
    setData({ ...data!, full: copy });
  }
  const save = async (table: string, rowId: string, patch: Record<string, unknown>) => {
    await run(async () => { must(await supabase.from(table).update(patch).eq('id', rowId).select('id')); });
  };
  function setItemLocal(item: MealItem, patch: Partial<MealItem>) {
    patchLocal((f) => { for (const d of f.days) for (const m of d.meals) for (const it of m.items) if (it.id === item.id) Object.assign(it, patch); });
  }
  function setMealLocal(meal: Meal, patch: Partial<Meal>) {
    patchLocal((f) => { for (const d of f.days) for (const m of d.meals) if (m.id === meal.id) Object.assign(m, patch); });
  }
  async function addDay() {
    await run(async () => {
      const r = must(await supabase.from('meal_days').insert({ trainer_id: plan.trainer_id, plan_id: plan.id, position: full.days.length, name: `Deň ${full.days.length + 1}`, day_type: 'training' }).select('id').single()) as { id: string };
      await reload(); setDayId(r.id);
    });
  }
  async function copyDay(d: DayFull) {
    await run(async () => { const nid = must(await supabase.rpc('copy_meal_day', { p_src: d.id, p_target_plan: plan.id, p_name: null })) as string; await reload(); setDayId(nid); }, 'Deň skopírovaný');
  }
  async function deleteDay(d: DayFull) {
    if (!confirm(`Vymazať deň „${d.name}“ aj s jedlami?`)) return;
    await run(async () => { must(await supabase.from('meal_days').delete().eq('id', d.id).select('id')); await reload(); });
  }
  async function updateDay(d: MealDay, patch: Partial<MealDay>) {
    patchLocal((f) => { const x = f.days.find((y) => y.id === d.id); if (x) Object.assign(x, patch); });
    await save('meal_days', d.id, patch);
  }
  async function addMeal() {
    if (!day) return;
    await run(async () => { must(await supabase.from('meals').insert({ trainer_id: plan.trainer_id, day_id: day.id, position: day.meals.length, name: `Jedlo ${day.meals.length + 1}` }).select('id')); await reload(); });
  }
  async function deleteMeal(m: MealFull) {
    if (!confirm(`Vymazať jedlo „${m.name}“?`)) return;
    await run(async () => { must(await supabase.from('meals').delete().eq('id', m.id).select('id')); await reload(); });
  }
  async function scaleMeal(m: MealFull) {
    const v = prompt('Násobok porcie (napr. 1.2 = o 20 % viac, 0.8 = o 20 % menej):', '1.2');
    const f = v ? parseNum(v) : null;
    if (!f || f <= 0) return;
    await run(async () => { must(await supabase.rpc('scale_meal', { p_meal: m.id, p_factor: f })); await reload(); }, 'Porcia upravená');
  }
  async function moveMeal(d: DayFull, m: MealFull, dir: -1 | 1) {
    const list = d.meals; const i = list.findIndex((x) => x.id === m.id); const o = list[i + dir];
    if (!o) return;
    await run(async () => {
      must(await supabase.from('meals').update({ position: o.position }).eq('id', m.id).select('id'));
      must(await supabase.from('meals').update({ position: m.position === o.position ? m.position + dir : m.position }).eq('id', o.id).select('id'));
      await reload();
    });
  }
  async function pickFood(food: Food) {
    if (!picker) return;
    const conflicts = allergenConflicts(food, allergies, intolerances);
    if (conflicts.length && !confirm(`Pozor: ${food.name} obsahuje alergény evidované u klienta (${conflicts.join(', ')}). Pokračovať?`)) return;
    await run(async () => {
      if (picker.item && picker.substitute) must(await supabase.from('meal_items').update({ substitute_food_id: food.id, substitute_grams: picker.item.grams }).eq('id', picker.item.id).select('id'));
      else if (picker.item) must(await supabase.from('meal_items').update({ food_id: food.id }).eq('id', picker.item.id).select('id'));
      else if (picker.mealId) {
        const meal = full.days.flatMap((d) => d.meals).find((m) => m.id === picker.mealId)!;
        must(await supabase.from('meal_items').insert({ trainer_id: plan.trainer_id, meal_id: picker.mealId, food_id: food.id, grams: food.basis === 'portion' && food.portion_grams ? food.portion_grams : 100, state: food.values_state, position: meal.items.length }).select('id'));
      }
      await reload();
    });
    setPicker(null);
  }
  async function deleteItem(it: MealItem) {
    await run(async () => { must(await supabase.from('meal_items').delete().eq('id', it.id).select('id')); await reload(); });
  }
  async function togglePublish() {
    await run(async () => { await setPlanStatus('meal_plans', plan.id, plan.status === 'published' ? 'draft' : 'published'); await reload(); },
      plan.status === 'published' ? 'Jedálniček skrytý' : 'Jedálniček zverejnený klientovi');
  }
  async function saveAsTemplate() {
    const nid = await run(async () => must(await supabase.rpc('copy_meal_plan', { p_src: plan.id, p_client: null, p_start: null, p_name: `${plan.name} (šablóna)` })) as string, 'Uložené medzi šablóny');
    if (nid) nav(`/t/jedalnicek/${nid}`);
  }

  const dayTotals = day ? sumTotals(day.meals.map((m) => mealNutrition(m.items, foods, m.servings))) : null;

  return (
    <div>
      <PageHeader back={client ? `/t/klienti/${client.id}/jedalnicek` : '/t/kniznica/sablony'} title={plan.name}
        subtitle={<span className="row">
          {plan.is_template ? <Badge tone="blue">Šablóna</Badge> : <Badge tone={plan.status === 'published' ? 'green' : 'amber'}>{PLAN_STATUS_LABEL[plan.status]}</Badge>}
          {client && <Link to={`/t/klienti/${client.id}`}>{client.full_name}</Link>}
        </span>}
        actions={<>
          <Button icon="settings" onClick={() => setSettings(true)}>Ciele a nastavenia</Button>
          {showDays && <Button icon="cart" onClick={() => setShopping(true)}>Nákupný zoznam</Button>}
          {!plan.is_template && <Button icon="eye" onClick={() => nav(`/t/jedalnicek/${plan.id}/nahlad`)}>Náhľad klienta</Button>}
          {!plan.is_template && <Button icon="book" onClick={saveAsTemplate}>Uložiť ako šablónu</Button>}
          {!plan.is_template && <Button variant={plan.status === 'published' ? 'secondary' : 'primary'} icon="send" onClick={togglePublish} busy={busy}>{plan.status === 'published' ? 'Skryť pred klientom' : 'Zverejniť'}</Button>}
        </>} />

      <div className="builder">
        <div className="stack">
          {plan.mode !== 'days' && <TargetsOnly plan={plan} />}
          {showDays && (
            <>
              <div className="row">
                {full.days.map((d) => (
                  <button key={d.id} className={`week-pill ${d.id === dayId ? 'active' : ''}`} onClick={() => setDayId(d.id)}>{d.name}</button>
                ))}
                <button className="week-pill" onClick={addDay}>+ deň</button>
              </div>
              {!day ? <Card><Empty>Pridajte prvý deň.</Empty></Card> : (
                <>
                  <Card title={<span className="row">
                    <input className="input input-sm" style={{ width: 180, fontWeight: 650 }} defaultValue={day.name} key={day.id + day.name} onBlur={(e) => e.target.value !== day.name && updateDay(day, { name: e.target.value })} />
                    <select className="input input-sm" style={{ width: 160 }} value={day.day_type} onChange={(e) => updateDay(day, { day_type: e.target.value as MealDay['day_type'] })}>
                      {Object.entries(DAY_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </span>} actions={<>
                    <Button size="sm" variant="ghost" icon="copy" onClick={() => copyDay(day)}>Kopírovať deň</Button>
                    <Button size="sm" variant="ghost" icon="trash" onClick={() => deleteDay(day)} />
                  </>}>
                    <div className="stack">
                      <div className="row small"><span className="muted">Platí v dni:</span>
                        {DAY_SHORT.map((d, i) => (
                          <button key={d} type="button" className={`btn btn-sm ${day.weekdays.includes(i) ? 'btn-primary' : 'btn-secondary'}`}
                            onClick={() => updateDay(day, { weekdays: day.weekdays.includes(i) ? day.weekdays.filter((x) => x !== i) : [...day.weekdays, i].sort() })}>{d}</button>
                        ))}
                      </div>
                      {dayTotals && <MacroSummary totals={dayTotals} target={plan.mode !== 'days' ? targetsFor(plan, day.day_type) : null} />}
                    </div>
                  </Card>

                  {day.meals.map((m) => (
                    <MealEditor key={m.id} meal={m} foods={foods} allergies={allergies} intolerances={intolerances}
                      onMeal={(p) => setMealLocal(m, p)} onMealSave={(p) => save('meals', m.id, p)}
                      onItem={(it, p) => setItemLocal(it, p)} onItemSave={(it, p) => save('meal_items', it.id, p)}
                      onAddFood={() => setPicker({ mealId: m.id })} onChangeFood={(it) => setPicker({ item: it })} onSubstitute={(it) => setPicker({ item: it, substitute: true })}
                      onClearSubstitute={async (it) => { setItemLocal(it, { substitute_food_id: null, substitute_grams: null }); await save('meal_items', it.id, { substitute_food_id: null, substitute_grams: null }); }}
                      onDeleteItem={deleteItem} onDelete={() => deleteMeal(m)} onCopy={() => setCopyMeal(m)} onScale={() => scaleMeal(m)}
                      onUp={() => moveMeal(day, m, -1)} onDown={() => moveMeal(day, m, 1)} />
                  ))}
                  <div className="row">
                    <Button icon="plus" onClick={addMeal}>Pridať jedlo</Button>
                    <Button icon="book" onClick={() => setRecipeFor(day.id)}>Vložiť recept z knižnice</Button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
        <aside className="side-panel">
          {client ? (
            <>
              <Card title="Stravovanie klienta">
                <div className="stack-sm small">
                  {(allergies.length > 0 || intolerances.length > 0) ? (
                    <div className="row">{allergies.map((a) => <Badge key={a} tone="red">Alergia: {a}</Badge>)}{intolerances.map((a) => <Badge key={a} tone="amber">Intolerancia: {a}</Badge>)}</div>
                  ) : <span className="muted">Bez evidovaných alergií.</span>}
                  {client.food_preferences && <div><span className="muted">Preferencie:</span> {client.food_preferences}</div>}
                  {client.goal && <div><span className="muted">Cieľ:</span> {client.goal}</div>}
                </div>
              </Card>
              <Card title="Vstupný dotazník"><IntakeAnswers intake={data.intake} /></Card>
            </>
          ) : <Card title="Šablóna"><p className="small muted">Priradením šablóny vznikne samostatná kópia pre klienta.</p></Card>}
        </aside>
      </div>

      <FoodPicker open={!!picker} onClose={() => setPicker(null)} foods={foodList} allergies={allergies} intolerances={intolerances} onPick={pickFood} onCreated={reloadFoods}
        title={picker?.substitute ? 'Vybrať náhradu suroviny' : picker?.item ? 'Zmeniť surovinu' : 'Pridať surovinu'} />
      <RecipePicker dayId={recipeFor} onClose={() => setRecipeFor(null)} onDone={reload} />
      <CopyMealModal meal={copyMeal} days={full.days} onClose={() => setCopyMeal(null)}
        onCopy={async (target) => { await run(async () => { must(await supabase.rpc('copy_meal', { p_src: copyMeal!.id, p_target_day: target })); await reload(); }, 'Jedlo skopírované'); setCopyMeal(null); }} />
      <MealPlanSettings open={settings} onClose={() => setSettings(false)} plan={plan}
        onSave={async (p) => { await run(async () => { must(await supabase.from('meal_plans').update(p).eq('id', plan.id).select('id')); await reload(); }, 'Uložené'); setSettings(false); }} />
      {showDays && <ShoppingModal open={shopping} onClose={() => setShopping(false)} full={full} foods={foods} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
function MealEditor(p: {
  meal: MealFull; foods: Map<string, Food>; allergies: string[]; intolerances: string[];
  onMeal: (patch: Partial<Meal>) => void; onMealSave: (patch: Partial<Meal>) => void;
  onItem: (it: MealItem, patch: Partial<MealItem>) => void; onItemSave: (it: MealItem, patch: Partial<MealItem>) => void;
  onAddFood: () => void; onChangeFood: (it: MealItem) => void; onSubstitute: (it: MealItem) => void; onClearSubstitute: (it: MealItem) => void;
  onDeleteItem: (it: MealItem) => void; onDelete: () => void; onCopy: () => void; onScale: () => void; onUp: () => void; onDown: () => void;
}) {
  const { meal, foods } = p;
  const [more, setMore] = useState(Boolean(meal.instructions || meal.note || meal.alternative));
  const per = mealNutrition(meal.items, foods, meal.servings);
  const field = (k: 'name' | 'time_label' | 'instructions' | 'note' | 'alternative') => ({
    value: meal[k] ?? '',
    onChange: (e: { target: { value: string } }) => p.onMeal({ [k]: e.target.value }),
    onBlur: (e: { target: { value: string } }) => p.onMealSave({ [k]: e.target.value || (k === 'name' ? 'Jedlo' : null) }),
  });
  return (
    <div className="meal-card">
      <div className="row">
        <input className="input input-sm" style={{ width: 70 }} placeholder="čas" {...field('time_label')} />
        <input className="input input-sm grow" style={{ fontWeight: 650 }} {...field('name')} />
        <label className="small nowrap">porcie <input className="input input-sm" style={{ width: 60 }} inputMode="decimal" value={meal.servings}
          onChange={(e) => { const v = parseNum(e.target.value); if (v && v > 0) p.onMeal({ servings: v }); }} onBlur={() => p.onMealSave({ servings: meal.servings })} /></label>
        <button className="icon-btn" title="Vyššie" onClick={p.onUp}><Icon name="up" size={15} /></button>
        <button className="icon-btn" title="Nižšie" onClick={p.onDown}><Icon name="down" size={15} /></button>
        <button className="icon-btn" title="Zmeniť veľkosť porcie" onClick={p.onScale}>×</button>
        <button className="icon-btn" title="Kopírovať jedlo" onClick={p.onCopy}><Icon name="copy" size={15} /></button>
        <button className="icon-btn danger" title="Vymazať jedlo" onClick={p.onDelete}><Icon name="trash" size={15} /></button>
      </div>
      <div className="table-wrap">
        <table className="meal-items">
          <thead><tr><th>Surovina</th><th className="num">Gramáž</th><th>Stav</th><th className="num">kcal</th><th className="num hide-mobile">B</th><th className="num hide-mobile">T</th><th className="num hide-mobile">S</th><th></th></tr></thead>
          <tbody>
            {meal.items.map((it) => {
              const f = foods.get(it.food_id);
              const n = itemNutrition(f, it.grams, it.state);
              const conflicts = allergenConflicts(f, p.allergies, p.intolerances);
              const sub = it.substitute_food_id ? foods.get(it.substitute_food_id) : null;
              const subConf = allergenConflicts(sub ?? undefined, p.allergies, p.intolerances);
              return (
                <tr key={it.id}>
                  <td>
                    <button className="btn btn-ghost btn-sm" style={{ padding: 0, minHeight: 0, fontWeight: 500, color: 'var(--text)' }} onClick={() => p.onChangeFood(it)}>{f?.name ?? '?'}</button>
                    {conflicts.length > 0 && <Badge tone="red">⚠ {conflicts.join(', ')}</Badge>}
                    {!n.complete && <span title={n.missing.join('\n')}> <Badge tone="amber">neúplné</Badge></span>}
                    <div className="small muted">
                      {sub ? <>náhrada: {sub.name} <input className="input input-sm" style={{ width: 60, display: 'inline-block' }} inputMode="decimal" value={it.substitute_grams ?? ''}
                        onChange={(e) => p.onItem(it, { substitute_grams: parseNum(e.target.value) })} onBlur={() => p.onItemSave(it, { substitute_grams: it.substitute_grams })} /> g
                        {subConf.length > 0 && <Badge tone="red">⚠ {subConf.join(', ')}</Badge>}
                        <button className="icon-btn" onClick={() => p.onClearSubstitute(it)} title="Odstrániť náhradu"><Icon name="x" size={12} /></button></>
                        : <button className="btn btn-ghost btn-sm" style={{ padding: 0, minHeight: 0 }} onClick={() => p.onSubstitute(it)}>+ náhrada</button>}
                    </div>
                  </td>
                  <td className="num">
                    <input className="input input-sm" style={{ width: 72, textAlign: 'right' }} inputMode="decimal" aria-label={`Gramáž ${f?.name ?? ''}`} value={it.grams}
                      onChange={(e) => { const v = parseNum(e.target.value); p.onItem(it, { grams: v ?? 0 }); }}
                      onBlur={() => p.onItemSave(it, { grams: it.grams })} /> g
                  </td>
                  <td>
                    <select className="input input-sm" style={{ width: 105 }} value={it.state} onChange={(e) => { const v = e.target.value as MealItem['state']; p.onItem(it, { state: v }); p.onItemSave(it, { state: v }); }}>
                      <option value="raw">surové</option><option value="cooked">pripravené</option>
                    </select>
                  </td>
                  <td className="num">{num(n.kcal)}</td>
                  <td className="num hide-mobile">{num(n.protein, 1)}</td>
                  <td className="num hide-mobile">{num(n.fat, 1)}</td>
                  <td className="num hide-mobile">{num(n.carbs, 1)}</td>
                  <td><button className="icon-btn danger" onClick={() => p.onDeleteItem(it)} aria-label="Odstrániť"><Icon name="trash" size={14} /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row-between" style={{ marginTop: 6 }}>
        <Button size="sm" icon="plus" onClick={p.onAddFood}>Surovina</Button>
        <span className="small" data-testid={`meal-total-${meal.id}`}><b>{num(per.kcal)} kcal</b> · B {num(per.protein)} g · T {num(per.fat)} g · S {num(per.carbs)} g{meal.servings !== 1 ? ' / porcia' : ''}{!per.complete && ' · neúplné'}</span>
      </div>
      <button className="btn btn-ghost btn-sm" onClick={() => setMore(!more)}>{more ? 'Skryť postup a poznámky' : 'Postup, poznámka, alternatíva'}</button>
      {more && (
        <div className="form-grid" style={{ marginTop: 6 }}>
          <Field label="Postup prípravy" className="span-all"><textarea className="input input-sm" rows={3} {...field('instructions')} /></Field>
          <Field label="Poznámka"><textarea className="input input-sm" rows={2} {...field('note')} /></Field>
          <Field label="Schválená alternatíva jedla"><textarea className="input input-sm" rows={2} {...field('alternative')} /></Field>
        </div>
      )}
    </div>
  );
}

export function FoodPicker({ open, onClose, foods, allergies, intolerances, onPick, onCreated, title }: {
  open: boolean; onClose: () => void; foods: Food[]; allergies: string[]; intolerances: string[]; onPick: (f: Food) => void; onCreated: () => void; title: string;
}) {
  const [q, setQ] = useState('');
  const list = foods.filter((f) => !q || f.name.toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <Input autoFocus placeholder="Hľadať potravinu…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list" style={{ maxHeight: 420, overflowY: 'auto', marginTop: 8 }}>
        {list.map((f) => {
          const c = allergenConflicts(f, allergies, intolerances);
          return (
            <button key={f.id} className="list-item" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--border)', textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={() => onPick(f)}>
              <div className="grow"><b>{f.name}</b>
                <div className="meta">{f.kcal ?? '?'} kcal · B {f.protein ?? '?'} · T {f.fat ?? '?'} · S {f.carbs ?? '?'} / {f.basis === '100g' ? '100 g' : `${f.portion_name ?? 'porcia'} (${f.portion_grams ?? '?'} g)`} · {f.values_state === 'raw' ? 'surové' : 'pripravené'}{f.trainer_id ? ' · vlastná' : ''}</div></div>
              {c.length > 0 && <Badge tone="red">⚠ {c.join(', ')}</Badge>}
              {f.allergens.length > 0 && c.length === 0 && <span className="small muted">{f.allergens.join(', ')}</span>}
            </button>
          );
        })}
        {list.length === 0 && <Empty action={<Link to="/t/kniznica/potraviny" onClick={() => { onClose(); onCreated(); }}>Pridať potravinu do knižnice</Link>}>Nič sa nenašlo.</Empty>}
      </div>
    </Modal>
  );
}

function RecipePicker({ dayId, onClose, onDone }: { dayId: string | null; onClose: () => void; onDone: () => void }) {
  const { data } = useLoad(async () => ((await supabase.from('recipes').select('*').order('name')).data ?? []) as Recipe[], [dayId]);
  const { run } = useAction();
  return (
    <Modal open={!!dayId} onClose={onClose} title="Vložiť recept">
      {!data?.length ? <Empty>V knižnici nemáte recepty.</Empty> : (
        <div className="list">
          {data.map((r) => (
            <button key={r.id} className="list-item" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--border)', textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
              onClick={async () => { await run(async () => { must(await supabase.rpc('insert_recipe_as_meal', { p_recipe: r.id, p_target_day: dayId })); }, 'Recept vložený'); onDone(); onClose(); }}>
              <div className="grow"><b>{r.name}</b><div className="meta">{num(r.servings, 1)} porcie</div></div>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

function CopyMealModal({ meal, days, onClose, onCopy }: { meal: MealFull | null; days: DayFull[]; onClose: () => void; onCopy: (dayId: string) => void }) {
  const [target, setTarget] = useState('');
  useEffect(() => { if (meal) setTarget(meal.day_id); }, [meal]);
  return (
    <Modal open={!!meal} onClose={onClose} title={`Kopírovať jedlo „${meal?.name ?? ''}“`}
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={() => onCopy(target)}>Kopírovať</Button></>}>
      <Field label="Do dňa"><Select value={target} onChange={(e) => setTarget(e.target.value)}>{days.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
    </Modal>
  );
}

function MealPlanSettings({ open, onClose, plan, onSave }: { open: boolean; onClose: () => void; plan: MealPlan; onSave: (p: Partial<MealPlan>) => void }) {
  const [v, setV] = useState<Partial<MealPlan>>(plan);
  useEffect(() => { if (open) setV(plan); }, [open, plan]);
  const numField = (k: keyof MealPlan, label: string) => (
    <Field label={label}><Input inputMode="decimal" value={(v[k] as number | null) ?? ''} onChange={(e) => setV({ ...v, [k]: parseNum(e.target.value) })} /></Field>
  );
  return (
    <Modal open={open} onClose={onClose} title="Ciele a nastavenia jedálnička" wide
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={() => onSave({
        name: v.name, mode: v.mode, notes: v.notes || null, start_date: v.start_date || null,
        training_kcal: v.training_kcal, training_protein: v.training_protein, training_fat: v.training_fat, training_carbs: v.training_carbs,
        rest_kcal: v.rest_kcal, rest_protein: v.rest_protein, rest_fat: v.rest_fat, rest_carbs: v.rest_carbs,
      })}>Uložiť</Button></>}>
      <div className="stack">
        <div className="form-grid">
          <Field label="Názov"><Input value={v.name ?? ''} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Typ">
            <Select value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value as MealPlan['mode'] })}>
              <option value="both">Jedlá po dňoch + ciele</option><option value="days">Iba jedlá po dňoch</option><option value="targets">Iba denné ciele</option>
            </Select>
          </Field>
          {!plan.is_template && <Field label="Platí od"><Input type="date" value={v.start_date ?? ''} onChange={(e) => setV({ ...v, start_date: e.target.value })} /></Field>}
        </div>
        <h3>Tréningový deň</h3>
        <div className="form-grid">{numField('training_kcal', 'Energia (kcal)')}{numField('training_protein', 'Bielkoviny (g)')}{numField('training_fat', 'Tuky (g)')}{numField('training_carbs', 'Sacharidy (g)')}</div>
        <h3>Voľný deň</h3>
        <div className="form-grid">{numField('rest_kcal', 'Energia (kcal)')}{numField('rest_protein', 'Bielkoviny (g)')}{numField('rest_fat', 'Tuky (g)')}{numField('rest_carbs', 'Sacharidy (g)')}</div>
        <Field label="Poznámky pre klienta"><Textarea value={v.notes ?? ''} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
