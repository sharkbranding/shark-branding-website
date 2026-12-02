import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { supabase, must } from '../../lib/supabase';
import { callFunction } from '../../lib/api';
import { Button, Card, Checkbox, PageHeader, useAction, useToast } from '../../components/ui';
import { ClientForm, modulesFor, type ClientDraft } from '../../components/ClientForm';

export default function ClientNew() {
  const { session } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [draft, setDraft] = useState<ClientDraft>({ cooperation: 'personal', status: 'active', allergies: [], intolerances: [], ...modulesFor('personal') });
  const [invite, setInvite] = useState(false);
  const { busy, run } = useAction();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!draft.full_name?.trim()) return;
    const id = await run(async () => {
      const row = must(await supabase.from('clients').insert({ ...draft, full_name: draft.full_name!.trim(), email: draft.email?.trim() || null, trainer_id: session!.user.id })
        .select('id').single()) as { id: string };
      return row.id;
    }, 'Klient založený');
    if (!id) return;
    if (invite && draft.email) {
      try {
        await callFunction('invite-client', { clientId: id, withIntake: true });
        toast('Pozvánka a dotazník odoslané');
      } catch (err) {
        toast(`Klient je založený, pozvánku sa nepodarilo odoslať: ${(err as Error).message}`, 'err');
      }
    }
    nav(`/t/klienti/${id}`);
  }

  return (
    <form onSubmit={submit}>
      <PageHeader title="Nový klient" back="/t/klienti" actions={<Button variant="primary" type="submit" busy={busy}>Uložiť klienta</Button>} />
      <Card>
        <ClientForm value={draft} onChange={setDraft} />
        <hr />
        <Checkbox checked={invite} onChange={setInvite} label="Hneď poslať pozvánku do klientskej zóny so vstupným dotazníkom (vyžaduje e-mail)" />
        <p className="small muted">Klienta môžete založiť aj bez pozvánky a pozvať ho neskôr v jeho profile.</p>
      </Card>
    </form>
  );
}
