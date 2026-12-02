import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { Icon } from './ui';
import { useUnreadCount } from './TrainerLayout';

export function ClientLayout() {
  const { client, signOut, profile } = useAuth();
  const unread = useUnreadCount();
  if (!client) {
    return (
      <div className="auth-wrap"><div className="card auth-card"><div className="card-body stack">
        <h2>Účet nie je prepojený</h2>
        <p className="muted">Váš účet zatiaľ nie je priradený k trénerovi alebo bola spolupráca archivovaná. Kontaktujte svojho trénera.</p>
        <button className="btn btn-secondary btn-md" onClick={() => void signOut()}>Odhlásiť sa</button>
      </div></div></div>
    );
  }
  const items = [
    { to: '/k', label: 'Dnes', icon: 'home', end: true, on: true },
    { to: '/k/trening', label: 'Tréning', icon: 'dumbbell', on: client.mod_training },
    { to: '/k/jedalnicek', label: 'Jedálniček', icon: 'food', on: client.mod_nutrition },
    { to: '/k/pokrok', label: 'Pokrok', icon: 'chart', on: client.mod_progress || client.mod_checkins },
    { to: '/k/spravy', label: 'Správy', icon: 'chat', on: client.mod_messages, badge: true },
  ].filter((i) => i.on);
  return (
    <>
      <div className="client-shell">
        <div className="client-top">
          <div className="row"><span className="brand-mark" style={{ color: '#fff' }}><Icon name="dumbbell" size={16} /></span><b>Ahoj, {(client.full_name || profile?.full_name || '').split(' ')[0]}</b></div>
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
