import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { BRAND } from '../lib/brand';
import { supabase, translateError } from '../lib/supabase';
import { Button, ErrorBox, Field, Input } from '../components/ui';

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [allowed, setAllowed] = useState<boolean | null>(BRAND.allowSignup ? true : null);
  useEffect(() => { if (!BRAND.allowSignup) supabase.rpc('trainer_exists').then(({ data, error }) => setAllowed(!error && data === false)); }, []);
  if (allowed === false) return <Navigate to="/prihlasenie" replace />;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) { setError('Heslo musí mať aspoň 8 znakov.'); return; }
    setBusy(true); setError(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password,
      options: { data: { role: 'trainer', full_name: name.trim() }, emailRedirectTo: `${location.origin}/` },
    });
    setBusy(false);
    if (error) setError(translateError(error.message));
    else if (!data.session) setDone(true);
  }
  return (
    <div className="auth-wrap">
      <div className="auth-hero"><h1>Prvé nastavenie<br /><em>účet trénera</em></h1><p>Tento účet bude spravovať klientov, plány a platby.</p></div>
      <form className="auth-card" onSubmit={submit}>
        <div className="stack">
          <h2>Registrácia</h2>
          {done ? <div className="info-box">Skontrolujte e-mail a potvrďte registráciu.</div> : <>
            <ErrorBox error={error} />
            <Field label="Meno a priezvisko"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="E-mail"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Heslo" hint="Aspoň 8 znakov"><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <Button variant="primary" type="submit" busy={busy}>Vytvoriť účet</Button>
          </>}
          <Link to="/prihlasenie" className="small">Späť na prihlásenie</Link>
        </div>
      </form>
    </div>
  );
}
