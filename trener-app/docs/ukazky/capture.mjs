// Nafotí obrazovky aplikácie s realistickými ukážkovými dátami (iPhone 13, 3×).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
const { createMock, sessionScript } = await import('/home/user/shark-branding-website/trener-app/test/e2e/mock-supabase.mjs');
const OUT = process.argv[2];
const server = spawn('node_modules/.bin/vite', ['preview', '--port', '4173', '--strictPort', '--outDir', 'dist-test'], { cwd: '/home/user/shark-branding-website/trener-app' });
await new Promise((r) => setTimeout(r, 2500));
const iso = (d) => d.toISOString().slice(0, 10);
const TD = iso(new Date());
const dayAgo = (n) => iso(new Date(Date.now() - n * 864e5));
const monday = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); })();
const names = ['Zuzana Malá', 'Janka Veselá', 'Monika Krátka', 'Peter Novák', 'Lucia Bieliková', 'Erika Horná', 'Tomáš Varga', 'Katarína Šimková'];
const clients = names.map((n, i) => ({ id: 'c' + i, trainer_id: 't1', user_id: i < 4 ? 'u' + i : null, full_name: n, email: 'klient@demo.sk', phone: null, status: 'active', cooperation: i === 0 ? 'online' : 'personal',
  goal: ['Schudnúť 5 kg a spevniť postavu', 'Silnejší chrbát', 'Kondícia na leto', 'Návrat po zranení'][i % 4], allergies: i === 0 ? ['orechy'] : [], intolerances: [], mod_training: true, mod_nutrition: true, mod_checkins: false,
  mod_calendar: true, mod_messages: true, mod_progress: true, checkin_weekday: 6, checkin_every_weeks: 0, checkin_start: TD, checkin_metrics: [], checkin_questions: [], height_cm: 168, birth_date: '1993-04-12',
  sex: 'f', activity_level: 1.55, nutrition_goal: 'lose', kcal_override: null, created_at: TD, limitations: i === 0 ? 'Citlivé kríže pri dlhom státí' : null, equipment: 'Posilňovňa' }));
const appts = []; const base = new Date(); base.setHours(0, 0, 0, 0);
for (let n = -21; n < 21; n++) { const day = new Date(base.getTime() + n * 864e5); if (day.getDay() === 0) continue;
  for (let k = 0; k < 8; k++) { const t = new Date(day); t.setHours(7 + k + (k > 3 ? 4 : 0)); const past = t.getTime() < Date.now();
    appts.push({ id: `a${n}_${k}`, trainer_id: 't1', client_id: 'c' + k, kind: k === 5 ? 'online' : 'personal', starts_at: t.toISOString(), duration_min: 60, status: past ? ((n * 3 + k) % 11 === 0 ? 'no_show' : 'completed') : 'scheduled', package_id: 'pk' + k, deducted: past, location: 'Gym Centrum' }); } }
