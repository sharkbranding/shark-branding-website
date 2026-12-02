import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { supabase, must } from '../../lib/supabase';
import { fetchClients } from '../../lib/api';
import { useLoad, useMediaQuery } from '../../lib/hooks';
import { fmtDateTime, timeAgo } from '../../lib/dates';
import { REMINDER_LABEL } from '../../lib/labels';
import type { Appointment, Client, Message, MessageTemplate } from '../../lib/types';
import { Avatar, Badge, Button, Card, Empty, Input, Modal, PageHeader, Spinner, Textarea, useAction } from '../../components/ui';
import { Chat } from '../../components/Chat';

type ReminderType = keyof typeof REMINDER_LABEL;

export default function Messages() {
  const { clientId } = useParams();
  const nav = useNavigate();
  const { session } = useAuth();
  const mobile = useMediaQuery('(max-width: 900px)');
  const { data, reload } = useLoad(async () => {
    const [clients, msgs, templates] = await Promise.all([
      fetchClients(),
      supabase.from('messages').select('client_id, body, created_at, read_at, sender_id').order('created_at', { ascending: false }).limit(500).then(must),
      supabase.from('message_templates').select('*').order('title').then(must),
    ]);
    return { clients, msgs: msgs as Message[], templates: templates as MessageTemplate[] };
  }, []);
  const [q, setQ] = useState('');
  const [reminder, setReminder] = useState<ReminderType | null>(null);
  if (!data) return <Spinner />;
  const me = session!.user.id;
  const last = new Map<string, Message>();
  const unread = new Map<string, number>();
  for (const m of data.msgs) {
    if (!last.has(m.client_id)) last.set(m.client_id, m);
    if (!m.read_at && m.sender_id !== me) unread.set(m.client_id, (unread.get(m.client_id) ?? 0) + 1);
  }
  const clients = data.clients.filter((c) => c.status !== 'archived' && (!q || c.full_name.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (last.get(b.id)?.created_at ?? '').localeCompare(last.get(a.id)?.created_at ?? ''));
  const current = data.clients.find((c) => c.id === clientId);

  const list = (
    <Card pad={false}>
      <div style={{ padding: 10 }}><Input placeholder="Hľadať klienta…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="list" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
        {clients.map((c) => (
          <Link key={c.id} to={`/t/spravy/${c.id}`} className="list-item" style={{ padding: '10px 14px', background: c.id === clientId ? 'var(--primary-50)' : undefined }}>
            <Avatar name={c.full_name} size={32} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="row-between"><b>{c.full_name}</b>{last.get(c.id) && <span className="small muted">{timeAgo(last.get(c.id)!.created_at)}</span>}</div>
              <div className="meta" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{last.get(c.id)?.body ?? 'Bez správ'}</div>
            </div>
            {unread.get(c.id) ? <Badge tone="amber">{unread.get(c.id)}</Badge> : null}
          </Link>
        ))}
      </div>
    </Card>
  );

  return (
    <div>
      <PageHeader title="Správy" back={mobile && current ? '/t/spravy' : undefined} />
      <div className="msg-layout">
        {(!mobile || !current) && list}
        {current ? (
          <Card title={<Link to={`/t/klienti/${current.id}`}>{current.full_name}</Link>} actions={<>
            {(Object.keys(REMINDER_LABEL) as ReminderType[]).map((k) => <Button key={k} size="sm" icon="bell" onClick={() => setReminder(k)}>{REMINDER_LABEL[k].replace('Pripomienka ', '')}</Button>)}
          </>}>
            {!current.mod_messages && <div className="warn-box" style={{ marginBottom: 8 }}>Klient nemá sprístupnený modul Správy – správy uvidí až po jeho zapnutí.</div>}
            <Chat key={current.id} clientId={current.id} trainerId={current.trainer_id} clientName={current.full_name} templates={data.templates} onRead={reload} />
          </Card>
        ) : !mobile && <Card><Empty>Vyberte konverzáciu.</Empty></Card>}
      </div>
      {current && <ReminderModal type={reminder} client={current} onClose={() => setReminder(null)} onSent={() => { setReminder(null); nav(`/t/spravy/${current.id}`); void reload(); }} />}
    </div>
  );
}

function ReminderModal({ type, client, onClose, onSent }: { type: ReminderType | null; client: Client; onClose: () => void; onSent: () => void }) {
  const [text, setText] = useState('');
  const { busy, run } = useAction();
  const first = client.full_name.split(' ')[0];
  const { data: next } = useLoad(async () => type === 'appointment'
    ? ((await supabase.from('appointments').select('*').eq('client_id', client.id).gte('starts_at', new Date().toISOString()).in('status', ['scheduled', 'rescheduled']).order('starts_at').limit(1)).data?.[0] as Appointment | undefined)
    : undefined, [type, client.id]);
  const defaults: Record<ReminderType, string> = {
    appointment: next ? `Ahoj ${first}, pripomínam náš termín ${fmtDateTime(next.starts_at)}${next.location ? ` (${next.location})` : ''}. Teším sa!` : `Ahoj ${first}, pripomínam náš najbližší termín.`,
    checkin: `Ahoj ${first}, nezabudni prosím vyplniť check-in. Ďakujem!`,
    renewal: `Ahoj ${first}, tvoja spolupráca sa blíži ku koncu. Chceš pokračovať? Rád ti pripravím ďalší blok.`,
  };
  const value = text || (type ? defaults[type] : '');
  async function send() {
    const ok = await run(async () => {
      must(await supabase.from('messages').insert({ trainer_id: client.trainer_id, client_id: client.id, kind: 'reminder', reminder_type: type, body: value }).select('id'));
      return true;
    }, 'Pripomienka odoslaná');
    if (ok) { setText(''); onSent(); }
  }
  return (
    <Modal open={!!type} onClose={() => { setText(''); onClose(); }} title={type ? REMINDER_LABEL[type] : ''}
      footer={<><Button onClick={onClose}>Zrušiť</Button><Button variant="primary" icon="send" onClick={send} busy={busy}>Odoslať</Button></>}>
      <Textarea rows={4} value={value} onChange={(e) => setText(e.target.value)} />
      <p className="small muted">Klient uvidí pripomienku na úvodnej obrazovke a v správach.</p>
    </Modal>
  );
}
