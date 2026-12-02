import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, translateError } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { Button, ErrorBox, Field, Input, Spinner } from '../components/ui';

/** Po kliknutí na pozvánku alebo obnovu hesla si používateľ nastaví heslo. */
export default function SetPassword() {
  const { session, loading, refresh } = useAuth();
  const nav = useNavigate();
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <Spinner />;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) { setError('Heslo musí mať aspoň 8 znakov.'); return; }
    if (password !== password2) { setError('Heslá sa nezhodujú.'); return; }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) { setError(translateError(error.message)); return; }
    await refresh();
    nav('/');
  }
  return (
    <div className="auth-wrap">
      <div className="auth-hero"><h1>Vitaj!<br /><em>Nastav si heslo.</em></h1></div>
      <form className="auth-card" onSubmit={submit}>
        <div className="stack">
          <h2>Nastavenie hesla</h2>
          {!session ? <p className="muted">Odkaz je neplatný alebo vypršal. Požiadajte trénera o novú pozvánku.</p> : <>
            <p className="muted">Vitajte! Zvoľte si heslo, ktorým sa budete prihlasovať.</p>
            <ErrorBox error={error} />
            <Field label="Nové heslo"><Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <Field label="Zopakujte heslo"><Input type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} /></Field>
            <Button variant="primary" type="submit" busy={busy}>Uložiť heslo</Button>
          </>}
        </div>
      </form>
    </div>
  );
}
