import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, must } from '../../../lib/supabase';
import { ensureInviteLink } from '../../../lib/api';
import { BRAND } from '../../../lib/brand';
import { MODULES, STATUS_LABEL } from '../../../lib/labels';
import type { Client, ClientStatus } from '../../../lib/types';
import { Button, Card, Checkbox, Input, useAction, useToast } from '../../../components/ui';

export default function SettingsTab({ client, onChanged }: { client: Client; onChanged: () => void }) {
  const nav = useNavigate();
  const toast = useToast();
  const [mods, setMods] = useState(() => Object.fromEntries(MODULES.map((m) => [m.key, client[m.key]])) as Record<(typeof MODULES)[number]['key'], boolean>);
  const [withIntake, setWithIntake] = useState(true);
  const [link, setLink] = useState<string | null>(client.invite_token ? `${location.origin}/pozvanka/${client.invite_token}` : null);
  const { busy, run } = useAction();
  const first = client.full_name.split(' ')[0];
  const text = link ? `Ahoj ${first}, tu je tvoja pozvánka do aplikácie ${BRAND.name}: ${link}` : '';

  async function saveModules() {
    await run(async () => { must(await supabase.from('clients').update(mods).eq('id', client.id).select('id')); onChanged(); }, 'Moduly uložené');
  }
  async function setStatus(s: ClientStatus) {
    await run(async () => { must(await supabase.from('clients').update({ status: s }).eq('id', client.id).select('id')); onChanged(); }, `Stav: ${STATUS_LABEL[s]}`);
  }
  async function createLink() {
    const l = await run(() => ensureInviteLink(client.id, withIntake), 'Odkaz je pripravený');
    if (l) setLink(l);
  }
  async function share() {
    if (navigator.share) { try { await navigator.share({ title: `Pozvánka – ${BRAND.name}`, text }); } catch { /* zrušené */ } }
    else { await navigator.clipboard?.writeText(text); toast('Skopírované'); }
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
      <Card title="Pozvať do aplikácie">
        <div className="stack">
          {client.user_id ? <p>✅ {first} už má aplikáciu a je prepojený so svojím profilom.</p> : <>
            <p className="small muted">Vytvor odkaz a pošli ho klientovi (WhatsApp, SMS, e-mail). Po otvorení si zvolí e-mail a heslo a hneď uvidí svoje plány.</p>
            {!link ? <>
              <Checkbox checked={withIntake} onChange={setWithIntake} label="Spolu so vstupným dotazníkom" />
              <Button variant="primary" icon="send" onClick={createLink} busy={busy}>Vytvoriť pozývací odkaz</Button>
            </> : <>
              <Input readOnly value={link} onFocus={(e) => e.target.select()} />
              <div className="row">
                <Button variant="primary" icon="send" onClick={share}>Poslať</Button>
                <a className="btn btn-secondary btn-md" href={`https://wa.me/${(client.phone ?? '').replace(/\D/g, '')}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">WhatsApp</a>
                <a className="btn btn-secondary btn-md" href={`sms:${client.phone ?? ''}?&body=${encodeURIComponent(text)}`}>SMS</a>
                {client.email && <a className="btn btn-secondary btn-md" href={`mailto:${client.email}?subject=${encodeURIComponent('Pozvánka do aplikácie ' + BRAND.name)}&body=${encodeURIComponent(text)}`}>E-mail</a>}
                <Button icon="copy" onClick={async () => { await navigator.clipboard?.writeText(link); toast('Odkaz skopírovaný'); }}>Kopírovať</Button>
              </div>
            </>}
          </>}
          {client.user_id && <Button icon="clipboard" onClick={sendIntakeOnly}>Poslať vstupný dotazník</Button>}
        </div>
      </Card>
      <Card title="Čo klient v aplikácii uvidí" actions={<Button size="sm" variant="primary" onClick={saveModules} busy={busy}>Uložiť</Button>}>
        <div className="stack-sm">
          {MODULES.map((m) => <Checkbox key={m.key} checked={mods[m.key]} onChange={(v) => setMods((s) => ({ ...s, [m.key]: v }))} label={m.label} />)}
        </div>
      </Card>
      <Card title="Stav spolupráce">
        <div className="row">
          {(Object.keys(STATUS_LABEL) as ClientStatus[]).map((s) => (
            <Button key={s} variant={client.status === s ? 'primary' : 'secondary'} onClick={() => setStatus(s)}>{STATUS_LABEL[s]}</Button>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>Archivovaný klient stratí prístup do aplikácie, jeho údaje ostanú zachované.</p>
      </Card>
      <Card title="Vymazanie">
        <Button variant="danger" icon="trash" onClick={remove}>Vymazať klienta natrvalo</Button>
      </Card>
    </div>
  );
}
