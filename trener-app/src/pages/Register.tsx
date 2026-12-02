import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase, translateError } from '../lib/supabase';
import { Button, ErrorBox, Field, Input } from '../components/ui';

export default function Register() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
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
      <form className="card auth-card" onSubmit={submit}>
        <div className="card-body stack">
          <h2>Registrácia trénera</h2>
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
