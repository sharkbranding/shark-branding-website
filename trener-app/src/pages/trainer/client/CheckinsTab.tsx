import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, must } from '../../../lib/supabase';
import { fetchCheckins } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';
import { DAY_LONG, fmtDate, timeAgo, today } from '../../../lib/dates';
import { checkinState } from '../../../lib/checkins';
import { CHECKIN_METRICS } from '../../../lib/labels';
import type { CheckinQuestion, Client } from '../../../lib/types';
import { Badge, Button, Card, Checkbox, Empty, Field, Input, Select, useAction } from '../../../components/ui';

export default function CheckinsTab({ client, onChanged }: { client: Client; onChanged: () => void }) {
  const { data } = useLoad(() => fetchCheckins(client.id), [client.id]);
  const [weekday, setWeekday] = useState(client.checkin_weekday);
  const [every, setEvery] = useState(client.checkin_every_weeks);
  const [start, setStart] = useState(client.checkin_start);
  const [metrics, setMetrics] = useState<string[]>(client.checkin_metrics);
  const [questions, setQuestions] = useState<CheckinQuestion[]>(client.checkin_questions ?? []);
  const { busy, run } = useAction();
  const st = data ? checkinState(client, data, today()) : null;

  async function save() {
    await run(async () => {
      must(await supabase.from('clients').update({
        checkin_weekday: weekday, checkin_every_weeks: every, checkin_start: start, checkin_metrics: metrics,
        checkin_questions: questions.filter((q) => q.text.trim()),
      }).eq('id', client.id).select('id'));
      onChanged();
    }, 'Nastavenie check-inu uložené');
  }
  async function remind() {
    await run(async () => {
      must(await supabase.from('messages').insert({ trainer_id: client.trainer_id, client_id: client.id, kind: 'reminder', reminder_type: 'checkin',
        body: `Ahoj ${client.full_name.split(' ')[0]}, nezabudni prosím vyplniť check-in${st?.due ? ` za ${fmtDate(st.due)}` : ''}. Ďakujem!` }).select('id'));
    }, 'Pripomienka odoslaná');
  }

  return (
    <div className="grid-2">
      <Card title="Check-iny" actions={client.mod_checkins && <Button size="sm" icon="bell" onClick={remind}>Pripomenúť</Button>}>
        {!client.mod_checkins && <div className="warn-box" style={{ marginBottom: 10 }}>Modul Check-iny nie je klientovi sprístupnený (Nastavenia).</div>}
        {st && client.mod_checkins && client.checkin_every_weeks === 0 && <p className="small muted">Nepravidelný check-in – klient ho posiela kedykoľvek.</p>}
        {st && client.mod_checkins && client.checkin_every_weeks > 0 && (
          <p className="small">
            {st.due ? (st.submitted ? <>Aktuálny check-in ({fmtDate(st.due)}) je odoslaný.</> : <Badge tone="amber">Chýba check-in za {fmtDate(st.due)} ({st.daysLate} d)</Badge>) : 'Prvý check-in ešte nenastal.'}
            {' '}Najbližší termín: <b>{fmtDate(st.next)}</b>
          </p>
        )}
        {!data ? null : data.length === 0 ? <Empty>Zatiaľ žiadne check-iny.</Empty> : (
          <div className="list">
            {data.map((c) => (
              <Link key={c.id} to={`/t/checkin/${c.id}`} className="list-item">
                <div className="grow"><div><b>{fmtDate(c.period_date, true)}</b>{c.weight_kg != null && ` · ${c.weight_kg} kg`}</div><div className="meta">odoslaný {timeAgo(c.submitted_at)}</div></div>
                {c.reviewed_at ? <Badge tone="green">Vyhodnotený</Badge> : <Badge tone="amber">Nový</Badge>}
              </Link>
            ))}
          </div>
        )}
      </Card>
      <Card title="Nastavenie check-inu" actions={<Button size="sm" variant="primary" onClick={save} busy={busy}>Uložiť</Button>}>
        <div className="stack">
          <div className="form-grid">
            <Field label="Frekvencia"><Select value={every} onChange={(e) => setEvery(Number(e.target.value))}>
              <option value={0}>nepravidelne – bez pevného dňa</option>
              <option value={1}>každý týždeň</option><option value={2}>každé 2 týždne</option><option value={4}>každé 4 týždne</option></Select></Field>
            {every > 0 && <Field label="Deň"><Select value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>{DAY_LONG.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select></Field>}
            {every > 0 && <Field label="Od"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>}
          </div>
          {every === 0 && <div className="info-box">Klient pošle check-in kedykoľvek (napr. po tréningu). Nič sa nebude zobrazovať ako oneskorené – pripomenúť ho môžeš tlačidlom Pripomenúť.</div>}
          <Field label="Sledované položky (klient vyplní iba zapnuté)">
            <div className="form-grid">
              {CHECKIN_METRICS.map((m) => (
                <Checkbox key={m.key} checked={metrics.includes(m.key)} label={m.label}
                  onChange={(v) => setMetrics((s) => v ? [...s, m.key] : s.filter((x) => x !== m.key))} />
              ))}
            </div>
          </Field>
          <Field label="Vlastné otázky">
            <div className="stack-sm">
              {questions.map((q, i) => (
                <div key={q.id} className="row">
                  <Input value={q.text} onChange={(e) => setQuestions((s) => s.map((x, j) => j === i ? { ...x, text: e.target.value } : x))} style={{ flex: 1 }} />
                  <Button size="sm" variant="ghost" icon="trash" onClick={() => setQuestions((s) => s.filter((_, j) => j !== i))} />
                </div>
              ))}
              <Button size="sm" icon="plus" onClick={() => setQuestions((s) => [...s, { id: `q${Date.now()}`, text: '' }])}>Pridať otázku</Button>
            </div>
          </Field>
        </div>
      </Card>
    </div>
  );
}
