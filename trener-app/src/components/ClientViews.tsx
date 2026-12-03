/** Zobrazenia, ktoré vidí klient. Tréner ich používa aj ako klientsky náhľad. */
import { useEffect, useMemo, useState } from 'react';
import { signedUrl } from '../lib/supabase';
import type { MealPlanFull } from '../lib/api';
import { addDays, DAY_SHORT, fmtDate, today, weekdayOf } from '../lib/dates';
import { num } from '../lib/format';
import { DAY_TYPE_LABEL, GROUP_LABEL, STATE_LABEL } from '../lib/labels';
import { fmtMacros, mealNutrition, shoppingList, sumTotals, type Totals } from '../lib/nutrition';
import { groupExercises, prescriptionText, youtubeEmbed } from '../lib/training';
import type { Food, MealPlan, PlanWorkout, WorkoutExercise } from '../lib/types';
import { Button, Card, Checkbox, Icon, Modal, Tabs } from './ui';

export function ExerciseInfo({ e, showVideo = true }: { e: WorkoutExercise; showVideo?: boolean }) {
  const [open, setOpen] = useState(false);
  const raw = e.video_url || e.exercise?.video_url;
  const [signed, setSigned] = useState<string | null>(null);
  useEffect(() => { if (open && raw?.startsWith('storage:') && !signed) signedUrl(raw.slice(8)).then(setSigned); }, [open, raw, signed]);
  const video = raw?.startsWith('storage:') ? signed : raw;
  const embed = youtubeEmbed(video);
  const instructions = e.notes || e.exercise?.instructions;
  return (
    <div className="stack-sm">
      <div className="row-between">
        <span className="ex-name">{e.exercise?.name ?? 'Cvik'}</span>
        {showVideo && raw && <button className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)}><Icon name="video" size={14} /> Ukážka</button>}
      </div>
      <div className="small"><b>{prescriptionText(e)}</b></div>
      {instructions && <div className="small muted pre">{instructions}</div>}
      {e.substitute && <div className="small">Náhradný cvik: <b>{e.substitute.name}</b></div>}
      {open && video && (raw?.startsWith('storage:') ? <video className="video-frame" src={video} controls /> : embed ? <iframe className="video-frame" src={embed} title="Ukážka cviku" allowFullScreen /> : <a href={video} target="_blank" rel="noreferrer">Otvoriť video</a>)}
    </div>
  );
}

export function ExerciseBlocks({ exercises, render }: { exercises: WorkoutExercise[]; render?: (e: WorkoutExercise) => React.ReactNode }) {
  const blocks = groupExercises(exercises);
  return (
    <div>
      {blocks.map((b, i) => (
        <div key={i} className={`ex-block ${b.type}`}>
          {b.type !== 'single' && <div className="ex-block-label">{GROUP_LABEL[b.type]} {b.key}{b.items[0].group_rounds ? ` · ${b.items[0].group_rounds} kolá` : ''}</div>}
          {b.items.map((e) => <div key={e.id} className="ex-row">{render ? render(e) : <ExerciseInfo e={e} />}</div>)}
        </div>
      ))}
    </div>
  );
}

