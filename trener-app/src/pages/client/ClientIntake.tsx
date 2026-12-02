import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, must } from '../../lib/supabase';
import { useLoad } from '../../lib/hooks';
import { INTAKE_QUESTIONS } from '../../lib/labels';
import type { IntakeForm } from '../../lib/types';
import { Button, Card, Empty, Field, Input, Spinner, Textarea, useAction } from '../../components/ui';

const DRAFT = 'dotaznik-koncept';
const readDraft = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(DRAFT) ?? '{}'); } catch { return {}; } };
const writeDraft = (v: Record<string, string> | null) => { try { if (v) localStorage.setItem(DRAFT, JSON.stringify(v)); else localStorage.removeItem(DRAFT); } catch { /* súkromné okno */ } };

export default function ClientIntake() {
  const nav = useNavigate();
  const { data } = useLoad(async () => must(await supabase.from('intake_forms').select('*').maybeSingle()) as IntakeForm | null, []);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState<string[]>([]);
  const { busy, run } = useAction();
  useEffect(() => { if (data) setAnswers({ ...(data.answers ?? {}), ...readDraft() }); }, [data]);
  if (data === undefined) return <Spinner />;
  if (!data) return <Empty>Dotazník nie je k dispozícii.</Empty>;
  if (data.status === 'submitted') return <Empty>Dotazník je odoslaný. Ďakujeme! 🙌</Empty>;

  const set = (k: string, v: string) => { const next = { ...answers, [k]: v }; setAnswers(next); writeDraft(next); if (v.trim() && missing.includes(k)) setMissing(missing.filter((x) => x !== k)); };
  const filled = INTAKE_QUESTIONS.filter((q) => (answers[q.key] ?? '').trim()).length;
  const sections = [...new Set(INTAKE_QUESTIONS.map((q) => q.section))];

  async function submit() {
    const miss = INTAKE_QUESTIONS.filter((q) => q.number && !(answers[q.key] ?? '').trim()).map((q) => q.key);
    setMissing(miss);
    if (miss.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const clean = Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const ok = await run(async () => { must(await supabase.rpc('submit_intake', { p_answers: clean })); return true; }, 'Dotazník odoslaný – ďakujem!');
    if (ok) { writeDraft(null); nav('/k'); }
  }

  return (
    <div className="stack">
      <div>
        <h2>Dotazník</h2>
        <p className="muted small">Odpovede uvidí iba tvoj tréner a pripraví podľa nich jedálniček na mieru. Rozpracované odpovede sa ti priebežne ukladajú.</p>
        <div className="progress" style={{ height: 8, marginTop: 8 }}><span style={{ width: `${(filled / INTAKE_QUESTIONS.length) * 100}%` }} /></div>
        <div className="small muted" style={{ marginTop: 4 }}>Vyplnené {filled} z {INTAKE_QUESTIONS.length}</div>
      </div>
      {sections.map((sec) => (
        <Card key={sec} title={sec}>
          {sec === 'Telesné parametre' ? (
            <div className="intake-params">
              {INTAKE_QUESTIONS.filter((q) => q.section === sec).map((q) => (
                <Field key={q.key} label={q.label} hint={missing.includes(q.key) ? <span style={{ color: 'var(--red)' }}>Vyplň, prosím</span> : undefined}>
                  <div className="input-unit">
                    <Input inputMode="decimal" value={answers[q.key] ?? ''} aria-label={q.label} placeholder={q.key === 'height' ? '170' : q.key === 'weight' ? '70' : '30'}
                      onChange={(e) => set(q.key, e.target.value.replace(/[^\d,.]/g, ''))} />
                    <span>{q.number!.unit}</span>
                  </div>
                </Field>
              ))}
            </div>
          ) : (
            <div className="stack">
              {INTAKE_QUESTIONS.filter((q) => q.section === sec).map((q) => (
                <Field key={q.key} label={q.label}>
                  <Textarea rows={q.rows ?? 3} value={answers[q.key] ?? ''} placeholder={q.hint} aria-label={q.label} onChange={(e) => set(q.key, e.target.value)} />
                </Field>
              ))}
            </div>
          )}
        </Card>
      ))}
      <Button variant="primary" onClick={submit} busy={busy}>Odoslať dotazník</Button>
    </div>
  );
}
