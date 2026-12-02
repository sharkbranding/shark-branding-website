import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { Icon } from './ui';

const NAV = [
  { to: '/t', label: 'Prehľad', icon: 'home', end: true },
  { to: '/t/klienti', label: 'Klienti', icon: 'users' },
  { to: '/t/kalendar', label: 'Kalendár', icon: 'calendar' },
  { to: '/t/kniznica', label: 'Knižnica', icon: 'book' },
  { to: '/t/spravy', label: 'Správy', icon: 'chat', badge: 'messages' },
  { to: '/t/platby', label: 'Platby', icon: 'euro' },
];

/** počet neprečítaných správ od klientov (obnovuje sa) */
export function useUnreadCount(): number {
  const { session } = useAuth();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!session) return;
    let alive = true;
    const load = async () => {
      const { count } = await supabase.from('messages').select('id', { count: 'exact', head: true })
        .is('read_at', null).neq('sender_id', session.user.id);
      if (alive) setN(count ?? 0);
    };
    void load();
    const t = window.setInterval(load, 30000);
    const ch = supabase.channel('unread-' + session.user.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => void load())
      .subscribe();
    return () => { alive = false; window.clearInterval(t); void supabase.removeChannel(ch); };
  }, [session]);
  return n;
}

export function TrainerLayout() {
  const { profile, signOut } = useAuth();
  const unread = useUnreadCount();
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><Icon name="dumbbell" /></span> Tréner</div>
        <nav className="nav">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>
              <Icon name={n.icon} /> {n.label}
              {n.badge && unread > 0 && <span className="dot">{unread}</span>}
            </NavLink>
          ))}
          <NavLink to="/t/nastavenia"><Icon name="settings" /> Nastavenia</NavLink>
        </nav>
        <div className="sidebar-foot">
          <div style={{ padding: '0 10px 6px' }}>{profile?.full_name || profile?.email}</div>
          <button onClick={() => void signOut()}><Icon name="logout" /> Odhlásiť sa</button>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
      <nav className="bottom-nav">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <Icon name={n.icon} size={21} /> {n.label}
            {n.badge && unread > 0 && <span className="dot">{unread}</span>}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
