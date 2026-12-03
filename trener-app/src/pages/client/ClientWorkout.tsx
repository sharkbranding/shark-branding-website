import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { supabase, must, safeFileName, uploadMedia } from '../../lib/supabase';
import { fetchLastPerformance, fetchWorkout, fmtSets, type LastPerf } from '../../lib/api';
import { useLoad } from '../../lib/hooks';
import { fmtDate } from '../../lib/dates';
import { parseNum } from '../../lib/format';
import type { Client, SetLog, WorkoutExercise, WorkoutLog } from '../../lib/types';
import { Button, Card, ErrorBox, Field, Icon, Input, LinkButton, Spinner, Textarea, useAction } from '../../components/ui';
import { ExerciseBlocks, ExerciseInfo } from '../../components/ClientViews';
import { Comments } from '../../components/Comments';

interface Row { reps: string; load: string }

function defaultRows(e: WorkoutExercise): Row[] {
  if (e.set_details?.length) return e.set_details.map((d) => ({ reps: (d.reps ?? '').match(/\d+/g)?.slice(-1)[0] ?? '', load: d.load != null ? String(d.load).replace('.', ',') : '' }));
  const n = e.group_rounds ?? e.sets ?? 3;
  const reps = (e.reps ?? '').match(/\d+/g);
  const r = reps ? reps[reps.length - 1] : '';
  return Array.from({ length: Math.max(1, n) }, () => ({ reps: r, load: e.load_kg != null ? String(Number(e.load_kg)).replace('.', ',') : '' }));
}

export default function ClientWorkout() {
  const { workoutId } = useParams();
  const { client } = useAuth();
  return <WorkoutLogger workoutId={workoutId!} client={client} backTo="/k/trening" />;
}

