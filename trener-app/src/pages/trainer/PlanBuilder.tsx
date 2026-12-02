import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase, must } from '../../lib/supabase';
import { fetchClient, fetchExercises, fetchLastPerformance, fetchPlanFull, fmtSets, setPlanStatus, type LastPerf, type PlanFull } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { addDays, DAY_LONG, DAY_SHORT, fmtDate, today, weekdayOf } from '../../lib/dates';
import { parseNum } from '../../lib/format';
import { GROUP_LABEL, MUSCLE_GROUPS, PLAN_STATUS_LABEL } from '../../lib/labels';
import { currentPlanWeek, groupExercises, planEndDate } from '../../lib/training';
import { addReps, roundLoad } from '../../lib/calories';
import type { Client, Exercise, IntakeForm, PlanWorkout, SetDetail, WorkoutExercise, WorkoutLog } from '../../lib/types';
import { Badge, Button, Card, Empty, ErrorBox, Field, Icon, Input, Modal, PageHeader, Select, Spinner, Textarea, useAction } from '../../components/ui';
import { IntakeAnswers } from './client/OverviewTab';

type WorkoutFull = PlanFull['workouts'][number];

export default function PlanBuilder() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { data, error, reload, setData } = useLoad(async () => {
    const full = await fetchPlanFull(id!);
    const [client, intake, logs] = full.plan.client_id ? await Promise.all([
      fetchClient(full.plan.client_id),
      supabase.from('intake_forms').select('*').eq('client_id', full.plan.client_id).maybeSingle().then((r) => r.data as IntakeForm | null),
      supabase.from('workout_logs').select('*').in('workout_id', full.workouts.map((w) => w.id)).then((r) => (r.data ?? []) as WorkoutLog[]),
    ]) : [null, null, [] as WorkoutLog[]];
    return { full, client, intake, logs };
  }, [id]);
  const { data: exercises, reload: reloadExercises } = useLoad(fetchExercises, []);
  const [week, setWeek] = useState<number | null>(null);
  const [lastPerf, setLastPerf] = useState<Map<string, LastPerf>>(new Map());
  const [picker, setPicker] = useState<{ workoutId: string; replace?: WorkoutExercise } | null>(null);
  const [copyW, setCopyW] = useState<WorkoutFull | null>(null);
  const [copyWeekOpen, setCopyWeekOpen] = useState(false);
  const [shift, setShift] = useState<{ scope: 'workout' | 'week' | 'from'; workout?: WorkoutFull } | null>(null);
  const [copyEx, setCopyEx] = useState<WorkoutExercise | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const { busy, run } = useAction();

  const plan = data?.full.plan;
  const isTemplate = plan?.is_template ?? false;
  const logsByWorkout = useMemo(() => new Map((data?.logs ?? []).map((l) => [l.workout_id!, l])), [data?.logs]);

  // úvodný týždeň: podľa ?w=, inak aktuálny / budúci
  useEffect(() => {
    if (!data || week != null) return;
    const wq = sp.get('w');
    const target = wq ? data.full.workouts.find((w) => w.id === wq) : null;
    setWeek(target?.week ?? currentPlanWeek(data.full.plan, today()) ?? 1);
  }, [data, week, sp]);

  // posledný zaznamenaný výkon klienta pre cviky v pláne
  useEffect(() => {
    if (!data?.client) return;
    const ids = data.full.workouts.flatMap((w) => w.exercises.map((e) => e.exercise_id));
    fetchLastPerformance(data.client.id, ids).then(setLastPerf).catch(() => {});
  }, [data?.client, data?.full.workouts]);

  if (error) return <ErrorBox error={error} />;
  if (!data || !plan || week == null) return <Spinner />;
  const { full, client } = data;
  const curWeek = currentPlanWeek(plan, today());
  const weekWorkouts = full.workouts.filter((w) => w.week === week)
    .sort((a, b) => (a.scheduled_date ?? '') < (b.scheduled_date ?? '') ? -1 : (a.scheduled_date ?? '') > (b.scheduled_date ?? '') ? 1 : a.weekday - b.weekday || a.position - b.position);
  const maxWeek = Math.max(plan.weeks, ...full.workouts.map((w) => w.week));

  /** lokálna úprava bez opätovného načítania */
  function patchLocal(fn: (f: PlanFull) => void) {
    const copy = structuredClone(data!.full);
    fn(copy);
    setData({ ...data!, full: copy });
  }
  async function updateExercise(e: WorkoutExercise, patch: Partial<WorkoutExercise>) {
    patchLocal((f) => { for (const w of f.workouts) for (const x of w.exercises) if (x.id === e.id) Object.assign(x, patch); });
    await run(async () => { must(await supabase.from('workout_exercises').update(patch).eq('id', e.id).select('id')); });
  }
  async function updateWorkout(w: PlanWorkout, patch: Partial<PlanWorkout>) {
    patchLocal((f) => { const x = f.workouts.find((y) => y.id === w.id); if (x) Object.assign(x, patch); });
    await run(async () => { must(await supabase.from('plan_workouts').update(patch).eq('id', w.id).select('id')); });
  }
  async function updatePlan(patch: Record<string, unknown>) {
    await run(async () => { must(await supabase.from('training_plans').update(patch).eq('id', plan!.id).select('id')); await reload(); }, 'Uložené');
  }
  async function addWorkout() {
    const used = new Set(weekWorkouts.map((w) => w.weekday));
    const wd = plan!.training_days.find((d) => !used.has(d)) ?? [0, 1, 2, 3, 4, 5, 6].find((d) => !used.has(d)) ?? 0;
    await run(async () => {
      must(await supabase.from('plan_workouts').insert({
        trainer_id: plan!.trainer_id, plan_id: plan!.id, week, weekday: wd, position: weekWorkouts.length,
        name: `Tréning ${String.fromCharCode(65 + weekWorkouts.length)}`,
        scheduled_date: plan!.start_date ? addDays(plan!.start_date, (week! - 1) * 7 + ((wd - weekdayOf(plan!.start_date) + 7) % 7)) : null,
      }).select('id'));
      await reload();
    });
  }
  async function deleteWorkout(w: WorkoutFull) {
    if (!confirm(`Vymazať tréning „${w.name}“?`)) return;
    await run(async () => { must(await supabase.from('plan_workouts').delete().eq('id', w.id).select('id')); await reload(); }, 'Tréning vymazaný');
  }
  async function addExercise(workoutId: string, ex: Exercise) {
    const w = full.workouts.find((x) => x.id === workoutId)!;
    await run(async () => {
      must(await supabase.from('workout_exercises').insert({
        trainer_id: plan!.trainer_id, workout_id: workoutId, exercise_id: ex.id,
        position: Math.max(-1, ...w.exercises.map((e) => e.position)) + 1, sets: 3, reps: '10', rest_sec: 90,
      }).select('id'));
      await reload();
    });
  }
  async function replaceExercise(e: WorkoutExercise, ex: Exercise) {
    await run(async () => { must(await supabase.from('workout_exercises').update({ exercise_id: ex.id }).eq('id', e.id).select('id')); await reload(); });
  }
  async function deleteExercise(e: WorkoutExercise) {
    await run(async () => { must(await supabase.from('workout_exercises').delete().eq('id', e.id).select('id')); await reload(); });
  }
  async function moveExercise(w: WorkoutFull, e: WorkoutExercise, dir: -1 | 1) {
    const list = [...w.exercises].sort((a, b) => a.position - b.position);
    const i = list.findIndex((x) => x.id === e.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const other = list[j];
    await run(async () => {
      must(await supabase.from('workout_exercises').update({ position: other.position }).eq('id', e.id).select('id'));
      must(await supabase.from('workout_exercises').update({ position: e.position === other.position ? e.position + dir : e.position }).eq('id', other.id).select('id'));
      await reload();
    });
  }
  async function togglePublish() {
    await run(async () => { await setPlanStatus('training_plans', plan!.id, plan!.status === 'published' ? 'draft' : 'published'); await reload(); },
      plan!.status === 'published' ? 'Plán je skrytý (koncept)' : 'Plán zverejnený klientovi');
  }
  async function saveAsTemplate() {
    const nid = await run(async () => must(await supabase.rpc('copy_training_plan', { p_src: plan!.id, p_client: null, p_start: null, p_name: `${plan!.name} (šablóna)` })) as string, 'Uložené medzi šablóny');
    if (nid) nav(`/t/plan/${nid}`);
  }

  return (
    <div>
      <PageHeader back={client ? `/t/klienti/${client.id}/treningy` : '/t/kniznica/sablony'}
        title={plan.name}
        subtitle={<span className="row">
          {isTemplate ? <Badge tone="blue">Šablóna</Badge> : <Badge tone={plan.status === 'published' ? 'green' : 'amber'}>{PLAN_STATUS_LABEL[plan.status]}</Badge>}
          {client && <Link to={`/t/klienti/${client.id}`}>{client.full_name}</Link>}
          {plan.start_date && <span className="muted">{fmtDate(plan.start_date)} – {fmtDate(planEndDate(plan))}</span>}
        </span>}
        actions={<>
          <Button icon="settings" onClick={() => setSettingsOpen(true)}>Nastavenia plánu</Button>
          {!isTemplate && <Button icon="eye" onClick={() => nav(`/t/plan/${plan.id}/nahlad`)}>Náhľad klienta</Button>}
          {!isTemplate && <Button icon="book" onClick={saveAsTemplate}>Uložiť ako šablónu</Button>}
          {!isTemplate && <Button variant={plan.status === 'published' ? 'secondary' : 'primary'} icon={plan.status === 'published' ? 'eye' : 'send'} onClick={togglePublish} busy={busy}>
            {plan.status === 'published' ? 'Skryť pred klientom' : 'Zverejniť'}</Button>}
        </>} />

      <div className="builder">
        <div>
          <div className="row-between">
            <div className="week-bar">
              {Array.from({ length: maxWeek }, (_, i) => i + 1).map((n) => (
                <button key={n} className={`week-pill ${n === week ? 'active' : ''} ${n === curWeek ? 'current' : ''}`} onClick={() => setWeek(n)}
                  title={n === curWeek ? 'Aktuálny týždeň' : undefined}>
                  {n}. týždeň{plan.start_date ? ` · ${fmtDate(addDays(plan.start_date, (n - 1) * 7)).slice(3)}` : ''}
                </button>
              ))}
              <button className="week-pill" onClick={() => updatePlan({ weeks: maxWeek + 1 })}>+ týždeň</button>
            </div>
          </div>
          <div className="row" style={{ marginBottom: 12 }}>
            <Button size="sm" icon="plus" onClick={addWorkout}>Pridať tréningový deň</Button>
            <Button size="sm" icon="copy" onClick={() => setCopyWeekOpen(true)}>Kopírovať týždeň</Button>
            <Button size="sm" icon="up" onClick={() => setProgressOpen(true)}>Progresia</Button>
            {!isTemplate && <Button size="sm" icon="move" onClick={() => setShift({ scope: 'week' })}>Presunúť týždeň</Button>}
            {curWeek && week > curWeek && <Badge tone="blue">Budúci týždeň</Badge>}
            {curWeek === week && <Badge tone="amber">Aktuálny týždeň</Badge>}
          </div>

          {weekWorkouts.length === 0 && <Card><Empty action={<Button icon="plus" onClick={addWorkout}>Pridať tréningový deň</Button>}>V tomto týždni nie sú tréningy.</Empty></Card>}

          {weekWorkouts.map((w) => {
            const log = logsByWorkout.get(w.id);
            return (
              <Card key={w.id} className={`workout-card ${log ? 'locked' : ''}`}
                title={<span className="row">
                  <input className="input input-sm" style={{ fontWeight: 650, width: 200 }} defaultValue={w.name} key={w.id + w.name}
                    onBlur={(e) => e.target.value !== w.name && updateWorkout(w, { name: e.target.value })} disabled={!!log} />
                  {isTemplate ? (
                    <select className="input input-sm" style={{ width: 120 }} value={w.weekday} onChange={(e) => updateWorkout(w, { weekday: Number(e.target.value) })}>
                      {DAY_LONG.map((d, i) => <option key={d} value={i}>{d}</option>)}
                    </select>
                  ) : (
                    <input type="date" className="input input-sm" style={{ width: 150 }} value={w.scheduled_date ?? ''} disabled={!!log}
                      onChange={(e) => e.target.value && updateWorkout(w, { scheduled_date: e.target.value, weekday: weekdayOf(e.target.value) })} />
                  )}
                  {w.scheduled_date && <span className="small muted">{DAY_SHORT[weekdayOf(w.scheduled_date)]}</span>}
                  {log && <Link to={`/t/zaznam/${log.id}`}><Badge tone="green">Odcvičené {fmtDate(log.performed_on)}</Badge></Link>}
                </span>}
                actions={<>
                  <Button size="sm" variant="ghost" icon="copy" onClick={() => setCopyW(w)} title="Kopírovať deň" />
                  {!isTemplate && <Button size="sm" variant={log ? 'ghost' : 'secondary'} icon="check" onClick={() => nav(`/t/zapis/${w.id}`)}>{log ? 'Upraviť zápis' : 'Zapísať výsledky'}</Button>}
                  {!isTemplate && !log && <Button size="sm" variant="ghost" icon="move" onClick={() => setShift({ scope: 'workout', workout: w })} title="Presunúť" />}
                  {!log && <Button size="sm" variant="ghost" icon="trash" onClick={() => deleteWorkout(w)} title="Vymazať deň" />}
                </>}>
                {log ? (
                  <div className="stack-sm">
                    <div className="info-box">Tréning je odcvičený – pôvodné zadanie a výsledky sú uložené v <Link to={`/t/zaznam/${log.id}`}>zázname</Link>. Upravovať môžete budúce tréningy.</div>
                    {w.exercises.map((e) => <div key={e.id} className="small">• <b>{e.exercise?.name}</b> – {e.sets} × {e.reps}{e.load_kg != null ? ` · ${Number(e.load_kg)} kg` : ''}</div>)}
                  </div>
                ) : (
                  <>
                    <Textarea rows={1} placeholder="Poznámka k tréningu (rozcvička, pokyny…)" defaultValue={w.notes ?? ''} key={'n' + w.id}
                      onBlur={(e) => e.target.value !== (w.notes ?? '') && updateWorkout(w, { notes: e.target.value || null })} />
                    <div style={{ marginTop: 8 }}>
                      {groupExercises(w.exercises).map((b, bi) => (
                        <div key={bi} className={`ex-block ${b.type}`}>
                          {b.type !== 'single' && (
                            <div className="row ex-block-label">{GROUP_LABEL[b.type]} {b.key}
                              {b.type === 'circuit' && <label className="small" style={{ textTransform: 'none', fontWeight: 500 }}>kolá
                                <input className="input input-sm" style={{ width: 60, marginLeft: 4 }} type="number" min={1} defaultValue={b.items[0].group_rounds ?? ''}
                                  onBlur={(e) => { const v = parseNum(e.target.value); for (const x of b.items) void updateExercise(x, { group_rounds: v }); }} /></label>}
                            </div>
                          )}
                          {b.items.map((e) => (
                            <ExerciseEditor key={e.id} e={e} exercises={exercises ?? []} last={lastPerf.get(e.exercise_id)}
                              onChange={(p) => updateExercise(e, p)} onDelete={() => deleteExercise(e)} onReplace={() => setPicker({ workoutId: w.id, replace: e })}
                              onUp={() => moveExercise(w, e, -1)} onDown={() => moveExercise(w, e, 1)} onCopy={() => setCopyEx(e)} />
                          ))}
                        </div>
                      ))}
                    </div>
                    <Button size="sm" icon="plus" onClick={() => setPicker({ workoutId: w.id })}>Pridať cvik</Button>
                  </>
                )}
              </Card>
            );
          })}
        </div>

        <aside className="side-panel">
          {client ? (
            <>
              <Card title="Klient">
                <div className="stack-sm small">
                  {client.goal && <div><span className="muted">Cieľ:</span> {client.goal}</div>}
                  {client.experience && <div><span className="muted">Skúsenosti:</span> {client.experience}</div>}
                  {client.availability && <div><span className="muted">Čas:</span> {client.availability}</div>}
                  {client.equipment && <div><span className="muted">Vybavenie:</span> {client.equipment}</div>}
                  {client.limitations && <div className="warn-box"><Icon name="alert" size={14} /> {client.limitations}</div>}
                </div>
              </Card>
              <Card title="Vstupný dotazník"><IntakeAnswers intake={data.intake} /></Card>
            </>
          ) : <Card title="Šablóna"><p className="small muted">Priradením šablóny klientovi vznikne samostatná kópia. Úpravy šablóny neovplyvnia už priradené plány.</p></Card>}
        </aside>
      </div>

      <ExercisePicker open={!!picker} onClose={() => setPicker(null)} exercises={exercises ?? []} onCreated={reloadExercises}
        onPick={(ex) => { if (picker?.replace) void replaceExercise(picker.replace, ex); else if (picker) void addExercise(picker.workoutId, ex); setPicker(null); }} />
      <CopyWorkoutModal workout={copyW} maxWeek={maxWeek} onClose={() => setCopyW(null)}
        onCopy={async (wk, wd) => { await run(async () => { must(await supabase.rpc('copy_workout', { p_src: copyW!.id, p_target_plan: plan.id, p_week: wk, p_weekday: wd })); await reload(); setWeek(wk); }, 'Deň skopírovaný'); setCopyW(null); }} />
      <CopyWeekModal open={copyWeekOpen} from={week} maxWeek={maxWeek} onClose={() => setCopyWeekOpen(false)}
        onCopy={async (to) => { await run(async () => { must(await supabase.rpc('copy_week', { p_plan: plan.id, p_from_week: week, p_to_week: to })); await reload(); setWeek(to); }, 'Týždeň skopírovaný'); setCopyWeekOpen(false); }} />
      <ShiftModal state={shift} week={week} onClose={() => setShift(null)}
        onShift={async (days, scope) => {
          const r = await run(async () => must(await supabase.rpc('shift_workouts', {
            p_plan: plan.id, p_days: days, p_week: scope === 'week' ? week : null, p_workout: scope === 'workout' ? shift?.workout?.id ?? null : null, p_from_week: scope === 'from' ? week : null,
          })) as number);
          if (r != null) { await reload(); alert(`Presunuté tréningy: ${r}. Odcvičené tréningy sa nepresúvajú.`); }
          setShift(null);
        }} />
      <CopyExerciseModal ex={copyEx} workouts={full.workouts.filter((w) => !logsByWorkout.has(w.id))} onClose={() => setCopyEx(null)}
        onCopy={async (targetId) => {
          const src = copyEx!;
          const target = full.workouts.find((w) => w.id === targetId)!;
          const { id: _i, exercise: _e, substitute: _s, ...rest } = src; void _i; void _e; void _s;
          await run(async () => { must(await supabase.from('workout_exercises').insert({ ...rest, trainer_id: plan.trainer_id, workout_id: targetId, position: Math.max(-1, ...target.exercises.map((x) => x.position)) + 1 }).select('id')); await reload(); }, 'Cvik skopírovaný');
          setCopyEx(null);
        }} />
      <ProgressionModal open={progressOpen} week={week} hasClient={!!client} onClose={() => setProgressOpen(false)}
        onApply={async (o) => {
          const targets = full.workouts.filter((w) => !logsByWorkout.has(w.id) && (o.scope === 'week' ? w.week === week : w.week >= week));
          const updates: { id: string; patch: Partial<WorkoutExercise> }[] = [];
          for (const w of targets) {
            for (const e of w.exercises) {
              const patch: Partial<WorkoutExercise> = {};
              const base = o.fromLast ? (Math.max(0, ...(lastPerf.get(e.exercise_id)?.sets.map((x) => Number(x.load_kg ?? 0)) ?? [])) || (e.load_kg != null ? Number(e.load_kg) : null)) : (e.load_kg != null ? Number(e.load_kg) : null);
              if (base != null && (o.addKg || o.pct || o.fromLast)) {
                const nl = roundLoad(base * (1 + o.pct / 100) + o.addKg);
                if (nl !== Number(e.load_kg)) patch.load_kg = nl;
              }
              if (o.addReps) { const nr = addReps(e.reps, o.addReps); if (nr !== e.reps) patch.reps = nr; }
              if (e.set_details?.length && (o.addKg || o.pct || o.addReps)) {
                patch.set_details = e.set_details.map((d) => ({
                  reps: o.addReps ? addReps(d.reps, o.addReps) : d.reps,
                  load: d.load != null ? roundLoad(d.load * (1 + o.pct / 100) + o.addKg) : d.load,
                }));
              }
              if (o.addSets && e.sets) patch.sets = Math.max(1, e.sets + o.addSets);
              if (Object.keys(patch).length) updates.push({ id: e.id, patch });
            }
          }
          const ok = await run(async () => {
            for (const u of updates) must(await supabase.from('workout_exercises').update(u.patch).eq('id', u.id).select('id'));
            await reload();
            return true;
          }, `Upravené cviky: ${updates.length}`);
          if (ok) setProgressOpen(false);
        }} />
      <PlanSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} plan={plan} client={client}
        onSave={async (p) => {
          if (p.start_date && p.start_date !== plan.start_date) {
            await run(async () => { must(await supabase.rpc('reschedule_plan', { p_plan: plan.id, p_start: p.start_date })); });
          }
          const { start_date: _sd, ...rest } = p; void _sd;
          await updatePlan(rest);
          setSettingsOpen(false);
        }} />
    </div>
  );
}

