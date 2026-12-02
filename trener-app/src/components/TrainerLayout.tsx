import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { BRAND, BRAND_INITIAL } from '../lib/brand';
import { Avatar, Icon, Modal } from './ui';
import { InstallHint } from './InstallHint';

const NAV = [
  { to: '/t', label: 'Prehľad', icon: 'home', end: true },
  { to: '/t/klienti', label: 'Klienti', icon: 'users' },
  { to: '/t/kalendar', label: 'Kalendár', icon: 'calendar' },
  { to: '/t/spravy', label: 'Správy', icon: 'chat', badge: true },
  { to: '/t/kniznica', label: 'Knižnica', icon: 'book', more: true },
  { to: '/t/platby', label: 'Platby', icon: 'euro', more: true },
];

/** počet neprečítaných správ (obnovuje sa) */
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

export function BrandMark() {
  return <span className="brand-mark">{BRAND_INITIAL}</span>;
}

export function TrainerLayout() {
  const { profile, signOut } = useAuth();
  const unread = useUnreadCount();
  const loc = useLocation();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [loc.pathname]);
  const moreActive = ['/t/kniznica', '/t/platby', '/t/nastavenia'].some((p) => loc.pathname.startsWith(p));
  const name = profile?.full_name || BRAND.name;
  return (
    <div className="app trainer-app">
      <aside className="sidebar">
        <div className="brand"><BrandMark /><div>{BRAND.name}<small>{BRAND.tagline}</small></div></div>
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
          <div className="me"><Avatar name={name} size={34} /><div className="small"><b>{name}</b><div className="muted">{profile?.email}</div></div></div>
          <button onClick={() => void signOut()}><Icon name="logout" /> Odhlásiť sa</button>
        </div>
      </aside>
      <header className="topbar">
        <Link to="/t" className="row" style={{ gap: 10 }}><BrandMark /><b style={{ fontSize: '1.05rem' }}>{BRAND.name}</b></Link>
        <Link to="/t/nastavenia" aria-label="Nastavenia"><Avatar name={name} size={38} /></Link>
      </header>
      <main className="main"><Outlet /></main>
      <nav className="bottom-nav">
        {NAV.filter((n) => !n.more).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <Icon name={n.icon} size={21} /> {n.label}
            {n.badge && unread > 0 && <span className="dot">{unread}</span>}
          </NavLink>
        ))}
        <button className={moreActive ? 'active' : ''} onClick={() => setMore(true)}><Icon name="menu" size={21} /> Viac</button>
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title="Viac">
        <div className="list more-sheet">
          <Link to="/t/kniznica" className="list-item"><Icon name="book" /> <span className="grow">Knižnica cvikov, potravín a šablón</span><Icon name="arrow" size={16} /></Link>
          <Link to="/t/platby" className="list-item"><Icon name="euro" /> <span className="grow">Platby a balíky</span><Icon name="arrow" size={16} /></Link>
          <Link to="/t/nastavenia" className="list-item"><Icon name="settings" /> <span className="grow">Nastavenia a upozornenia</span><Icon name="arrow" size={16} /></Link>
          <button className="list-item" style={{ background: 'none', border: 0, font: 'inherit', color: 'var(--red)', cursor: 'pointer' }} onClick={() => void signOut()}>
            <Icon name="logout" /> <span className="grow" style={{ textAlign: 'left' }}>Odhlásiť sa</span></button>
        </div>
        <div style={{ marginTop: 12 }}><InstallHint force /></div>
      </Modal>
    </div>
  );
}