const ex = (id, name, g) => ({ id, trainer_id: null, name, muscle_group: g, equipment: 'činka', video_url: 'https://youtube.com/watch?v=abcdefghijk', instructions: null });
const E = [ex('e1', 'Drep s veľkou činkou', 'nohy'), ex('e2', 'Rumunský mŕtvy ťah', 'zadná strana stehien'), ex('e3', 'Hip thrust', 'zadok'), ex('e4', 'Zakopávanie na stroji', 'zadná strana stehien'), ex('e5', 'Pallof press', 'stred tela')];
const we = (id, w, e, pos, sets, reps, load, extra = {}) => ({ id, workout_id: w, exercise_id: e.id, position: pos, group_type: 'single', group_key: null, group_rounds: null, sets, reps, load_kg: load, load_note: null, rest_sec: 90, tempo: pos === 0 ? '3-1-1-0' : null, rpe: null, rir: 2, notes: null, video_url: null, substitute_exercise_id: null, exercise: e, substitute: null, set_details: null, ...extra });
const plan = { id: 'p0', trainer_id: 't1', client_id: 'c0', is_template: false, name: 'Sila a tvarovanie 4×', description: null, start_date: iso(new Date(new Date(monday).getTime() - 7 * 864e5)), weeks: 6, training_days: [0, 1, 3, 4], status: 'published', published_at: TD, created_at: TD, updated_at: TD };
const planRef = { client_id: 'c0', status: 'published', is_template: false };
const wToday = { id: 'w1', plan_id: 'p0', plan: { ...plan, ...planRef }, week: 2, weekday: 0, position: 0, name: 'Dolná časť A', notes: 'Rozcvička 5 min bicykel + mobilita bokov', scheduled_date: TD, exercises: [
  we('x1', 'w1', E[0], 0, 3, '10', 40, { set_details: [{ reps: '10', load: 40 }, { reps: '8', load: 45 }, { reps: '6', load: 50 }] }),
  we('x2', 'w1', E[1], 1, 3, '10', 35),
  we('x3', 'w1', E[2], 2, 4, '12', 60),
  we('x4', 'w1', E[3], 3, 3, '12', 25, { group_type: 'superset', group_key: 'A' }),
  we('x5', 'w1', E[4], 4, 3, '12/stranu', 10, { group_type: 'superset', group_key: 'A' }),
] };
const lastLog = { id: 'L1', performed_on: dayAgo(7), comment: 'Drep išiel ľahko' };
const setLogs = [[0, 'e1', 40, 10], [1, 'e1', 42.5, 8], [2, 'e1', 47.5, 6], [0, 'e2', 32.5, 10], [0, 'e3', 55, 12]].map(([i, e, kg, r], k) => ({ id: 's' + k, log_id: 'L1', client_id: 'c0', exercise_id: e, set_no: i + 1, reps: r, load_kg: kg, workout_exercise_id: null, exercise_name: null, log: lastLog }));
const fixtures = () => ({
  profiles: [{ id: 't1', role: 'trainer', full_name: 'Mario', email: 'mario@demo.sk' }, { id: 'u0', role: 'client', full_name: 'Zuzana Malá' }],
  clients: structuredClone(clients), appointments: structuredClone(appts), exercises: E,
  training_plans: [plan], plan_workouts: [wToday], workout_exercises: wToday.exercises, workout_logs: [], set_logs: setLogs,
  package_usage: clients.map((c, i) => ({ id: 'pk' + i, client_id: c.id, kind: 'package', name: 'Balík 10 tréningov', sessions_total: 10, sessions_used: [6, 8, 9, 3, 5, 9, 2, 7][i], sessions_left: [4, 2, 1, 7, 5, 1, 8, 3][i], valid_from: dayAgo(40), valid_until: iso(new Date(Date.now() + 50 * 864e5)), price_eur: 250, active: true })),
  payments: [{ id: 'p1', client_id: 'c1', amount_eur: 250, description: 'Balík 10 tréningov', due_date: TD, status: 'paid', paid_on: TD }, { id: 'p3', client_id: 'c3', amount_eur: 1640, description: 'Tréningy', due_date: TD, status: 'paid', paid_on: TD }, { id: 'p2', client_id: 'c4', amount_eur: 250, description: 'Balík 10 tréningov', due_date: dayAgo(5), status: 'unpaid', paid_on: null }],
  messages: [{ id: 'm1', client_id: 'c2', sender_id: 'u2', body: 'Môžem zajtra prísť o hodinu neskôr?', read_at: null, created_at: new Date().toISOString(), kind: 'message' }],
  body_measurements: [
    { id: 'b1', client_id: 'c0', measured_on: dayAgo(62), inbody: true, weight_kg: 74.8, skeletal_muscle_kg: 25.6, fat_mass_kg: 23.4, body_fat_pct: 31.3, visceral_fat_level: 9, bmr_kcal: 1362, inbody_score: 68, created_at: TD },
    { id: 'b2', client_id: 'c0', measured_on: dayAgo(33), inbody: true, weight_kg: 72.1, skeletal_muscle_kg: 26.2, fat_mass_kg: 20.9, body_fat_pct: 29.0, visceral_fat_level: 8, bmr_kcal: 1385, inbody_score: 72, created_at: TD },
    { id: 'b3', client_id: 'c0', measured_on: dayAgo(4), inbody: true, weight_kg: 69.9, skeletal_muscle_kg: 26.9, fat_mass_kg: 18.2, body_fat_pct: 26.0, visceral_fat_level: 7, bmr_kcal: 1410, inbody_score: 77, created_at: TD }],
  calorie_burns: Array.from({ length: 16 }, (_, i) => ({ id: 'cb' + i, client_id: 'c0', trainer_id: 't1', performed_on: dayAgo(3 + Math.round(i * 1.75)), kcal: 380 + (i * 53) % 190, minutes: 60, activity: i % 3 ? 'Silový tréning' : 'Beh', created_at: TD })),
  trainer_settings: [], checkins: [], intake_forms: [], client_notes: [], meal_plans: [], comments: [], message_templates: [], foods: [],
});
const b = await chromium.launch();
async function shot(name, who, path, prep) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'sk-SK', timezoneId: 'Europe/Bratislava' });
  const mock = createMock(fixtures(), { my_package_status: () => [{ name: 'Balík 10 tréningov', sessions_total: 10, sessions_used: 6, sessions_left: 4, valid_until: iso(new Date(Date.now() + 50 * 864e5)), last_date: new Date(Date.now() - 2 * 864e5).toISOString(), last_status: 'completed', next_date: null }] });
  await ctx.route('http://localhost:54321/**', mock.handle);
  await ctx.addInitScript(sessionScript(who === 't' ? { id: 't1', email: 'mario@demo.sk' } : { id: 'u0', email: 'z@x.sk' }));
  await ctx.addInitScript(() => { try { localStorage.setItem('install-hint-hidden', '1'); } catch {} });
  const p = await ctx.newPage();
  await p.goto('http://localhost:4173' + path); await p.waitForTimeout(1600);
  if (prep) await prep(p);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/${name}.png` });
  await ctx.close();
}
await shot('dashboard', 't', '/t');
await shot('calendar', 't', '/t/kalendar', async (p) => { await p.evaluate(() => document.getElementById('h-7')?.scrollIntoView({ block: 'start' })); await p.evaluate(() => window.scrollBy(0, -60)); });
await shot('month', 't', '/t/kalendar', async (p) => { await p.getByRole('tab', { name: 'Mesiac' }).click(); await p.waitForTimeout(500); });
await shot('profile', 't', '/t/klienti/c0');
await shot('inbody', 't', '/t/klienti/c0/pokrok');
await shot('plan', 't', '/t/plan/p0', async (p) => { await p.locator('.workout-card').first().scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -70)); });
await shot('calculator', 't', '/t/klienti/c0/jedalnicek', async (p) => { await p.evaluate(() => window.scrollBy(0, 560)); });
await shot('client-home', 'k', '/k', async (p) => { await p.getByRole('button', { name: 'Predchádzajúci mesiac' }).click(); await p.waitForTimeout(500); });
await shot('client-workout', 'k', '/k/trening/w1');
await shot('client-progress', 'k', '/k/pokrok');
await b.close(); server.kill();
