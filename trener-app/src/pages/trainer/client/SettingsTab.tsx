import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, must } from '../../../lib/supabase';
import { callFunction } from '../../../lib/api';
import { fmtDateTime } from '../../../lib/dates';
import { MODULES, STATUS_LABEL } from '../../../lib/labels';
import type { Client, ClientStatus } from '../../../lib/types';
import { Button, Card, Checkbox, useAction } from '../../../components/ui';

export default function SettingsTab({ client, onChanged }: { client: Client; onChanged: () => void }) {
  const nav = useNavigate();
  const [mods, setMods] = useState(() => Object.fromEntries(MODULES.map((m) => [m.key, client[m.key]])) as Record<(typeof MODULES)[number]['key'], boolean>);
  const [withIntake, setWithIntake] = useState(true);
  const { busy, run } = useAction();

  async function saveModules() {
    await run(async () => { must(await supabase.from('clients').update(mods).eq('id', client.id).select('id')); onChanged(); }, 'Moduly uložené');
  }
  async function setStatus(s: ClientStatus) {
    await run(async () => { must(await supabase.from('clients').update({ status: s }).eq('id', client.id).select('id')); onChanged(); }, `Stav: ${STATUS_LABEL[s]}`);
  }
  async function invite() {
    if (!client.email) { alert('Klient nemá vyplnený e-mail (upravte profil).'); return; }
    await run(async () => { await callFunction('invite-client', { clientId: client.id, withIntake }); onChanged(); }, 'Pozvánka odoslaná');
  }
  async function sendIntakeOnly() {
    const { data: existing } = await supabase.from('intake_forms').select('status').eq('client_id', client.id).maybeSingle();
    if (existing?.status === 'submitted' && !confirm('Klient už dotazník vyplnil. Poslať ho znova? Predošlé odpovede sa prepíšu.')) return;
    await run(async () => {
      must(await supabase.from('intake_forms').upsert({ trainer_id: client.trainer_id, client_id: client.id, status: 'sent', answers: {}, sent_at: new Date().toISOString() }, { onConflict: 'client_id' }).select('id'));
      must(await supabase.from('messages').insert({ trainer_id: client.trainer_id, client_id: client.id, body: 'Prosím, vyplň vstupný dotazník v aplikácii (Dnes → Vstupný dotazník). Ďakujem!' }).select('id'));
    }, 'Dotazník sprístupnený klientovi');
  }
  async function remove() {
    if (!confirm(`Natrvalo vymazať klienta ${client.full_name} a všetky jeho údaje? Táto akcia sa nedá vrátiť. Odporúčame radšej archivovať.`)) return;
    const ok = await run(async () => { must(await supabase.from('clients').delete().eq('id', client.id).select('id')); return true; }, 'Klient vymazaný');
    if (ok) nav('/t/klienti');
  }

  return (
    <div className="grid-2">
      <Card title="Sprístupnené moduly klientskej zóny" actions={<Button size="sm" variant="primary" onClick={saveModules} busy={busy}>Uložiť</Button>}>
        <p className="small muted">Klient uvidí iba zapnuté časti. Prístup sa kontroluje aj na serveri.</p>
        <div className="stack-sm">
          {MODULES.map((m) => <Checkbox key={m.key} checked={mods[m.key]} onChange={(v) => setMods((s) => ({ ...s, [m.key]: v }))} label={m.label} />)}
        </div>
      </Card>
      <Card title="Prístup klienta">
        <div className="stack">
          {client.user_id ? <p>Klient má aktívny účet ({client.email}).</p>
            : client.invited_at ? <p>Pozvánka odoslaná {fmtDateTime(client.invited_at)}.</p>
              : <p className="muted">Klient zatiaľ nemá prístup do klientskej zóny.</p>}
          {!client.user_id && <>
            <Checkbox checked={withIntake} onChange={setWithIntake} label="Spolu so vstupným dotazníkom" />
            <Button variant="primary" icon="mail" onClick={invite} busy={busy}>{client.invited_at ? 'Poslať pozvánku znova' : 'Poslať pozvánku'}</Button>
          </>}
          {client.user_id && <Button icon="clipboard" onClick={sendIntakeOnly}>Poslať vstupný dotazník</Button>}
        </div>
      </Card>
      <Card title="Stav spolupráce">
        <div className="row">
          {(Object.keys(STATUS_LABEL) as ClientStatus[]).map((s) => (
            <Button key={s} variant={client.status === s ? 'primary' : 'secondary'} onClick={() => setStatus(s)}>{STATUS_LABEL[s]}</Button>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>Archivovaný klient stratí prístup do klientskej zóny, jeho údaje ostanú zachované.</p>
      </Card>
      <Card title="Vymazanie">
        <Button variant="danger" icon="trash" onClick={remove}>Vymazať klienta natrvalo</Button>
      </Card>
    </div>
  );
}