// ---------------------------------------------------------------------------
function ExerciseEditor({ e, exercises, last, onChange, onDelete, onReplace, onUp, onDown, onCopy }: {
  e: WorkoutExercise; exercises: Exercise[]; last?: LastPerf; onChange: (p: Partial<WorkoutExercise>) => void;
  onDelete: () => void; onReplace: () => void; onUp: () => void; onDown: () => void; onCopy: () => void;
}) {
  const [more, setMore] = useState(false);
  const num = (k: keyof WorkoutExercise, label: string, step = '1') => (
    <Field label={label}>
      <input className="input input-sm" inputMode="decimal" step={step} defaultValue={(e[k] as number | null) ?? ''} key={`${e.id}-${k}-${e[k]}`}
        onBlur={(ev) => { const v = parseNum(ev.target.value); if (v !== (e[k] == null ? null : Number(e[k]))) onChange({ [k]: v } as Partial<WorkoutExercise>); }} />
    </Field>
  );
  const txt = (k: keyof WorkoutExercise, label: string, placeholder?: string) => (
    <Field label={label}>
      <input className="input input-sm" defaultValue={(e[k] as string | null) ?? ''} placeholder={placeholder} key={`${e.id}-${k}-${e[k]}`}
        onBlur={(ev) => { const v = ev.target.value.trim() || null; if (v !== (e[k] ?? null)) onChange({ [k]: v } as Partial<WorkoutExercise>); }} />
    </Field>
  );
  return (
    <div className="ex-row">
      <div className="ex-row-head">
        <span className="ex-name grow">{e.exercise?.name}</span>
        <span className="small muted hide-mobile">{e.exercise?.muscle_group}</span>
        <button className="icon-btn" onClick={onUp} title="Vyššie"><Icon name="up" size={15} /></button>
        <button className="icon-btn" onClick={onDown} title="Nižšie"><Icon name="down" size={15} /></button>
        <button className="icon-btn" onClick={onReplace} title="Zmeniť cvik"><Icon name="edit" size={15} /></button>
        <button className="icon-btn" onClick={onCopy} title="Kopírovať cvik"><Icon name="copy" size={15} /></button>
        <button className="icon-btn danger" onClick={onDelete} title="Odstrániť"><Icon name="trash" size={15} /></button>
      </div>
      <div className="ex-grid">
        {num('sets', 'Série')}
        {txt('reps', 'Opakovania', '8-10')}
        {num('load_kg', 'Záťaž kg', '0.5')}
        {num('rest_sec', 'Pauza s')}
        {txt('tempo', 'Tempo', '3-1-1-0')}
        {num('rpe', 'RPE', '0.5')}
        {num('rir', 'RIR', '0.5')}
        <Field label="Skupina">
          <select className="input input-sm" value={e.group_type} onChange={(ev) => onChange({ group_type: ev.target.value as WorkoutExercise['group_type'], group_key: ev.target.value === 'single' ? null : (e.group_key ?? 'A') })}>
            <option value="single">—</option><option value="superset">Superséria</option><option value="circuit">Okruh</option>
          </select>
        </Field>
      </div>
      <SetDetailsEditor e={e} onChange={onChange} />
      {last && (
        <div className="last-perf">
          <b>Naposledy {fmtDate(last.date)}:</b> {fmtSets(last.sets)}{last.comment ? <> · <i>„{last.comment}"</i></> : null}
        </div>
      )}
      <button className="btn btn-ghost btn-sm" onClick={() => setMore(!more)} style={{ marginTop: 4 }}>{more ? 'Menej' : 'Technika, video, náhrada…'}</button>
      {more && (
        <div className="form-grid" style={{ marginTop: 6 }}>
          {e.group_type !== 'single' && txt('group_key', 'Označenie skupiny', 'A')}
          {txt('load_note', 'Záťaž – poznámka', 'napr. 70 % 1RM')}
          {txt('video_url', 'Ukážkové video (URL)', e.exercise?.video_url ?? 'https://youtube.com/…')}
          <Field label="Náhradný cvik">
            <select className="input input-sm" value={e.substitute_exercise_id ?? ''} onChange={(ev) => onChange({ substitute_exercise_id: ev.target.value || null })}>
              <option value="">—</option>
              {exercises.filter((x) => x.id !== e.exercise_id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Pokyny k technike" className="span-all">
            <textarea className="input input-sm" rows={2} defaultValue={e.notes ?? ''} placeholder={e.exercise?.instructions ?? ''} key={`${e.id}-notes`}
              onBlur={(ev) => ev.target.value !== (e.notes ?? '') && onChange({ notes: ev.target.value || null })} />
          </Field>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
export function ExercisePicker({ open, onClose, exercises, onPick, onCreated }: { open: boolean; onClose: () => void; exercises: Exercise[]; onPick: (e: Exercise) => void; onCreated: () => void }) {
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState('');
  const [equip, setEquip] = useState('');
  const [creating, setCreating] = useState(false);
  const { run } = useAction();
  const equipList = [...new Set(exercises.map((e) => e.equipment))].sort((a, b) => a.localeCompare(b, 'sk'));
  const list = exercises.filter((e) => (!muscle || e.muscle_group === muscle) && (!equip || e.equipment === equip) && (!q || e.name.toLowerCase().includes(q.toLowerCase())));
  async function quickCreate() {
    if (!q.trim()) return;
    const { data: u } = await supabase.auth.getUser();
    const ex = await run(async () => must(await supabase.from('exercises').insert({ trainer_id: u.user!.id, name: q.trim(), muscle_group: muscle || 'iné', equipment: equip || 'vlastná váha' }).select('*').single()) as Exercise, 'Cvik pridaný do knižnice');
    if (ex) { onCreated(); onPick(ex); }
    setCreating(false);
  }
  return (
    <Modal open={open} onClose={onClose} title="Vybrať cvik" wide>
      <div className="form-grid" style={{ marginBottom: 10 }}>
        <Input autoFocus placeholder="Hľadať cvik…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={muscle} onChange={(e) => setMuscle(e.target.value)}><option value="">Všetky partie</option>{MUSCLE_GROUPS.map((m) => <option key={m}>{m}</option>)}</Select>
        <Select value={equip} onChange={(e) => setEquip(e.target.value)}><option value="">Všetko vybavenie</option>{equipList.map((m) => <option key={m}>{m}</option>)}</Select>
      </div>
      <div className="list" style={{ maxHeight: 420, overflowY: 'auto' }}>
        {list.map((e) => (
          <button key={e.id} className="list-item" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--border)', textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={() => onPick(e)}>
            <div className="grow"><b>{e.name}</b><div className="meta">{e.muscle_group} · {e.equipment}{e.trainer_id ? ' · vlastný' : ''}</div></div>
            {e.video_url && <Icon name="video" size={15} />}
          </button>
        ))}
        {list.length === 0 && <Empty action={q && <Button icon="plus" onClick={quickCreate} busy={creating}>Pridať „{q}“ do knižnice</Button>}>Nič sa nenašlo.</Empty>}
      </div>
    </Modal>
  );
}

function CopyWorkoutModal({ workout, maxWeek, onClose, onCopy }: { workout: WorkoutFull | null; maxWeek: number; onClose: () => void; onCopy: (week: number, weekday: number) => void }) {
  const [wk, setWk] = useState(1);
  const [wd, setWd] = useState(0);
  useEffect(() => { if (workout) { setWk(Math.min(workout.week + 1, maxWeek + 1)); setWd(workout.weekday); } }, [workout, maxWeek]);
  return (
    <Modal open={!!workout} onClose={onClose} title={`Kopírovať „${workout?.name ?? ''}“`}
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={() => onCopy(wk, wd)}>Kopírovať</Button></>}>
      <div className="form-grid">
        <Field label="Do týždňa"><Select value={wk} onChange={(e) => setWk(Number(e.target.value))}>{Array.from({ length: maxWeek + 1 }, (_, i) => <option key={i} value={i + 1}>{i + 1}. týždeň{i + 1 > maxWeek ? ' (nový)' : ''}</option>)}</Select></Field>
        <Field label="Deň"><Select value={wd} onChange={(e) => setWd(Number(e.target.value))}>{DAY_LONG.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select></Field>
      </div>
    </Modal>
  );
}

function CopyWeekModal({ open, from, maxWeek, onClose, onCopy }: { open: boolean; from: number; maxWeek: number; onClose: () => void; onCopy: (to: number) => void }) {
  const [to, setTo] = useState(from + 1);
  useEffect(() => { if (open) setTo(from + 1); }, [open, from]);
  return (
    <Modal open={open} onClose={onClose} title={`Kopírovať ${from}. týždeň`}
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={() => onCopy(to)}>Kopírovať</Button></>}>
      <Field label="Cieľový týždeň" hint="Tréningy sa pridajú k existujúcim v cieľovom týždni.">
        <Select value={to} onChange={(e) => setTo(Number(e.target.value))}>
          {Array.from({ length: maxWeek + 1 }, (_, i) => i + 1).filter((n) => n !== from).map((n) => <option key={n} value={n}>{n}. týždeň{n > maxWeek ? ' (nový)' : ''}</option>)}
        </Select>
      </Field>
    </Modal>
  );
}

function ShiftModal({ state, week, onClose, onShift }: { state: { scope: 'workout' | 'week' | 'from'; workout?: WorkoutFull } | null; week: number; onClose: () => void; onShift: (days: number, scope: 'workout' | 'week' | 'from') => void }) {
  const [days, setDays] = useState('7');
  const [scope, setScope] = useState<'workout' | 'week' | 'from'>('week');
  useEffect(() => { if (state) { setScope(state.scope); setDays(state.scope === 'workout' ? '1' : '7'); } }, [state]);
  return (
    <Modal open={!!state} onClose={onClose} title="Presunúť tréningy"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={() => onShift(Number(days) || 0, scope)}>Presunúť</Button></>}>
      <div className="stack">
        <p className="small muted">Napríklad keď klient odcestuje. Odcvičené tréningy ostanú na pôvodnom mieste aj so zadaním a výsledkami.</p>
        <Field label="Čo presunúť">
          <Select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
            {state?.workout && <option value="workout">Iba tréning „{state.workout.name}“</option>}
            <option value="week">Celý {week}. týždeň</option>
            <option value="from">Všetko od {week}. týždňa ďalej</option>
          </Select>
        </Field>
        <Field label="O koľko dní" hint="Záporné číslo = skôr"><Input type="number" value={days} onChange={(e) => setDays(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function CopyExerciseModal({ ex, workouts, onClose, onCopy }: { ex: WorkoutExercise | null; workouts: WorkoutFull[]; onClose: () => void; onCopy: (workoutId: string) => void }) {
  const [target, setTarget] = useState('');
  useEffect(() => { if (ex) setTarget(ex.workout_id); }, [ex]);
  return (
    <Modal open={!!ex} onClose={onClose} title={`Kopírovať cvik ${ex?.exercise?.name ?? ''}`}
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={() => onCopy(target)}>Kopírovať</Button></>}>
      <Field label="Do tréningu">
        <Select value={target} onChange={(e) => setTarget(e.target.value)}>
          {workouts.map((w) => <option key={w.id} value={w.id}>{w.week}. týž. · {w.name}{w.scheduled_date ? ` (${fmtDate(w.scheduled_date)})` : ''}</option>)}
        </Select>
      </Field>
    </Modal>
  );
}

function PlanSettingsModal({ open, onClose, plan, client, onSave }: { open: boolean; onClose: () => void; plan: PlanFull['plan']; client: Client | null; onSave: (p: Record<string, unknown> & { start_date?: string | null }) => void }) {
  const [name, setName] = useState(plan.name);
  const [desc, setDesc] = useState(plan.description ?? '');
  const [weeks, setWeeks] = useState(String(plan.weeks));
  const [start, setStart] = useState(plan.start_date ?? '');
  const [days, setDays] = useState<number[]>(plan.training_days);
  useEffect(() => { if (open) { setName(plan.name); setDesc(plan.description ?? ''); setWeeks(String(plan.weeks)); setStart(plan.start_date ?? ''); setDays(plan.training_days); } }, [open, plan]);
  return (
    <Modal open={open} onClose={onClose} title="Nastavenia plánu"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={() => onSave({ name, description: desc || null, weeks: Number(weeks) || plan.weeks, training_days: [...days].sort(), start_date: client ? start || null : null })}>Uložiť</Button></>}>
      <div className="form-grid">
        <Field label="Názov" className="span-all"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Popis / pokyny pre klienta" className="span-all"><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <Field label="Trvanie (týždne)"><Input type="number" min={1} max={52} value={weeks} onChange={(e) => setWeeks(e.target.value)} /></Field>
        {client && <Field label="Začiatok" hint="Zmena prepočíta dátumy neodcvičených tréningov"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>}
        <Field label="Tréningové dni" className="span-all">
          <div className="row">{DAY_SHORT.map((d, i) => <button type="button" key={d} className={`btn btn-sm ${days.includes(i) ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setDays((s) => s.includes(i) ? s.filter((x) => x !== i) : [...s, i])}>{d}</button>)}</div>
        </Field>
      </div>
    </Modal>
  );
}

type ProgressOptions = { scope: 'week' | 'from'; addKg: number; pct: number; addReps: number; addSets: number; fromLast: boolean };

function ProgressionModal({ open, week, hasClient, onClose, onApply }: { open: boolean; week: number; hasClient: boolean; onClose: () => void; onApply: (o: ProgressOptions) => void }) {
  const [scope, setScope] = useState<'week' | 'from'>('week');
  const [addKg, setAddKg] = useState('2,5');
  const [pct, setPct] = useState('');
  const [reps, setReps] = useState('');
  const [sets, setSets] = useState('');
  const [fromLast, setFromLast] = useState(false);
  useEffect(() => { if (open) { setScope('week'); setAddKg('2,5'); setPct(''); setReps(''); setSets(''); setFromLast(false); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Progresia záťaže"
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" onClick={() => onApply({ scope, addKg: parseNum(addKg) ?? 0, pct: parseNum(pct) ?? 0, addReps: Math.round(parseNum(reps) ?? 0), addSets: Math.round(parseNum(sets) ?? 0), fromLast })}>Použiť</Button></>}>
      <div className="stack">
        <p className="small muted">Hromadne upraví váhy, opakovania alebo série. Odcvičené tréningy sa nemenia. Jednotlivé cviky môžeš potom doladiť ručne.</p>
        <Field label="Kde">
          <Select value={scope} onChange={(e) => setScope(e.target.value as 'week' | 'from')}>
            <option value="week">Iba {week}. týždeň</option>
            <option value="from">{week}. týždeň a všetky ďalšie</option>
          </Select>
        </Field>
        {hasClient && (
          <label className="check"><input type="checkbox" checked={fromLast} onChange={(e) => setFromLast(e.target.checked)} />
            <span>Vychádzať z posledného výkonu klienta <span className="muted small">(najvyššia zapísaná váha pri cviku)</span></span></label>
        )}
        <div className="form-grid">
          <Field label="Pridať k váhe (kg)" hint="napr. 2,5 alebo −5"><Input inputMode="decimal" value={addKg} onChange={(e) => setAddKg(e.target.value)} /></Field>
          <Field label="Zmeniť váhu o (%)" hint="napr. 5"><Input inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /></Field>
          <Field label="Pridať opakovania" hint="8–10 → 9–11"><Input inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} /></Field>
          <Field label="Pridať série"><Input inputMode="numeric" value={sets} onChange={(e) => setSets(e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}

/** Rôzna záťaž / opakovania v jednotlivých sériách */
function SetDetailsEditor({ e, onChange }: { e: WorkoutExercise; onChange: (p: Partial<WorkoutExercise>) => void }) {
  const [rows, setRows] = useState<SetDetail[] | null>(e.set_details ?? null);
  useEffect(() => { setRows(e.set_details ?? null); }, [e.set_details]);
  const commit = (r: SetDetail[] | null) => onChange(r ? { set_details: r, sets: r.length, load_kg: r[0]?.load ?? null, reps: r[0]?.reps ?? e.reps } : { set_details: null });
  if (!rows) {
    return (
      <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => {
        const n = Math.max(1, e.sets ?? 3);
        const r = Array.from({ length: n }, () => ({ reps: e.reps, load: e.load_kg != null ? Number(e.load_kg) : null }));
        setRows(r); commit(r);
      }}>+ Rôzna váha v sériách</button>
    );
  }
  const set = (i: number, patch: Partial<SetDetail>) => setRows((r) => r!.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="set-details">
      <div className="row-between small"><b>Série podrobne</b>
        <button className="btn btn-ghost btn-sm" onClick={() => { setRows(null); commit(null); }}>Rovnaké série</button></div>
      {rows.map((r, i) => (
        <div key={i} className="sd-row">
          <span className="sd-no">{i + 1}.</span>
          <label className="sd-field"><input className="input input-sm" inputMode="decimal" aria-label={`Séria ${i + 1} kg`} value={r.load ?? ''}
            onChange={(ev) => set(i, { load: parseNum(ev.target.value) })} onBlur={() => commit(rows)} /><span>kg</span></label>
          <label className="sd-field"><input className="input input-sm" aria-label={`Séria ${i + 1} opakovania`} value={r.reps ?? ''}
            onChange={(ev) => set(i, { reps: ev.target.value || null })} onBlur={() => commit(rows)} /><span>opak.</span></label>
          <button className="icon-btn danger" aria-label="Odstrániť sériu" onClick={() => { const n = rows.filter((_, j) => j !== i); setRows(n.length ? n : null); commit(n.length ? n : null); }}><Icon name="x" size={14} /></button>
        </div>
      ))}
      <button className="btn btn-ghost btn-sm" onClick={() => { const n = [...rows, { ...rows[rows.length - 1] }]; setRows(n); commit(n); }}>+ séria</button>
    </div>
  );
}
