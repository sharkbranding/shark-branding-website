import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase, translateError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { BRAND } from '../lib/brand';
import { Button, ErrorBox, Field, Input, Spinner } from '../components/ui';
import { BrandMark } from '../components/TrainerLayout';

/** Pozývací odkaz pre klienta: registrácia a automatické prepojenie so záznamom klienta. */
export default function Invite() {
  const { token } = useParams();
  const nav = useNavigate();
  const { session, profile, client, refresh, signOut } = useAuth();
  const [info, setInfo] = useState<{ client_name: string; client_email: string | null; trainer_name: string } | null | undefined>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.rpc('invite_info', { p_token: token }).then(({ data }) => {
      const row = (data as { client_name: string; client_email: string | null; trainer_name: string }[] | null)?.[0] ?? null;
      setInfo(row);
      if (row?.client_email) setEmail(row.client_email);
    });
  }, [token]);

  async function register(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) { setError('Heslo musí mať aspoň 8 znakov.'); return; }
    setBusy(true); setError(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password,
      options: { data: { invite_token: token, full_name: info?.client_name }, emailRedirectTo: `${location.origin}/k` },
    });
    setBusy(false);
    if (error) { setError(translateError(error.message)); return; }
    if (data.session) { await refresh(); nav('/k'); } else setDone(true);
  }
  async function accept() {
    setBusy(true);
    const { error } = await supabase.rpc('accept_invite', { p_token: token });
    setBusy(false);
    if (error) setError(translateError(error.message)); else { await refresh(); nav('/k'); }
  }

  const first = info?.client_name.split(' ')[0];
  return (
    <div className="auth-wrap">
      <div className="auth-hero">
        <BrandMark />
        <div className="small" style={{ letterSpacing: '.12em', textTransform: 'uppercase', fontWeight: 700, color: 'var(--hero-muted)', marginBottom: 10 }}>{BRAND.name} · {BRAND.tagline}</div>
        <h1>{first ? <>Ahoj {first},<br /><em>vitaj v tíme!</em></> : <>Pozvánka<br /><em>do aplikácie</em></>}</h1>
        {info && <p>{info.trainer_name} ťa pozýva do svojej aplikácie – tréningy, strava a pokrok na jednom mieste.</p>}
      </div>
      <div className="auth-card stack">
        {info === undefined ? <Spinner /> : session && client ? (
          <><p>Už si prihlásený/á a máš prepojený účet.</p><Link to="/k" className="btn btn-primary btn-md">Otvoriť aplikáciu</Link></>
        ) : !info ? (
          <><h2>Pozvánka neplatí</h2><p className="muted">Odkaz je neplatný alebo už bol použitý. Ak už máš účet, jednoducho sa prihlás.</p><Link to="/prihlasenie" className="btn btn-primary btn-md">Prihlásiť sa</Link></>
        ) : done ? (
          <><h2>Skontroluj e-mail 📬</h2><p className="muted">Poslali sme ti potvrdzovací e-mail na <b>{email}</b>. Klikni na odkaz v ňom a potom sa prihlás.</p><Link to="/prihlasenie" className="btn btn-secondary btn-md">Prihlásenie</Link></>
        ) : session && profile?.role === 'client' ? (
          <><h2>Prijať pozvánku</h2><ErrorBox error={error} /><Button variant="primary" onClick={accept} busy={busy}>Prepojiť môj účet</Button></>
        ) : session ? (
          <><p className="muted">Si prihlásený/á ako tréner. Pre registráciu klienta sa odhlás.</p><Button onClick={() => void signOut()}>Odhlásiť sa</Button></>
        ) : (
          <form className="stack" onSubmit={register}>
            <h2>Vytvor si prístup</h2>
            <ErrorBox error={error} />
            <Field label="E-mail"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Heslo" hint="Aspoň 8 znakov"><Input type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <Button variant="primary" type="submit" busy={busy}>Vytvoriť účet</Button>
            <p className="small muted" style={{ textAlign: 'center' }}>Už máš účet? <Link to="/prihlasenie" className="link">Prihlás sa</Link> a otvor odkaz znova.</p>
          </form>
        )}
      </div>
    </div>
  );
}
