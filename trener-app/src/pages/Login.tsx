import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { supabase, translateError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { BRAND } from '../lib/brand';
import { Button, ErrorBox, Field, Input } from '../components/ui';
import { BrandMark } from '../components/TrainerLayout';

export default function Login() {
  const { session, profile } = useAuth();
  const loc = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [firstRun, setFirstRun] = useState(false);
  useEffect(() => { supabase.rpc('trainer_exists').then(({ data, error }) => { if (!error && data === false) setFirstRun(true); }); }, []);

  if (session && profile) return <Navigate to={loc.state?.from ?? (profile.role === 'trainer' ? '/t' : '/k')} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(translateError(error.message));
  }
  async function reset() {
    if (!email) { setError('Zadaj e-mail.'); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/nastavit-heslo` });
    if (error) setError(translateError(error.message)); else setInfo('Poslali sme ti e-mail s odkazom na zmenu hesla.');
  }
  return (
    <div className="auth-wrap">
      <div className="auth-hero">
        <BrandMark />
        <div className="small" style={{ letterSpacing: '.12em', textTransform: 'uppercase', fontWeight: 700, color: 'var(--hero-muted)', marginBottom: 10 }}>{BRAND.name} · {BRAND.tagline}</div>
        <h1>Tvoj tréning.<br /><em>Každý deň.</em></h1>
        <p>Plán, strava, check-iny a pokrok na jednom mieste.</p>
      </div>
      <form className="auth-card stack" onSubmit={submit}>
        {firstRun && (
          <Link to="/registracia" className="info-box" style={{ justifyContent: 'space-between' }}>
            <span><b>Prvé spustenie</b><br />Vytvor si účet trénera.</span><span className="btn btn-primary btn-sm">Začať</span>
          </Link>
        )}
        <h2>Prihlásenie</h2>
        <ErrorBox error={error} />
        {info && <div className="info-box">{info}</div>}
        <Field label="E-mail"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Heslo"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button variant="primary" type="submit" busy={busy}>Prihlásiť sa</Button>
        <div className="row-between small">
          <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>Zabudnuté heslo</button>
          {(BRAND.allowSignup || firstRun) && <Link to="/registracia" className="link">Registrácia trénera</Link>}
        </div>
        <p className="small muted" style={{ textAlign: 'center' }}>Prístup dostaneš pozvánkou e-mailom.</p>
      </form>
    </div>
  );
}
