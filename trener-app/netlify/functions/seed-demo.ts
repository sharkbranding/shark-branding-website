/**
 * Nahrá ukážkové dáta prihlásenému trénerovi (tlačidlo v Nastaveniach).
 * Vytvorí ukážkových klientov peter@demo.sk a jana@demo.sk (heslo Demo1234!) s oddelenými dátami
 * pre osobné tréningy a online koučing.
 */
import { createClient } from '@supabase/supabase-js';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json(405, { error: 'Povolená je iba metóda POST.' });
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_DATABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return json(500, { error: 'Na Netlify chýba SUPABASE_SERVICE_ROLE_KEY.' });
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: u } = await admin.auth.getUser(token);
  if (!u.user) return json(401, { error: 'Neplatné prihlásenie.' });
  const trainerId = u.user.id;
  const { data: profile } = await admin.from('profiles').select('role').eq('id', trainerId).maybeSingle();
  if (profile?.role !== 'trainer') return json(403, { error: 'Iba pre trénera.' });
  const { count } = await admin.from('clients').select('id', { count: 'exact', head: true }).eq('trainer_id', trainerId).in('full_name', ['Peter Novák', 'Jana Horváthová']);
  if (count) return json(409, { error: 'Ukážkové dáta už sú nahraté.' });

  const password = process.env.DEMO_PASSWORD ?? 'Demo1234!';
  async function ensureUser(email: string, fullName: string) {
    const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (data?.user) return data.user.id;
    const { data: p } = await admin.from('profiles').select('id, role').eq('email', email).maybeSingle();
    if (!p || p.role !== 'client') throw new Error(`Účet ${email} sa nedá použiť.`);
    const { data: linked } = await admin.from('clients').select('id').eq('user_id', p.id).maybeSingle();
    if (linked) throw new Error(`Účet ${email} už patrí inému klientovi.`);
    return p.id as string;
  }
  try {
    const peter = await ensureUser('peter@demo.sk', 'Peter Novák');
    const jana = await ensureUser('jana@demo.sk', 'Jana Horváthová');
    for (const [fn, args] of [
      ['seed_demo_trainer', { p_trainer: trainerId }],
      ['seed_demo_personal', { p_trainer: trainerId, p_client_user: peter }],
      ['seed_demo_online', { p_trainer: trainerId, p_client_user: jana }],
    ] as const) {
      const { error } = await admin.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
    }
  } catch (e) {
    return json(500, { error: (e as Error).message });
  }
  return json(200, { ok: true, accounts: ['peter@demo.sk', 'jana@demo.sk'], password });
};
