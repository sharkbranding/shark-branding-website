import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { supabase, must, safeFileName, signedUrl, uploadMedia } from '../../lib/supabase';
import { fetchClients, fetchExercises, fetchFoods } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { num, parseNum } from '../../lib/format';
import { ALLERGENS, EQUIPMENT, MUSCLE_GROUPS } from '../../lib/labels';
import { itemNutrition, mealNutrition } from '../../lib/nutrition';
import type { Exercise, Food, MealPlan, MessageTemplate, Recipe, RecipeItem, TrainingPlan } from '../../lib/types';
import { Badge, Button, Card, Checkbox, Empty, Field, Icon, Input, Modal, PageHeader, Select, Spinner, Tabs, Textarea, useAction } from '../../components/ui';
import { NewMealPlanModal, NewPlanModal } from '../../components/planModals';
import { FoodPicker } from './MealPlanBuilder';
import { ProgramsTab } from '../../components/Programs';

const TABS = [
  { key: 'cviky', label: 'Cviky' },
  { key: 'potraviny', label: 'Potraviny' },
  { key: 'recepty', label: 'Recepty' },
  { key: 'programy', label: 'Programy' },
  { key: 'sablony', label: 'Šablóny plánov' },
  { key: 'spravy', label: 'Šablóny správ' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export default function Library() {
  const { tab = 'cviky' } = useParams();
  const nav = useNavigate();
  const t = (TABS.some((x) => x.key === tab) ? tab : 'cviky') as TabKey;
  return (
    <div>
      <PageHeader title="Knižnica" subtitle="Cviky, potraviny, recepty a šablóny" />
      <Tabs tabs={TABS.map((x) => ({ key: x.key, label: x.label }))} value={t} onChange={(k) => nav(`/t/kniznica/${k}`)} />
      {t === 'cviky' && <ExercisesTab />}
      {t === 'potraviny' && <FoodsTab />}
      {t === 'recepty' && <RecipesTab />}
      {t === 'programy' && <ProgramsTab />}
      {t === 'sablony' && <TemplatesTab />}
      {t === 'spravy' && <MessageTemplatesTab />}
    </div>
  );
}

// ---------------------------------------------------------------------------
function ExercisesTab() {
  const { session } = useAuth();
  const { data, reload } = useLoad(fetchExercises, []);
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState('');
  const [equip, setEquip] = useState('');
  const [edit, setEdit] = useState<Partial<Exercise> | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const { busy, run } = useAction();
  if (!data) return <Spinner />;
  const equipList = [...new Set([...EQUIPMENT, ...data.map((e) => e.equipment)])].sort((a, b) => a.localeCompare(b, 'sk'));
  const list = data.filter((e) => (!muscle || e.muscle_group === muscle) && (!equip || e.equipment === equip) && (!q || e.name.toLowerCase().includes(q.toLowerCase())));

  async function save() {
    if (!edit?.name?.trim()) return;
    const ok = await run(async () => {
      let video = edit.video_url || null;
      if (file) video = 'storage:' + await uploadMedia(`${session!.user.id}/library/${safeFileName(file.name)}`, file);
      const row = { name: edit.name!.trim(), muscle_group: edit.muscle_group || 'iné', equipment: edit.equipment || 'vlastná váha', instructions: edit.instructions || null, video_url: video };
      if (edit.id && edit.trainer_id) must(await supabase.from('exercises').update(row).eq('id', edit.id).select('id'));
      else must(await supabase.from('exercises').insert({ ...row, trainer_id: session!.user.id }).select('id'));
      return true;
    }, 'Cvik uložený');
    if (ok) { setEdit(null); setFile(null); await reload(); }
  }
  async function remove(e: Exercise) {
    if (!confirm(`Vymazať cvik ${e.name}?`)) return;
    await run(async () => { must(await supabase.from('exercises').delete().eq('id', e.id).select('id')); await reload(); }, 'Vymazané');
  }
  return (
    <Card actions={<Button variant="primary" size="sm" icon="plus" onClick={() => setEdit({ muscle_group: 'nohy', equipment: 'vlastná váha' })}>Vlastný cvik</Button>}
      title={`${list.length} cvikov`}>
      <div className="form-grid" style={{ marginBottom: 10 }}>
        <Input placeholder="Hľadať…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={muscle} onChange={(e) => setMuscle(e.target.value)}><option value="">Všetky partie</option>{MUSCLE_GROUPS.map((m) => <option key={m}>{m}</option>)}</Select>
        <Select value={equip} onChange={(e) => setEquip(e.target.value)}><option value="">Všetko vybavenie</option>{equipList.map((m) => <option key={m}>{m}</option>)}</Select>
      </div>
      <div className="list">
        {list.map((e) => (
          <div key={e.id} className="list-item">
            <div className="grow"><b>{e.name}</b> {e.trainer_id ? <Badge tone="teal">vlastný</Badge> : null}
              <div className="meta">{e.muscle_group} · {e.equipment}{e.instructions ? ` · ${e.instructions}` : ''}</div></div>
            {e.video_url && <VideoLink url={e.video_url} />}
            {e.trainer_id ? <>
              <Button size="sm" variant="ghost" icon="edit" onClick={() => setEdit(e)} />
              <Button size="sm" variant="ghost" icon="trash" onClick={() => remove(e)} />
            </> : <Button size="sm" variant="ghost" icon="copy" title="Upraviť ako vlastný" onClick={() => setEdit({ ...e, id: undefined, trainer_id: null, name: e.name })} />}
          </div>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Upraviť cvik' : 'Nový cvik'}
        footer={<><Button onClick={() => setEdit(null)}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Uložiť</Button></>}>
        {edit && (
          <div className="form-grid">
            <Field label="Názov" className="span-all"><Input value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Partia"><Select value={edit.muscle_group} onChange={(e) => setEdit({ ...edit, muscle_group: e.target.value })}>{MUSCLE_GROUPS.map((m) => <option key={m}>{m}</option>)}</Select></Field>
            <Field label="Vybavenie"><Select value={edit.equipment} onChange={(e) => setEdit({ ...edit, equipment: e.target.value })}>{equipList.map((m) => <option key={m}>{m}</option>)}</Select></Field>
            <Field label="Video (YouTube / URL)" className="span-all"><Input value={edit.video_url?.startsWith('storage:') ? '' : edit.video_url ?? ''} placeholder={edit.video_url?.startsWith('storage:') ? 'nahrané video' : 'https://'} onChange={(e) => setEdit({ ...edit, video_url: e.target.value })} /></Field>
            <Field label="…alebo nahrať vlastné video" className="span-all" hint="Uloží sa súkromne, klient ho uvidí iba pri pridelenom cviku."><input type="file" accept="video/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
            <Field label="Pokyny k technike" className="span-all"><Textarea value={edit.instructions ?? ''} onChange={(e) => setEdit({ ...edit, instructions: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </Card>
  );
}

export function VideoLink({ url }: { url: string }) {
  const [href, setHref] = useState<string | null>(url.startsWith('storage:') ? null : url);
  useEffect(() => { if (url.startsWith('storage:')) signedUrl(url.slice(8)).then(setHref); }, [url]);
  return href ? <a href={href} target="_blank" rel="noreferrer" className="icon-btn" title="Video"><Icon name="video" size={16} /></a> : null;
}

// ---------------------------------------------------------------------------
const emptyFood: Partial<Food> = { basis: '100g', values_state: 'raw', allergens: [] };

function FoodsTab() {
  const { session } = useAuth();
  const { data, reload } = useLoad(fetchFoods, []);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<Food> | null>(null);
  const { busy, run } = useAction();
  if (!data) return <Spinner />;
  const list = data.filter((f) => !q || f.name.toLowerCase().includes(q.toLowerCase()));
  async function save() {
    if (!edit?.name?.trim()) return;
    const row = {
      name: edit.name.trim(), category: edit.category || null, basis: edit.basis ?? '100g', portion_name: edit.portion_name || null,
      portion_grams: edit.portion_grams ?? null, kcal: edit.kcal ?? null, protein: edit.protein ?? null, fat: edit.fat ?? null, carbs: edit.carbs ?? null,
      values_state: edit.values_state ?? 'raw', cooked_ratio: edit.cooked_ratio ?? null, allergens: edit.allergens ?? [],
    };
    const ok = await run(async () => {
      if (edit.id && edit.trainer_id) must(await supabase.from('foods').update(row).eq('id', edit.id).select('id'));
      else must(await supabase.from('foods').insert({ ...row, trainer_id: session!.user.id }).select('id'));
      return true;
    }, 'Potravina uložená');
    if (ok) { setEdit(null); await reload(); }
  }
  const n = (k: keyof Food, label: string) => <Field label={label}><Input inputMode="decimal" value={(edit?.[k] as number | null) ?? ''} onChange={(e) => setEdit({ ...edit!, [k]: parseNum(e.target.value) })} /></Field>;
  return (
    <Card title={`${list.length} potravín`} actions={<Button variant="primary" size="sm" icon="plus" onClick={() => setEdit(emptyFood)}>Vlastná potravina</Button>}>
      <Input placeholder="Hľadať…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Potravina</th><th className="right">kcal</th><th className="right">B</th><th className="right">T</th><th className="right">S</th><th className="hide-mobile">Na</th><th className="hide-mobile">Alergény</th><th></th></tr></thead>
          <tbody>
            {list.map((f) => (
              <tr key={f.id}>
                <td><b>{f.name}</b> {f.trainer_id && <Badge tone="teal">vlastná</Badge>}<div className="small muted">{f.category}{f.cooked_ratio ? ` · pomer po príprave ${f.cooked_ratio}` : ''}</div></td>
                <td className="right">{f.kcal ?? <Badge tone="amber">?</Badge>}</td><td className="right">{f.protein ?? '?'}</td><td className="right">{f.fat ?? '?'}</td><td className="right">{f.carbs ?? '?'}</td>
                <td className="hide-mobile small">{f.basis === '100g' ? '100 g' : `${f.portion_name ?? 'porcia'} ${f.portion_grams ?? '?'} g`} · {f.values_state === 'raw' ? 'surové' : 'pripravené'}</td>
                <td className="hide-mobile small">{f.allergens.join(', ')}</td>
                <td>{f.trainer_id ? <Button size="sm" variant="ghost" icon="edit" onClick={() => setEdit(f)} /> : <Button size="sm" variant="ghost" icon="copy" title="Upraviť ako vlastnú" onClick={() => setEdit({ ...f, id: undefined, trainer_id: null })} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Upraviť potravinu' : 'Nová potravina'} wide
        footer={<>{edit?.id && edit.trainer_id && <Button variant="danger" onClick={async () => { if (confirm('Vymazať?')) { await run(async () => { must(await supabase.from('foods').delete().eq('id', edit.id!).select('id')); }); setEdit(null); await reload(); } }}>Vymazať</Button>}
          <Button onClick={() => setEdit(null)}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Uložiť</Button></>}>
        {edit && (
          <div className="stack">
            <div className="form-grid">
              <Field label="Názov"><Input value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="Kategória"><Input value={edit.category ?? ''} onChange={(e) => setEdit({ ...edit, category: e.target.value })} /></Field>
              <Field label="Hodnoty uvedené na">
                <Select value={edit.basis} onChange={(e) => setEdit({ ...edit, basis: e.target.value as Food['basis'] })}><option value="100g">100 g</option><option value="portion">porciu</option></Select>
              </Field>
              {edit.basis === 'portion' && <Field label="Názov porcie"><Input value={edit.portion_name ?? ''} onChange={(e) => setEdit({ ...edit, portion_name: e.target.value })} placeholder="kus, plátok…" /></Field>}
              {edit.basis === 'portion' && n('portion_grams', 'Hmotnosť porcie (g)')}
              <Field label="Hodnoty platia pre">
                <Select value={edit.values_state} onChange={(e) => setEdit({ ...edit, values_state: e.target.value as Food['values_state'] })}><option value="raw">surový stav</option><option value="cooked">pripravený stav</option></Select>
              </Field>
              {n('cooked_ratio', 'Pomer po príprave')}
            </div>
            <p className="small muted">Pomer po príprave = hmotnosť pripraveného / surového (napr. ryža 2,6; mäso 0,75). Umožní prepočet medzi surovou a pripravenou gramážou. Prázdne hodnoty označia súčet ako neúplný.</p>
            <div className="form-grid">{n('kcal', 'Energia (kcal)')}{n('protein', 'Bielkoviny (g)')}{n('fat', 'Tuky (g)')}{n('carbs', 'Sacharidy (g)')}</div>
            <Field label="Alergény">
              <div className="form-grid">{ALLERGENS.map((a) => <Checkbox key={a} label={a} checked={(edit.allergens ?? []).includes(a)}
                onChange={(v) => setEdit({ ...edit, allergens: v ? [...(edit.allergens ?? []), a] : (edit.allergens ?? []).filter((x) => x !== a) })} />)}</div>
            </Field>
          </div>
        )}
      </Modal>
    </Card>
  );
}

// ---------------------------------------------------------------------------
function RecipesTab() {
  const { session } = useAuth();
  const { data, reload } = useLoad(async () => {
    const recipes = must(await supabase.from('recipes').select('*, items:recipe_items(*)').order('name')) as (Recipe & { items: RecipeItem[] })[];
    return { recipes, foods: await fetchFoods() };
  }, []);
  const foods = useMemo(() => new Map((data?.foods ?? []).map((f) => [f.id, f])), [data]);
  const [edit, setEdit] = useState<(Partial<Recipe> & { items: Partial<RecipeItem>[] }) | null>(null);
  const [picker, setPicker] = useState(false);
  const { busy, run } = useAction();
  if (!data) return <Spinner />;
  async function save() {
    if (!edit?.name?.trim()) return;
    const ok = await run(async () => {
      const row = { name: edit.name!.trim(), servings: edit.servings ?? 1, instructions: edit.instructions || null, note: edit.note || null };
      let id = edit.id;
      if (id) must(await supabase.from('recipes').update(row).eq('id', id).select('id'));
      else id = (must(await supabase.from('recipes').insert({ ...row, trainer_id: session!.user.id }).select('id').single()) as { id: string }).id;
      must(await supabase.from('recipe_items').delete().eq('recipe_id', id).select('id'));
      if (edit.items.length) must(await supabase.from('recipe_items').insert(edit.items.map((it, i) => ({ trainer_id: session!.user.id, recipe_id: id, food_id: it.food_id, grams: it.grams ?? 100, state: it.state ?? 'raw', position: i }))).select('id'));
      return true;
    }, 'Recept uložený');
    if (ok) { setEdit(null); await reload(); }
  }
  const total = edit ? mealNutrition(edit.items.map((i) => ({ food_id: i.food_id!, grams: i.grams ?? 0, state: i.state ?? 'raw' })), foods, edit.servings ?? 1) : null;
  return (
    <Card title={`${data.recipes.length} receptov`} actions={<Button variant="primary" size="sm" icon="plus" onClick={() => setEdit({ servings: 1, items: [] })}>Nový recept</Button>}>
      {data.recipes.length === 0 ? <Empty>Zatiaľ žiadne recepty.</Empty> : (
        <div className="list">
          {data.recipes.map((r) => {
            const t = mealNutrition(r.items, foods, r.servings);
            return (
              <div key={r.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => setEdit({ ...r, items: [...r.items].sort((a, b) => a.position - b.position) })}>
                <div className="grow"><b>{r.name}</b><div className="meta">{num(t.kcal)} kcal · B {num(t.protein)} g na porciu · {num(r.servings, 1)} porcie{!t.complete && ' · neúplné'}</div></div>
                <Icon name="edit" size={15} />
              </div>
            );
          })}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Upraviť recept' : 'Nový recept'} wide
        footer={<>{edit?.id && <Button variant="danger" onClick={async () => { if (confirm('Vymazať recept?')) { await run(async () => { must(await supabase.from('recipes').delete().eq('id', edit.id!).select('id')); }); setEdit(null); await reload(); } }}>Vymazať</Button>}
          <Button onClick={() => setEdit(null)}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Uložiť</Button></>}>
        {edit && (
          <div className="stack">
            <div className="form-grid">
              <Field label="Názov"><Input value={edit.name ?? ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
              <Field label="Počet porcií"><Input inputMode="decimal" value={edit.servings ?? ''} onChange={(e) => setEdit({ ...edit, servings: parseNum(e.target.value) ?? 1 })} /></Field>
            </div>
            <table className="meal-items">
              <thead><tr><th>Surovina</th><th className="num">Gramáž</th><th>Stav</th><th className="num">kcal</th><th></th></tr></thead>
              <tbody>
                {edit.items.map((it, i) => (
                  <tr key={i}>
                    <td>{foods.get(it.food_id!)?.name}</td>
                    <td className="num"><input className="input input-sm" style={{ width: 70 }} value={it.grams ?? ''} onChange={(e) => setEdit({ ...edit, items: edit.items.map((x, j) => j === i ? { ...x, grams: parseNum(e.target.value) ?? 0 } : x) })} /> g</td>
                    <td><select className="input input-sm" value={it.state} onChange={(e) => setEdit({ ...edit, items: edit.items.map((x, j) => j === i ? { ...x, state: e.target.value as RecipeItem['state'] } : x) })}><option value="raw">surové</option><option value="cooked">pripravené</option></select></td>
                    <td className="num">{num(itemNutrition(foods.get(it.food_id!), it.grams ?? 0, it.state ?? 'raw').kcal)}</td>
                    <td><button className="icon-btn danger" onClick={() => setEdit({ ...edit, items: edit.items.filter((_, j) => j !== i) })}><Icon name="trash" size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row-between"><Button size="sm" icon="plus" onClick={() => setPicker(true)}>Surovina</Button>
              {total && <span className="small"><b>{num(total.kcal)} kcal</b> · B {num(total.protein)} · T {num(total.fat)} · S {num(total.carbs)} na porciu{!total.complete && ' · neúplné'}</span>}</div>
            <Field label="Postup"><Textarea rows={4} value={edit.instructions ?? ''} onChange={(e) => setEdit({ ...edit, instructions: e.target.value })} /></Field>
            <Field label="Poznámka"><Input value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
      <FoodPicker open={picker} onClose={() => setPicker(false)} foods={data.foods} allergies={[]} intolerances={[]} onCreated={reload} title="Pridať surovinu"
        onPick={(f) => { setEdit((e) => e && { ...e, items: [...e.items, { food_id: f.id, grams: 100, state: f.values_state }] }); setPicker(false); }} />
    </Card>
  );
}

// ---------------------------------------------------------------------------
function TemplatesTab() {
  const { data } = useLoad(async () => {
    const [tp, mp, clients] = await Promise.all([
      supabase.from('training_plans').select('*').eq('is_template', true).order('name').then(must),
      supabase.from('meal_plans').select('*').eq('is_template', true).order('name').then(must),
      fetchClients(),
    ]);
    return { tp: tp as TrainingPlan[], mp: mp as MealPlan[], clients };
  }, []);
  const [modal, setModal] = useState<'plan' | 'meal' | null>(null);
  if (!data) return <Spinner />;
  return (
    <div className="grid-2">
      <Card title="Šablóny tréningových plánov" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setModal('plan')}>Nová / priradiť</Button>}>
        {data.tp.length === 0 ? <Empty>Žiadne šablóny.</Empty> : <div className="list">{data.tp.map((p) => (
          <Link key={p.id} to={`/t/plan/${p.id}`} className="list-item"><Icon name="dumbbell" /><div className="grow"><b>{p.name}</b><div className="meta">{p.weeks} týždne · {p.description}</div></div></Link>
        ))}</div>}
        <p className="small muted" style={{ marginTop: 8 }}>Šablónu priradíte klientovi cez „Nová / priradiť“ – vznikne samostatná kópia.</p>
      </Card>
      <Card title="Šablóny jedálničkov" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setModal('meal')}>Nová / priradiť</Button>}>
        {data.mp.length === 0 ? <Empty>Žiadne šablóny.</Empty> : <div className="list">{data.mp.map((p) => (
          <Link key={p.id} to={`/t/jedalnicek/${p.id}`} className="list-item"><Icon name="food" /><div className="grow"><b>{p.name}</b><div className="meta">{p.training_kcal ? `${p.training_kcal} kcal tréningový deň` : ''}</div></div></Link>
        ))}</div>}
      </Card>
      <NewPlanModal open={modal === 'plan'} onClose={() => setModal(null)} clients={data.clients} />
      <NewMealPlanModal open={modal === 'meal'} onClose={() => setModal(null)} clients={data.clients} />
    </div>
  );
}

function MessageTemplatesTab() {
  const { session } = useAuth();
  const { data, reload } = useLoad(async () => must(await supabase.from('message_templates').select('*').order('title')) as MessageTemplate[], []);
  const [edit, setEdit] = useState<Partial<MessageTemplate> | null>(null);
  const { busy, run } = useAction();
  if (!data) return <Spinner />;
  async function save() {
    if (!edit?.title || !edit.body) return;
    const ok = await run(async () => {
      if (edit.id) must(await supabase.from('message_templates').update({ title: edit.title, body: edit.body }).eq('id', edit.id).select('id'));
      else must(await supabase.from('message_templates').insert({ title: edit.title, body: edit.body, trainer_id: session!.user.id }).select('id'));
      return true;
    }, 'Šablóna uložená');
    if (ok) { setEdit(null); await reload(); }
  }
  return (
    <Card title="Šablóny správ" actions={<Button size="sm" variant="primary" icon="plus" onClick={() => setEdit({})}>Nová šablóna</Button>}>
      <p className="small muted">Text <code>{'{meno}'}</code> sa nahradí krstným menom klienta. Pred odoslaním môžete správu upraviť.</p>
      {data.length === 0 ? <Empty>Žiadne šablóny.</Empty> : <div className="list">{data.map((t) => (
        <div key={t.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => setEdit(t)}><div className="grow"><b>{t.title}</b><div className="meta">{t.body}</div></div><Icon name="edit" size={15} /></div>
      ))}</div>}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Upraviť šablónu' : 'Nová šablóna'}
        footer={<>{edit?.id && <Button variant="danger" onClick={async () => { await run(async () => { must(await supabase.from('message_templates').delete().eq('id', edit.id!).select('id')); }); setEdit(null); await reload(); }}>Vymazať</Button>}
          <Button onClick={() => setEdit(null)}>Zrušiť</Button><Button variant="primary" onClick={save} busy={busy}>Uložiť</Button></>}>
        <div className="stack">
          <Field label="Názov"><Input value={edit?.title ?? ''} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
          <Field label="Text"><Textarea rows={5} value={edit?.body ?? ''} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></Field>
        </div>
      </Modal>
    </Card>
  );
}
