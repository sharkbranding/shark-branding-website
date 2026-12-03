import { useEffect, useState } from 'react';
import { supabase, must } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { fmtDateTime } from '../lib/dates';
import type { Comment } from '../lib/types';
import { Button, Icon, Input, useAction } from './ui';

/** Komentáre ku konkrétnemu tréningu, cviku alebo check-inu. */
export function Comments({ targetType, targetId, clientId, trainerId, compact }: {
  targetType: Comment['target_type']; targetId: string; clientId: string; trainerId: string; compact?: boolean;
}) {
  const { session, profile } = useAuth();
  const me = session!.user.id;
  const [list, setList] = useState<Comment[]>([]);
  const [open, setOpen] = useState(!compact);
  const [text, setText] = useState('');
  const { busy, run } = useAction();

  async function load() {
    const data = must(await supabase.from('comments').select('*').eq('target_type', targetType).eq('target_id', targetId).order('created_at')) as Comment[];
    setList(data);
    const unread = data.filter((c) => !c.read_at && c.author_id !== me).map((c) => c.id);
    if (unread.length && open) await supabase.from('comments').update({ read_at: new Date().toISOString() }).in('id', unread);
  }
  useEffect(() => { void load(); }, [targetId, open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add() {
    if (!text.trim()) return;
    await run(async () => {
      must(await supabase.from('comments').insert({ target_type: targetType, target_id: targetId, client_id: clientId, trainer_id: trainerId, author_id: me, body: text.trim() }).select('id'));
      setText('');
      await load();
    });
  }
  const unreadCount = list.filter((c) => !c.read_at && c.author_id !== me).length;
  if (!open) {
    return (
      <button className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        <Icon name="chat" size={14} /> {list.length ? `Komentáre (${list.length})` : 'Komentovať'}
        {unreadCount > 0 && <span className="badge badge-amber">{unreadCount} nové</span>}
      </button>
    );
  }
  return (
    <div className="stack-sm" style={{ marginTop: 6 }}>
      {list.map((c) => (
        <div key={c.id} className="small" style={{ background: c.author_id === me ? 'var(--primary-50)' : 'var(--surface-2)', borderRadius: 6, padding: '6px 8px' }}>
          <b>{c.author_id === me ? 'Ja' : profile?.role === 'trainer' ? 'Klient' : 'Tréner'}</b> · <span className="muted">{fmtDateTime(c.created_at)}</span>
          <div className="pre">{c.body}</div>
        </div>
      ))}
      <div className="row">
        <Input className="grow input-sm" placeholder="Pridať komentár…" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void add(); }} style={{ flex: 1 }} />
        <Button size="sm" onClick={add} busy={busy}>Pridať</Button>
      </div>
    </div>
  );
}
