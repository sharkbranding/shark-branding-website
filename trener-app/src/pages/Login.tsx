import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { supabase, translateError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Button, ErrorBox, Field, Icon, Input } from '../components/ui';

export default function Login() {
  const { session, profile } = useAuth();
  const loc = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (session && profile) return <Navigate to={loc.state?.from ?? (profile.role === 'trainer' ? '/t' : '/k')} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(translateError(error.message));
  }
  async function reset() {
    if (!email) { setError('Zadajte e-mail.'); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/nastavit-heslo` });
    if (error) setError(translateError(error.message)); else setInfo('Poslali sme vám e-mail s odkazom na zmenu hesla.');
  }
  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit}>
        <div className="card-body stack">
          <div className="brand" style={{ color: 'var(--text)', padding: 0 }}><span className="brand-mark"><Icon name="dumbbell" /></span> Tréner</div>
          <h2>Prihlásenie</h2>
          <ErrorBox error={error} />
          {info && <div className="info-box">{info}</div>}
          <Field label="E-mail"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Heslo"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Button variant="primary" type="submit" busy={busy}>Prihlásiť sa</Button>
          <div className="row-between small">
            <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>Zabudnuté heslo</button>
            <Link to="/registracia">Registrácia trénera</Link>
          </div>
          <p className="small muted">Klienti dostanú prístup pozvánkou od trénera.</p>
        </div>
      </form>
    </div>
  );
}
