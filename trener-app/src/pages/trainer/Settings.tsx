import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { supabase, must } from '../../lib/supabase';
import { parseNum } from '../../lib/format';
import type { TrainerSettings } from '../../lib/types';
import { formatIban, normalizeIban, validIban } from '../../lib/payqr';
import { PaymentQR } from '../../components/PaymentQR';
import { Button, Card, Checkbox, Field, Input, PageHeader, Spinner, useAction } from '../../components/ui';

export default function Settings() {
  const { session, profile, refresh } = useAuth();
  const [s, setS] = useState<TrainerSettings | null>(null);
  const [name, setName] = useState(profile?.full_name ?? '');
  const { busy, run } = useAction();
  useEffect(() => {
    supabase.from('trainer_settings').select('*').eq('trainer_id', session!.user.id).maybeSingle().then(({ data }) => setS((data as TrainerSettings) ?? {
      trainer_id: session!.user.id, business_name: null, rule_missed_workouts: 2, rule_checkin_overdue_days: 1, rule_plan_end_days: 7, rule_package_low: 2, rule_payment_overdue: true, iban: null, account_name: null,
    }));
  }, [session]);
  if (!s) return <Spinner />;
  const rule = (k: 'rule_missed_workouts' | 'rule_checkin_overdue_days' | 'rule_plan_end_days' | 'rule_package_low', label: string, hint: string) => (
    <div className="row" style={{ alignItems: 'flex-end' }}>
      <Checkbox checked={s[k] != null} onChange={(v) => setS({ ...s, [k]: v ? 1 : null })} label="" />
      <Field label={label} hint={hint} className="grow">
        <Input type="number" min={0} disabled={s[k] == null} value={s[k] ?? ''} onChange={(e) => setS({ ...s, [k]: parseNum(e.target.value) })} />
      </Field>
    </div>
  );
  const ibanBad = !!s.iban && !validIban(s.iban);
  async function save() {
    if (ibanBad) { alert('IBAN nie je správny – skontroluj ho (napr. SK31 1200 0000 1987 4263 7541).'); return; }
    await run(async () => {
      must(await supabase.from('trainer_settings').upsert({ ...s!, iban: s!.iban ? normalizeIban(s!.iban) : null, account_name: s!.account_name || null, updated_at: new Date().toISOString() }).select('trainer_id'));
      if (name !== profile?.full_name) { must(await supabase.from('profiles').update({ full_name: name }).eq('id', session!.user.id).select('id')); await refresh(); }
    }, 'Nastavenia uložené');
  }
  return (
    <div>
      <PageHeader title="Nastavenia" actions={<Button variant="primary" onClick={save} busy={busy}>Uložiť</Button>} />
      <div className="grid-2">
        <Card title="Profil trénera">
          <div className="stack">
            <Field label="Meno"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Názov podnikania"><Input value={s.business_name ?? ''} onChange={(e) => setS({ ...s, business_name: e.target.value })} /></Field>
            <Field label="E-mail"><Input value={profile?.email ?? ''} disabled /></Field>
          </div>
        </Card>
        <Card title="Platby cez QR kód">
          <div className="stack">
            <p className="small muted">Klient uvidí v aplikácii QR kód (PAY by square), naskenuje ho v bankovej aplikácii a suma, IBAN aj variabilný symbol sa vyplnia samé. Keď platbu označíš ako uhradenú, program sa mu odomkne.</p>
            <Field label="IBAN (číslo účtu)" hint={ibanBad ? <span style={{ color: 'var(--red)' }}>IBAN nie je správny</span> : 'Napr. SK31 1200 0000 1987 4263 7541'}>
              <Input value={s.iban ?? ''} placeholder="SK.." autoCapitalize="characters" onChange={(e) => setS({ ...s, iban: e.target.value })}
                onBlur={() => s.iban && validIban(s.iban) && setS({ ...s, iban: formatIban(s.iban) })} />
            </Field>
            <Field label="Meno príjemcu" hint="Zobrazí sa klientovi v banke"><Input value={s.account_name ?? ''} placeholder={name || 'Mario'} onChange={(e) => setS({ ...s, account_name: e.target.value })} /></Field>
            {s.iban && validIban(s.iban) && <div><div className="small muted" style={{ marginBottom: 8 }}>Ukážka (10 €):</div>
              <PaymentQR iban={s.iban} name={s.account_name || name || 'Tréner'} amount={10} vs="1234567890" note="Skúška" size={150} /></div>}
          </div>
        </Card>
        <Card title="Ukážkové dáta">
          <div className="stack">
            <p className="small muted">Pridá ukážkových klientov: Peter (osobné tréningy – balík, termíny, platby) a Jana (online koučing – jedálniček, check-iny), ďalších dvoch klientov bez účtu, šablóny, recepty a šablóny správ. Ich klientsku zónu si vyskúšaš cez pozývací odkaz v profile klienta (Nastavenia → Pozvať do aplikácie).</p>
            <Button icon="plus" busy={busy} onClick={() => run(async () => { must(await supabase.rpc('seed_demo_for_me')); }, 'Ukážkové dáta nahraté – pozri Klientov')}>Nahrať ukážkové dáta</Button>
          </div>
        </Card>
        <Card title="Pravidlá upozornení na prehľade">
          <div className="stack">
            <p className="small muted">Upozornenia iba informujú – o zmene plánu rozhodujete vy.</p>
            {rule('rule_missed_workouts', 'Vynechané tréningy za sebou', 'Upozorniť pri tomto počte vynechaných tréningov po sebe')}
            {rule('rule_checkin_overdue_days', 'Nevyplnený check-in (dni po termíne)', 'Upozorniť, ak check-in chýba aspoň toľko dní')}
            {rule('rule_plan_end_days', 'Koniec plánu (dni vopred)', 'Upozorniť na plán, ktorý končí do tohto počtu dní')}
            {rule('rule_package_low', 'Zostávajúce tréningy v balíku', 'Upozorniť, keď zostáva tento alebo menší počet')}
            <Checkbox checked={s.rule_payment_overdue} onChange={(v) => setS({ ...s, rule_payment_overdue: v })} label="Upozorniť na platby po splatnosti" />
          </div>
        </Card>
      </div>
    </div>
  );
}