/** Zápis tréningu – používa klient aj tréner (pri osobnom tréningu). */
export function WorkoutLogger({ workoutId, client, backTo, byTrainer }: { workoutId: string; client: Client | null; backTo: string; byTrainer?: boolean }) {
  const nav = useNavigate();
  const { data, error } = useLoad(async () => {
    const w = await fetchWorkout(workoutId!);
    const log = must(await supabase.from('workout_logs').select('*, sets:set_logs(*)').eq('workout_id', workoutId!).maybeSingle()) as (WorkoutLog & { sets: SetLog[] }) | null;
    const last = await fetchLastPerformance(client!.id, w.exercises.map((e) => e.exercise_id), w.scheduled_date ?? undefined);
    const burn = log ? ((await supabase.from('calorie_burns').select('kcal').eq('workout_log_id', log.id).maybeSingle()).data as { kcal: number } | null) : null;
    return { w, log, last, burn };
  }, [workoutId, client?.id]);
  const [rows, setRows] = useState<Record<string, Row[]>>({});
  const [comment, setComment] = useState('');
  const [feeling, setFeeling] = useState<number | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [kcal, setKcal] = useState('');
  const { busy, run } = useAction();

  useEffect(() => {
    if (!data) return;
    const init: Record<string, Row[]> = {};
    for (const e of data.w.exercises) {
      const logged = data.log?.sets.filter((s) => s.workout_exercise_id === e.id).sort((a, b) => a.set_no - b.set_no) ?? [];
      init[e.id] = logged.length ? logged.map((s) => ({ reps: s.reps != null ? String(s.reps) : '', load: s.load_kg != null ? String(Number(s.load_kg)).replace('.', ',') : '' })) : defaultRows(e);
    }
    setRows(init);
    setComment(data.log?.comment ?? '');
    setFeeling(data.log?.feeling ?? null);
    setKcal(data.burn ? String(data.burn.kcal) : '');
  }, [data]);

  if (error) return <ErrorBox error={error} />;
  if (!data || !client) return <Spinner />;
  const { w, log, last } = data;

  async function save(completed: boolean) {
    const ok = await run(async () => {
      let videoPath = log?.video_path ?? null;
      if (video) videoPath = await uploadMedia(`${client!.trainer_id}/${client!.id}/videos/${safeFileName(video.name)}`, video);
      const payload = { trainer_id: client!.trainer_id, client_id: client!.id, workout_id: w.id, completed: completed || (log?.completed ?? false),
        comment: comment || null, feeling, video_path: videoPath, performed_on: log?.performed_on ?? new Date().toISOString().slice(0, 10) };
      const saved = log
        ? must(await supabase.from('workout_logs').update(payload).eq('id', log.id).select('id').single()) as { id: string }
        : must(await supabase.from('workout_logs').insert(payload).select('id').single()) as { id: string };
      must(await supabase.from('set_logs').delete().eq('log_id', saved.id).select('id'));
      const sets = w.exercises.flatMap((e) => (rows[e.id] ?? []).map((r, i) => ({ r, i, e })))
        .filter(({ r }) => r.reps !== '' || r.load !== '')
        .map(({ r, i, e }) => ({ trainer_id: client!.trainer_id, client_id: client!.id, log_id: saved.id, workout_exercise_id: e.id, exercise_id: e.exercise_id,
          exercise_name: e.exercise?.name ?? null, set_no: i + 1, reps: parseNum(r.reps), load_kg: parseNum(r.load) }));
      if (sets.length) must(await supabase.from('set_logs').insert(sets).select('id'));
      const k = parseNum(kcal);
      if (k && k > 0) {
        must(await supabase.from('calorie_burns').upsert({ trainer_id: client!.trainer_id, client_id: client!.id, workout_log_id: saved.id,
          performed_on: payload.performed_on, kcal: Math.round(k), activity: w.name }, { onConflict: 'workout_log_id' }).select('id'));
      } else if (data!.burn) {
        must(await supabase.from('calorie_burns').delete().eq('workout_log_id', saved.id).select('id'));
      }
      return true;
    }, completed ? (byTrainer ? 'Tréning zapísaný ✓' : 'Tréning označený ako splnený 💪') : 'Uložené');
    if (ok && completed) nav(backTo);
  }

  const setRow = (exId: string, i: number, patch: Partial<Row>) => setRows((s) => ({ ...s, [exId]: s[exId].map((r, j) => j === i ? { ...r, ...patch } : r) }));

  const renderExercise = (e: WorkoutExercise) => {
    const lp: LastPerf | undefined = last.get(e.exercise_id);
    return (
      <div className="stack-sm">
        <ExerciseInfo e={e} />
        {lp && <div className="last-perf">Naposledy {fmtDate(lp.date)}: {fmtSets(lp.sets)}</div>}
        <div>
          <div className="set-row small muted"><span>#</span><span>Opakovania</span><span>Kg</span><span /></div>
          {(rows[e.id] ?? []).map((r, i) => (
            <div key={i} className="set-row">
              <span className="set-no">{i + 1}</span>
              <input className="input" inputMode="numeric" aria-label={`${e.exercise?.name} séria ${i + 1} opakovania`} value={r.reps} onChange={(ev) => setRow(e.id, i, { reps: ev.target.value })} />
              <input className="input" inputMode="decimal" aria-label={`${e.exercise?.name} séria ${i + 1} kg`} value={r.load} onChange={(ev) => setRow(e.id, i, { load: ev.target.value })} />
              <button className="icon-btn" onClick={() => setRows((s) => ({ ...s, [e.id]: s[e.id].filter((_, j) => j !== i) }))} aria-label="Odstrániť sériu"><Icon name="x" size={14} /></button>
            </div>
          ))}
          <Button size="sm" variant="ghost" icon="plus" onClick={() => setRows((s) => ({ ...s, [e.id]: [...(s[e.id] ?? []), { ...(s[e.id]?.at(-1) ?? { reps: '', load: '' }) }] }))}>Séria</Button>
        </div>
        <Comments targetType="exercise" targetId={e.id} clientId={client.id} trainerId={client.trainer_id} compact />
      </div>
    );
  };

  return (
    <div className="stack">
      <div className="row"><LinkButton to={backTo} variant="ghost" icon="back" /><div><h2>{w.name}</h2><span className="small muted">{fmtDate(w.scheduled_date)} · {w.plan.name}</span></div></div>
      {log?.completed && <div className="info-box"><Icon name="check" size={15} /> Tréning je splnený. Zápis môžeš ešte upraviť.</div>}
      {w.notes && <div className="info-box pre">{w.notes}</div>}
      <ExerciseBlocks exercises={w.exercises} render={renderExercise} />
      <Card title="Ako to išlo?">
        <div className="stack">
          <div className="row">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={`scale-btn ${feeling === n ? 'active' : ''}`} style={{ width: 44 }} onClick={() => setFeeling(n)}>{['😫', '😕', '😐', '🙂', '💪'][n - 1]}</button>)}</div>
          <Field label="Spálené kalórie (kcal)" hint="Voliteľné – z hodiniek alebo trenažéra. Sčítajú sa za celý mesiac."><Input inputMode="numeric" aria-label="Spálené kalórie" placeholder="napr. 420" value={kcal} onChange={(e) => setKcal(e.target.value)} /></Field>
          <Field label={byTrainer ? 'Poznámka k tréningu (uvidí ju aj klient)' : 'Komentár pre trénera'}><Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Ako sa ti cvičilo, čo bolo ťažké…" /></Field>
          <Field label="Video techniky" hint={log?.video_path ? 'Video je už nahrané – novým súborom ho nahradíš.' : 'Uloží sa súkromne, uvidí ho iba tréner.'}>
            <input type="file" accept="video/*" capture="environment" onChange={(e) => setVideo(e.target.files?.[0] ?? null)} />
          </Field>
          <Comments targetType="workout" targetId={w.id} clientId={client.id} trainerId={client.trainer_id} compact />
        </div>
      </Card>
      <div className="sticky-actions">
        <Button onClick={() => save(false)} busy={busy}>Uložiť priebežne</Button>
        <Button variant="primary" icon="check" onClick={() => save(true)} busy={busy} className="grow">Označiť ako splnený</Button>
      </div>
    </div>
  );
}
