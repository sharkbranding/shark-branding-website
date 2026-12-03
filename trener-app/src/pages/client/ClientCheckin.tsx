import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { supabase, must, safeFileName, uploadMedia } from '../../lib/supabase';
import { useLoad } from '../../lib/hooks';
import { checkinState } from '../../lib/checkins';
import { addDays, fmtDate, today } from '../../lib/dates';
import { parseNum } from '../../lib/format';
import { MEASUREMENTS, SCALES } from '../../lib/labels';
import type { Checkin } from '../../lib/types';
import { Button, Card, Empty, Field, Input, Scale, Spinner, Textarea, useAction } from '../../components/ui';

export default function ClientCheckin() {
  const { client } = useAuth();
  const c = client!;
  const nav = useNavigate();
  const { data } = useLoad(async () => {
    const checkins = must(await supabase.from('checkins').select('*').order('period_date', { ascending: false })) as Checkin[];
    const st = checkinState(c, checkins, today());
    // splnené tréningy za obdobie
    const from = addDays(st.due ?? today(), -7 * c.checkin_every_weeks + 1);
    let planned = 0; let done = 0;
    if (c.mod_training) {
      const ws = must(await supabase.from('plan_workouts').select('id').gte('scheduled_date', from).lte('scheduled_date', st.due ?? today())) as { id: string }[];
      planned = ws.length;
      if (ws.length) done = (must(await supabase.from('workout_logs').select('id').in('workout_id', ws.map((w) => w.id)).eq('completed', true)) as unknown[]).length;
    }
    return { checkins, st, planned, done };
  }, [c.id]);
  const [v, setV] = useState<Record<string, number | null>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [done, setDone] = useState<string>('');
  const { busy, run } = useAction();

  if (!c.mod_checkins) return <Empty>Check-iny nie sú sprístupnené.</Empty>;
  if (!data) return <Spinner />;
  const on = (m: string) => c.checkin_metrics.includes(m);
  const period = data.st.due ?? today();
  const already = data.checkins.find((x) => x.period_date === period);

  async function submit() {
    const ok = await run(async () => {
      const row = {
        trainer_id: c.trainer_id, client_id: c.id, period_date: period, submitted_at: new Date().toISOString(),
        weight_kg: v.weight_kg ?? null, waist_cm: v.waist_cm ?? null, hips_cm: v.hips_cm ?? null, chest_cm: v.chest_cm ?? null, arm_cm: v.arm_cm ?? null, thigh_cm: v.thigh_cm ?? null,
        workouts_done: on('workouts') ? (done !== '' ? Number(done) : data!.done) : null, workouts_planned: on('workouts') ? data!.planned : null,
        diet_adherence: v.diet_adherence ?? null, energy: v.energy ?? null, hunger: v.hunger ?? null, sleep: v.sleep ?? null, stress: v.stress ?? null, recovery: v.recovery ?? null,
        answers, client_note: note || null,
      };
      const saved = must(await supabase.from('checkins').insert(row).select('id').single()) as { id: string };
      for (const f of photos) {
        const path = await uploadMedia(`${c.trainer_id}/${c.id}/checkins/${saved.id}/${safeFileName(f.name)}`, f);
        must(await supabase.from('checkin_photos').insert({ trainer_id: c.trainer_id, client_id: c.id, checkin_id: saved.id, path }).select('id'));
      }
      return true;
    }, 'Check-in odoslaný. Ďakujeme!');
    if (ok) nav('/k');
  }

  return (
    <div className="stack">
      <h2>Check-in {fmtDate(period)}</h2>
      {already ? (
        <Card>
          <p>{data.st.next ? <>Check-in za toto obdobie je odoslaný. Ďalší termín: <b>{fmtDate(data.st.next)}</b>.</> : 'Dnešný check-in je odoslaný. Ďalší môžeš poslať kedykoľvek.'}</p>
          {already.trainer_reply && <><b>Odpoveď trénera:</b><p className="pre">{already.trainer_reply}</p></>}
        </Card>
      ) : (
        <>
          {!data.st.due && data.st.next && <div className="info-box">Prvý check-in je naplánovaný na {fmtDate(data.st.next)}. Môžeš ho vyplniť už teraz.</div>}
          {(on('weight') || on('measurements')) && (
            <Card title="Merania">
              <div className="form-grid">
                {on('weight') && <Field label="Hmotnosť (kg)"><Input inputMode="decimal" aria-label="Hmotnosť" onChange={(e) => setV({ ...v, weight_kg: parseNum(e.target.value) })} /></Field>}
                {on('measurements') && MEASUREMENTS.map((m) => <Field key={m.key} label={`${m.label} (cm)`}><Input inputMode="decimal" onChange={(e) => setV({ ...v, [m.key]: parseNum(e.target.value) })} /></Field>)}
              </div>
            </Card>
          )}
          {on('workouts') && (
            <Card title="Tréningy">
              <Field label="Koľko tréningov si splnil/a?" hint={`Podľa záznamov ${data.done} z ${data.planned}`}>
                <Input type="number" min={0} placeholder={String(data.done)} value={done} onChange={(e) => setDone(e.target.value)} />
              </Field>
            </Card>
          )}
          {SCALES.filter((s) => on(s.metric)).length > 0 && (
            <Card title="Ako sa cítiš? (1–10)">
              <div className="stack">
                {SCALES.filter((s) => on(s.metric)).map((s) => (
                  <Field key={s.key} label={s.label} hint={s.hint}><Scale value={v[s.key] ?? null} onChange={(n) => setV({ ...v, [s.key]: n })} /></Field>
                ))}
              </div>
            </Card>
          )}
          {c.checkin_questions.length > 0 && (
            <Card title="Otázky od trénera">
              <div className="stack">{c.checkin_questions.map((q) => <Field key={q.id} label={q.text}><Textarea rows={2} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} /></Field>)}</div>
            </Card>
          )}
          {on('photos') && (
            <Card title="Fotografie">
              <input type="file" accept="image/*" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])])} />
              <p className="small muted">Spredu, z boku a zozadu. Fotky sú súkromné – vidí ich iba tvoj tréner.</p>
            </Card>
          )}
          <Card title="Poznámka"><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Čokoľvek, čo by mal tréner vedieť…" /></Card>
          <Button variant="primary" icon="send" onClick={submit} busy={busy}>Odoslať check-in</Button>
        </>
      )}
      {data.checkins.length > 0 && (
        <Card title="Predošlé check-iny">
          <div className="list">{data.checkins.map((x) => (
            <div key={x.id} className="list-item" style={{ alignItems: 'flex-start' }}>
              <div className="grow"><b>{fmtDate(x.period_date, true)}</b>{x.weight_kg != null && ` · ${x.weight_kg} kg`}
                {x.trainer_reply && <div className="small pre" style={{ marginTop: 4 }}><b>Tréner:</b> {x.trainer_reply}</div>}</div>
            </div>
          ))}</div>
        </Card>
      )}
    </div>
  );
}
