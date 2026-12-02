import { useEffect, useRef, useState } from 'react';
import { supabase, must } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { fmtDateTime } from '../lib/dates';
import { fillTemplate } from '../lib/format';
import { REMINDER_LABEL } from '../lib/labels';
import type { Message, MessageTemplate } from '../lib/types';
import { Button, Icon, Select, Spinner, Textarea, useAction } from './ui';

/** Konverzácia tréner ↔ klient. Tréner môže vložiť šablónu a pred odoslaním ju upraviť. */
export function Chat({ clientId, trainerId, clientName, templates, onRead }: {
  clientId: string; trainerId: string; clientName: string; templates?: MessageTemplate[]; onRead?: () => void;
}) {
  const { session } = useAuth();
  const me = session!.user.id;
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const { busy, run } = useAction();
  const logRef = useRef<HTMLDivElement>(null);

  async function load() {
    const data = must(await supabase.from('messages').select('*').eq('client_id', clientId).order('created_at')) as Message[];
    setMsgs(data);
    const unread = data.filter((m) => !m.read_at && m.sender_id !== me).map((m) => m.id);
    if (unread.length) {
      await supabase.from('messages').update({ read_at: new Date().toISOString() }).in('id', unread);
      onRead?.();
    }
  }
  useEffect(() => {
    void load();
    const ch = supabase.channel('chat-' + clientId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `client_id=eq.${clientId}` }, () => void load())
      .subscribe();
    const t = window.setInterval(load, 20000);
    return () => { void supabase.removeChannel(ch); window.clearInterval(t); };
  }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [msgs?.length]);

  async function send() {
    const body = text.trim();
    if (!body) return;
    await run(async () => {
      must(await supabase.from('messages').insert({ trainer_id: trainerId, client_id: clientId, sender_id: me, body }).select('id'));
      setText('');
      await load();
    });
  }

  if (!msgs) return <Spinner />;
  return (
    <div className="chat">
      <div className="chat-log" ref={logRef}>
        {msgs.length === 0 && <p className="muted small" style={{ textAlign: 'center' }}>Zatiaľ žiadne správy.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`bubble ${m.sender_id === me ? 'mine' : ''} ${m.kind === 'reminder' ? 'reminder' : ''}`}>
            {m.kind === 'reminder' && <b className="small"><Icon name="bell" size={13} /> {m.reminder_type ? REMINDER_LABEL[m.reminder_type] : 'Pripomienka'}<br /></b>}
            {m.body}
            <span className="time">{fmtDateTime(m.created_at)}{m.sender_id === me && m.read_at ? ' · prečítané' : ''}</span>
          </div>
        ))}
      </div>
      {templates && templates.length > 0 && (
        <div className="row" style={{ marginTop: 8 }}>
          <Select value="" onChange={(e) => { const t = templates.find((x) => x.id === e.target.value); if (t) setText(fillTemplate(t.body, clientName)); }} style={{ maxWidth: 280 }}>
            <option value="">Vložiť šablónu správy…</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </Select>
        </div>
      )}
      <div className="chat-input">
        <Textarea rows={2} placeholder="Napíšte správu…" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(); }} />
        <Button variant="primary" icon="send" onClick={send} busy={busy} aria-label="Odoslať" />
      </div>
    </div>
  );
}
