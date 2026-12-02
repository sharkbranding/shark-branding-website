/**
 * Vytvorí ukážkové účty a dáta v Supabase.
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npm run seed:demo
 *
 * Účty (heslo z DEMO_PASSWORD, predvolene Demo1234!):
 *   mario@demo.sk  – tréner so šablónami, receptami a oboma sadami klientov
 *   peter@demo.sk   – klient na OSOBNÉ TRÉNINGY (balík, termíny, platby; bez jedálnička a check-inov)
 *   jana@demo.sk    – klientka na ONLINE KOUČING (tréningy, jedálniček, check-iny)
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_PASSWORD ?? 'Demo1234!';
if (!url || !key) {
  console.error('Nastavte SUPABASE_URL a SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}
const admin = createClient(url, key, { auth: { persistSession: false } });

async function ensureUser(email, role, fullName) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName },
    app_metadata: role === 'trainer' ? { role } : {} });
  if (data?.user) return data.user.id;
  const { data: p } = await admin.from('profiles').select('id').eq('email', email).maybeSingle();
  if (p) return p.id;
  throw new Error(`Účet ${email}: ${error?.message}`);
}

const trainer = await ensureUser('mario@demo.sk', 'trainer', 'Mario');
const { count } = await admin.from('clients').select('id', { count: 'exact', head: true }).eq('trainer_id', trainer);
if (count && !process.argv.includes('--force')) {
  console.log('Ukážkový tréner už má klientov – preskakujem (použite --force pre opätovné vloženie).');
  process.exit(0);
}
const peter = await ensureUser('peter@demo.sk', 'client', 'Peter Novák');
const jana = await ensureUser('jana@demo.sk', 'client', 'Jana Horváthová');

for (const [fn, args] of [
  ['seed_demo_trainer', { p_trainer: trainer }],
  ['seed_demo_personal', { p_trainer: trainer, p_client_user: peter }],
  ['seed_demo_online', { p_trainer: trainer, p_client_user: jana }],
]) {
  const { error } = await admin.rpc(fn, args);
  if (error) { console.error(fn, error.message); process.exit(1); }
  console.log('✓', fn);
}
console.log(`\nHotovo. Prihlásenie: mario@demo.sk / peter@demo.sk / jana@demo.sk, heslo ${password}`);
