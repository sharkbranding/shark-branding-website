import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { BRAND } from '../lib/brand';
import { Avatar, Icon } from './ui';
import { BrandMark, useUnreadCount } from './TrainerLayout';

export function ClientLayout() {
  const { client, signOut, profile } = useAuth();
  const unread = useUnreadCount();
  if (!client) {
    return (
      <div className="auth-wrap">
        <div className="auth-hero"><BrandMark /><h1>Účet nie je<br /><em>prepojený</em></h1></div>
        <div className="auth-card stack">
          <p className="muted">Tvoj účet zatiaľ nie je priradený k trénerovi alebo bola spolupráca ukončená. Ozvi sa trénerovi {BRAND.name}.</p>
          <button className="btn btn-secondary btn-md" onClick={() => void signOut()}>Odhlásiť sa</button>
        </div>
      </div>
    );
  }
  const items = [
    { to: '/k', label: 'Dnes', icon: 'home', end: true, on: true },
    { to: '/k/trening', label: 'Tréning', icon: 'dumbbell', on: client.mod_training },
    { to: '/k/jedalnicek', label: 'Strava', icon: 'food', on: client.mod_nutrition },
    { to: '/k/pokrok', label: 'Pokrok', icon: 'chart', on: client.mod_progress || client.mod_checkins },
    { to: '/k/spravy', label: 'Správy', icon: 'chat', on: client.mod_messages, badge: true },
  ].filter((i) => i.on);
  const first = (client.full_name || profile?.full_name || '').split(' ')[0];
  return (
    <>
      <div className="client-shell">
        <div className="client-top">
          <div className="hello"><Avatar name={client.full_name} size={44} /><div><small>Ahoj 👋</small><b>{first}</b></div></div>
          <button className="icon-btn" onClick={() => void signOut()} aria-label="Odhlásiť sa" title="Odhlásiť sa"><Icon name="logout" /></button>
        </div>
        <Outlet />
      </div>
      <nav className="bottom-nav">
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}>
            <Icon name={n.icon} size={21} /> {n.label}
            {n.badge && unread > 0 && <span className="dot">{unread}</span>}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