export function WorkoutPreviewCard({ w, done }: { w: PlanWorkout & { exercises: WorkoutExercise[] }; done?: boolean }) {
  return (
    <Card title={<span>{w.name} {done && <span className="badge badge-green">Splnený</span>}</span>}
      actions={<span className="small muted">{w.scheduled_date ? fmtDate(w.scheduled_date) : DAY_SHORT[w.weekday]}</span>}>
      {w.notes && <p className="small pre">{w.notes}</p>}
      <ExerciseBlocks exercises={w.exercises} />
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Jedálniček
// ---------------------------------------------------------------------------
export function targetsFor(plan: MealPlan, type: 'training' | 'rest') {
  const t = type === 'training'
    ? { kcal: plan.training_kcal, protein: plan.training_protein, fat: plan.training_fat, carbs: plan.training_carbs }
    : { kcal: plan.rest_kcal, protein: plan.rest_protein, fat: plan.rest_fat, carbs: plan.rest_carbs };
  return t.kcal == null && t.protein == null ? null : t;
}

export function MacroSummary({ totals, target }: { totals: Totals; target?: { kcal: number | null; protein: number | null; fat: number | null; carbs: number | null } | null }) {
  const items = [
    { k: 'kcal' as const, label: 'Energia', unit: 'kcal' },
    { k: 'protein' as const, label: 'Bielkoviny', unit: 'g' },
    { k: 'fat' as const, label: 'Tuky', unit: 'g' },
    { k: 'carbs' as const, label: 'Sacharidy', unit: 'g' },
  ];
  return (
    <div className="stack-sm">
      <div className="kpis">
        {items.map((i) => {
          const tv = target?.[i.k];
          const pct = tv ? (totals[i.k] / Number(tv)) * 100 : null;
          return (
            <div key={i.k} className="stat">
              <span className="stat-value" style={{ fontSize: '1.1rem' }}>{num(totals[i.k])} <span className="small muted">{i.unit}</span></span>
              <span className="stat-label">{i.label}{tv != null ? ` / cieľ ${num(Number(tv))}` : ''}</span>
              {pct != null && <div className={`progress ${pct > 105 ? 'over' : ''}`}><span style={{ width: `${Math.min(100, pct)}%` }} /></div>}
            </div>
          );
        })}
      </div>
      {!totals.complete && (
        <div className="warn-box" title={totals.missing.join('\n')}><Icon name="alert" size={16} /> Súčet je neúplný – pri niektorých surovinách chýbajú nutričné údaje.</div>
      )}
    </div>
  );
}

export function TargetsOnly({ plan }: { plan: MealPlan }) {
  return (
    <div className="grid-2">
      {(['training', 'rest'] as const).map((t) => {
        const tg = targetsFor(plan, t);
        return (
          <Card key={t} title={DAY_TYPE_LABEL[t]}>
            {tg ? (
              <div className="kpis">
                <div className="stat"><span className="stat-value">{num(Number(tg.kcal))}</span><span className="stat-label">kcal</span></div>
                <div className="stat"><span className="stat-value">{num(Number(tg.protein))} g</span><span className="stat-label">bielkoviny</span></div>
                <div className="stat"><span className="stat-value">{num(Number(tg.fat))} g</span><span className="stat-label">tuky</span></div>
                <div className="stat"><span className="stat-value">{num(Number(tg.carbs))} g</span><span className="stat-label">sacharidy</span></div>
              </div>
            ) : <span className="muted">Nenastavené</span>}
          </Card>
        );
      })}
    </div>
  );
}

/** deň jedálnička pre daný dátum podľa dní v týždni (inak prvý deň daného typu) */
export function dayForDate(full: MealPlanFull, iso: string, isTrainingDay: boolean | null) {
  const wd = weekdayOf(iso);
  return full.days.find((d) => d.weekdays.includes(wd))
    ?? (isTrainingDay != null ? full.days.find((d) => d.day_type === (isTrainingDay ? 'training' : 'rest')) : undefined)
    ?? full.days[0];
}

export function MealPlanClientView({ full, foods }: { full: MealPlanFull; foods: Map<string, Food> }) {
  const todayDay = dayForDate(full, today(), null);
  const [dayId, setDayId] = useState(todayDay?.id ?? full.days[0]?.id ?? '');
  const [shopping, setShopping] = useState(false);
  const day = full.days.find((d) => d.id === dayId);
  const showDays = full.plan.mode !== 'targets' && full.days.length > 0;

  return (
    <div className="stack">
      {full.plan.notes && <div className="info-box pre">{full.plan.notes}</div>}
      {(full.plan.mode === 'targets' || !showDays) && <TargetsOnly plan={full.plan} />}
      {showDays && (
        <>
          <div className="row-between">
            <Tabs tabs={full.days.map((d) => ({ key: d.id, label: d.name }))} value={dayId} onChange={setDayId} />
            <Button size="sm" icon="cart" onClick={() => setShopping(true)}>Nákupný zoznam</Button>
          </div>
          {day && <DayView day={day} foods={foods} plan={full.plan} />}
          <ShoppingModal open={shopping} onClose={() => setShopping(false)} full={full} foods={foods} />
        </>
      )}
    </div>
  );
}

export function DayView({ day, foods, plan }: { day: MealPlanFull['days'][number]; foods: Map<string, Food>; plan: MealPlan }) {
  const totals = sumTotals(day.meals.map((m) => mealNutrition(m.items, foods, m.servings)));
  return (
    <div className="stack">
      <Card title={`${DAY_TYPE_LABEL[day.day_type]}${day.weekdays.length ? ' · ' + day.weekdays.map((w) => DAY_SHORT[w]).join(', ') : ''}`}>
        <MacroSummary totals={totals} target={plan.mode !== 'days' ? targetsFor(plan, day.day_type) : null} />
      </Card>
      {day.meals.map((m) => <MealView key={m.id} meal={m} foods={foods} />)}
    </div>
  );
}

export function MealView({ meal, foods }: { meal: MealPlanFull['days'][number]['meals'][number]; foods: Map<string, Food> }) {
  const [open, setOpen] = useState(false);
  const t = mealNutrition(meal.items, foods, meal.servings);
  const hasRecipe = Boolean(meal.instructions);
  return (
    <Card title={<span>{meal.time_label && <span className="muted">{meal.time_label} · </span>}{meal.name}</span>}
      actions={hasRecipe ? <Button size="sm" variant="ghost" icon="book" onClick={() => setOpen(!open)}>{open ? 'Skryť recept' : 'Recept'}</Button> : undefined}>
      <div className="small muted">{fmtMacros(t)}{meal.servings > 1 ? ` · na 1 porciu (recept na ${num(meal.servings, 1)} porcie)` : ''}{!t.complete && ' · neúplné'}</div>
      <table className="meal-items">
        <tbody>
          {meal.items.map((it) => {
            const f = foods.get(it.food_id);
            const sub = it.substitute_food_id ? foods.get(it.substitute_food_id) : null;
            return (
              <tr key={it.id}>
                <td>{f?.name ?? '?'}{sub && <div className="small muted">alebo {sub.name}{it.substitute_grams ? ` ${num(it.substitute_grams)} g` : ''}</div>}</td>
                <td className="num">{num(it.grams)} g <span className="muted small">{STATE_LABEL[it.state]}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {open && meal.instructions && <div className="pre small" style={{ marginTop: 8 }}><b>Postup:</b><br />{meal.instructions}</div>}
      {meal.note && <p className="small" style={{ marginTop: 6 }}><b>Poznámka:</b> {meal.note}</p>}
      {meal.alternative && <p className="small" style={{ marginTop: 6 }}><b>Schválená alternatíva:</b> {meal.alternative}</p>}
    </Card>
  );
}

export function ShoppingModal({ open, onClose, full, foods }: { open: boolean; onClose: () => void; full: MealPlanFull; foods: Map<string, Food> }) {
  const [from, setFrom] = useState(today());
  const [days, setDays] = useState(7);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (let i = 0; i < days; i++) {
      const d = dayForDate(full, addDays(from, i), null);
      if (d) c[d.id] = (c[d.id] ?? 0) + 1;
    }
    return c;
  }, [full, from, days]);
  const list = shoppingList(full.days, counts, foods);
  const text = list.map((l) => `${l.name} – ${num(Math.ceil(l.grams / 10) * 10)} g${l.state === 'cooked' ? ' (pripravené)' : ''}`).join('\n');
  return (
    <Modal open={open} onClose={onClose} title="Nákupný zoznam"
      footer={<Button icon="copy" onClick={() => void navigator.clipboard?.writeText(text)}>Kopírovať</Button>}>
      <div className="row" style={{ marginBottom: 10 }}>
        <label className="small">Od <input className="input input-sm" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="small">Počet dní <input className="input input-sm" type="number" min={1} max={31} value={days} onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))} style={{ width: 70 }} /></label>
      </div>
      <p className="small muted">{Object.entries(counts).map(([id, n]) => `${full.days.find((d) => d.id === id)?.name} ×${n}`).join(', ')}</p>
      {list.length === 0 ? <p className="muted">Žiadne položky.</p> : (
        <div className="stack-sm">
          {list.map((l) => {
            const key = l.food_id + l.state;
            return (
              <Checkbox key={key} checked={checked.has(key)} onChange={(v) => setChecked((s) => { const n = new Set(s); if (v) n.add(key); else n.delete(key); return n; })}
                label={<span style={{ textDecoration: checked.has(key) ? 'line-through' : undefined }}>{l.name} – <b>{num(Math.ceil(l.grams / 10) * 10)} g</b>{l.state === 'cooked' ? ' (pripravené)' : ''} <span className="muted small">{l.category}</span></span>} />
            );
          })}
        </div>
      )}
    </Modal>
  );
}

