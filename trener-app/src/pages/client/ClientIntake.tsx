import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, must } from '../../lib/supabase';
import { useLoad } from '../../lib/hooks';
import { INTAKE_QUESTIONS } from '../../lib/labels';
import type { IntakeForm } from '../../lib/types';
import { Button, Card, Empty, Field, Spinner, Textarea, useAction } from '../../components/ui';

export default function ClientIntake() {
  const nav = useNavigate();
  const { data } = useLoad(async () => must(await supabase.from('intake_forms').select('*').maybeSingle()) as IntakeForm | null, []);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const { busy, run } = useAction();
  useEffect(() => { if (data) setAnswers(data.answers ?? {}); }, [data]);
  if (data === undefined) return <Spinner />;
  if (!data) return <Empty>Dotazník nie je k dispozícii.</Empty>;
  if (data.status === 'submitted') return <Empty>Dotazník je odoslaný. Ďakujeme!</Empty>;
  async function submit() {
    const ok = await run(async () => { must(await supabase.rpc('submit_intake', { p_answers: answers })); return true; }, 'Dotazník odoslaný');
    if (ok) nav('/k');
  }
  return (
    <div className="stack">
      <h2>Vstupný dotazník</h2>
      <p className="muted">Odpovede uvidí iba tvoj tréner a pomôžu mu pripraviť plán na mieru.</p>
      <Card>
        <div className="stack">
          {INTAKE_QUESTIONS.map((q) => (
            <Field key={q.key} label={q.label}><Textarea rows={2} value={answers[q.key] ?? ''} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} /></Field>
          ))}
        </div>
      </Card>
      <Button variant="primary" onClick={submit} busy={busy}>Odoslať dotazník</Button>
    </div>
  );
}
