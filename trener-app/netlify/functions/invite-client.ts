/**
 * Pozvánka klienta do klientskej zóny (Netlify Function).
 * Overí, že volajúci je tréner a klient mu patrí, vytvorí účet klienta cez Supabase Auth
 * (e-mail s odkazom na nastavenie hesla), prepojí ho so záznamom klienta a sprístupní vstupný dotazník.
 * Service role kľúč je iba na serveri (premenná SUPABASE_SERVICE_ROLE_KEY).
 */
import { createClient } from '@supabase/supabase-js';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json(405, { error: 'Povolená je iba metóda POST.' });
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_DATABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return json(500, { error: 'Server nemá nastavené SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY.' });

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Chýba prihlásenie.' });

  let body: { clientId?: string; withIntake?: boolean };
  try { body = await req.json(); } catch { return json(400, { error: 'Neplatná požiadavka.' }); }
  if (!body.clientId) return json(400, { error: 'Chýba klient.' });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. kto volá?
  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return json(401, { error: 'Neplatné prihlásenie.' });
  const trainerId = userData.user.id;
  const { data: profile } = await admin.from('profiles').select('role').eq('id', trainerId).maybeSingle();
  if (profile?.role !== 'trainer') return json(403, { error: 'Pozvánky môže posielať iba tréner.' });

  // 2. patrí klient trénerovi?
  const { data: client } = await admin.from('clients').select('*').eq('id', body.clientId).eq('trainer_id', trainerId).maybeSingle();
  if (!client) return json(404, { error: 'Klient neexistuje.' });
  if (!client.email) return json(400, { error: 'Klient nemá vyplnený e-mail.' });
  if (client.user_id) return json(409, { error: 'Klient už má aktívny účet.' });

  const origin = process.env.SITE_URL ?? process.env.URL ?? new URL(req.url).origin;
  const redirectTo = `${origin.replace(/\/$/, '')}/nastavit-heslo`;
  const email = String(client.email).trim().toLowerCase();

  // 3. pozvánka (nový účet) alebo prepojenie existujúceho klientskeho účtu
  let userId: string | null = null;
  const invite = await admin.auth.admin.inviteUserByEmail(email, { data: { role: 'client', full_name: client.full_name }, redirectTo });
  if (invite.data?.user) {
    userId = invite.data.user.id;
  } else {
    // účet s týmto e-mailom už existuje
    const { data: existing } = await admin.from('profiles').select('id, role').eq('email', email).maybeSingle();
    if (!existing) return json(400, { error: invite.error?.message ?? 'Pozvánku sa nepodarilo odoslať.' });
    if (existing.role !== 'client') return json(409, { error: 'Tento e-mail patrí účtu trénera.' });
    const { data: linked } = await admin.from('clients').select('id').eq('user_id', existing.id).maybeSingle();
    if (linked) return json(409, { error: 'Tento e-mail je už prepojený s iným klientom.' });
    userId = existing.id;
    await admin.auth.resetPasswordForEmail(email, { redirectTo });
  }

  const { error: updErr } = await admin.from('clients').update({ user_id: userId, invited_at: new Date().toISOString() }).eq('id', client.id);
  if (updErr) return json(500, { error: updErr.message });

  if (body.withIntake) {
    const { data: intake } = await admin.from('intake_forms').select('status').eq('client_id', client.id).maybeSingle();
    if (!intake) {
      await admin.from('intake_forms').insert({ trainer_id: trainerId, client_id: client.id, status: 'sent', answers: {} });
    }
  }
  return json(200, { ok: true });
};
