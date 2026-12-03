/**
 * UI test v prehliadači (Playwright) proti napodobenému Supabase API.
 * Spustenie: npm run test:ui  (zostaví aplikáciu s testovacou adresou a spustí vite preview)
 * Overuje: úpravu budúceho týždňa, prepočet jedálnička po zmene gramáže, upozornenie na alergén,
 * zápis tréningu klientom na mobile a prehľad trénera.
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { createMock, sessionScript } from './mock-supabase.mjs';

const BASE = 'http://localhost:4173';
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
const TODAY = iso(new Date());
const MONDAY = addDays(TODAY, -((new Date().getDay() + 6) % 7));

const TRAINER = { id: '00000000-0000-0000-0000-0000000000t1', email: 'mario@demo.sk' };
const CLIENT_USER = { id: '00000000-0000-0000-0000-0000000000c1', email: 'jana@demo.sk' };

function fixtures() {
  const client = {
    id: 'cl1', trainer_id: TRAINER.id, user_id: CLIENT_USER.id, full_name: 'Jana Horváthová', email: 'jana@demo.sk', phone: null, birth_date: null, height_cm: 168,
    status: 'active', cooperation: 'online', goal: 'Schudnúť 6 kg', experience: null, availability: null, equipment: 'Posilňovňa', limitations: 'Citlivé kríže',
    food_preferences: 'Ryby áno', allergies: ['orechy'], intolerances: ['laktóza'], mod_training: true, mod_nutrition: true, mod_checkins: true, mod_calendar: true,
    mod_messages: true, mod_progress: true, checkin_weekday: 6, checkin_every_weeks: 1, checkin_start: addDays(MONDAY, -14), checkin_metrics: ['weight', 'energy'],
    checkin_questions: [], invited_at: null, created_at: TODAY,
  };
  const ex = (id, name) => ({ id, trainer_id: null, name, muscle_group: 'nohy', equipment: 'veľká činka', video_url: null, instructions: 'Chrbát rovno.' });
  const exercises = [ex('e1', 'Drep s veľkou činkou'), ex('e2', 'Rumunský mŕtvy ťah')];
  const we = (id, workout_id, e, pos, sets, load) => ({ id, workout_id, exercise_id: e.id, position: pos, group_type: 'single', group_key: null, group_rounds: null, sets, reps: '8',
    load_kg: load, load_note: null, rest_sec: 120, tempo: null, rpe: null, rir: 2, notes: null, video_url: null, substitute_exercise_id: null, exercise: e, substitute: null });
  const plan = { id: 'p1', trainer_id: TRAINER.id, client_id: 'cl1', is_template: false, name: 'Horná / dolná', description: null, start_date: addDays(MONDAY, -7), weeks: 4,
    training_days: [0, 3], status: 'published', published_at: TODAY, created_at: TODAY, updated_at: TODAY };
  const planRef = { client_id: 'cl1', status: 'published', is_template: false };
  const workouts = [
    { id: 'w-cur', plan: planRef, plan_id: 'p1', week: 2, weekday: 0, position: 0, name: 'Dolná A', notes: null, scheduled_date: MONDAY, exercises: [we('we1', 'w-cur', exercises[0], 0, 3, 60)] },
    { id: 'w-next', plan: planRef, plan_id: 'p1', week: 3, weekday: 0, position: 0, name: 'Dolná A', notes: null, scheduled_date: addDays(MONDAY, 7), exercises: [we('we2', 'w-next', exercises[0], 0, 3, 62.5), we('we3', 'w-next', exercises[1], 1, 3, 50)] },
    { id: 'w-today', plan_id: 'p1', week: 2, weekday: 3, position: 0, name: 'Dnešný tréning', notes: 'Rozcvička 5 min', scheduled_date: TODAY, plan,
      exercises: [we('we4', 'w-today', exercises[0], 0, 2, 60)] },
  ];
  const foods = [
    { id: 'f-rice', trainer_id: null, name: 'Ryža basmati', category: 'obilniny', basis: '100g', portion_name: null, portion_grams: null, kcal: 351, protein: 8, fat: 0.8, carbs: 77, values_state: 'raw', cooked_ratio: 2.6, allergens: [] },
    { id: 'f-ch', trainer_id: null, name: 'Kuracie prsia', category: 'mäso', basis: '100g', portion_name: null, portion_grams: null, kcal: 110, protein: 23.1, fat: 1.2, carbs: 0, values_state: 'raw', cooked_ratio: 0.75, allergens: [] },
    { id: 'f-alm', trainer_id: null, name: 'Mandle', category: 'orechy', basis: '100g', portion_name: null, portion_grams: null, kcal: 579, protein: 21.2, fat: 49.9, carbs: 21.6, values_state: 'raw', cooked_ratio: null, allergens: ['orechy'] },
  ];
  const mealPlan = { id: 'mp1', trainer_id: TRAINER.id, client_id: 'cl1', is_template: false, name: 'Jedálniček – redukcia', mode: 'both', status: 'draft', start_date: TODAY, end_date: null,
    training_kcal: 1800, training_protein: 130, training_fat: 60, training_carbs: 180, rest_kcal: 1600, rest_protein: 130, rest_fat: 60, rest_carbs: 140, notes: null, published_at: null, updated_at: TODAY };
  const mealDays = [{ id: 'd1', plan_id: 'mp1', position: 0, name: 'Tréningový deň', day_type: 'training', weekdays: [0, 3], meals: [
    { id: 'm1', day_id: 'd1', position: 0, name: 'Obed', time_label: '12:00', servings: 1, instructions: null, note: null, alternative: null, items: [
      { id: 'i1', meal_id: 'm1', food_id: 'f-rice', grams: 60, state: 'raw', position: 0, note: null, substitute_food_id: null, substitute_grams: null },
      { id: 'i2', meal_id: 'm1', food_id: 'f-ch', grams: 150, state: 'raw', position: 1, note: null, substitute_food_id: null, substitute_grams: null },
      { id: 'i3', meal_id: 'm1', food_id: 'f-alm', grams: 20, state: 'raw', position: 2, note: null, substitute_food_id: null, substitute_grams: null },
    ] }] }];
  return {
    profiles: [{ id: TRAINER.id, role: 'trainer', full_name: 'Mario', email: TRAINER.email }, { id: CLIENT_USER.id, role: 'client', full_name: 'Jana Horváthová', email: CLIENT_USER.email }],
    clients: [client, { ...client, id: 'cl2', user_id: null, full_name: 'Zuzana Malá', email: null, allergies: [], intolerances: [], cooperation: 'personal' }], exercises, training_plans: [plan], plan_workouts: workouts, workout_exercises: workouts.flatMap((w) => w.exercises),
    workout_logs: [], set_logs: [{ id: 's-old', log_id: 'l-old', exercise_id: 'e1', client_id: 'cl1', set_no: 1, reps: 8, load_kg: 57.5, workout_exercise_id: 'we-old', exercise_name: 'Drep', rpe: null, note: null, log: { id: 'l-old', performed_on: addDays(MONDAY, -7), comment: 'Ľahké' } }],
    foods, meal_plans: [mealPlan], meal_days: mealDays, intake_forms: [], trainer_settings: [{ trainer_id: TRAINER.id, business_name: null, rule_missed_workouts: 2, rule_checkin_overdue_days: 1, rule_plan_end_days: 7, rule_package_low: 2, rule_payment_overdue: true, iban: 'SK3112000000198742637541', account_name: 'Mario Tréner' }], appointments: [{ id: 'a1', trainer_id: TRAINER.id, client_id: 'cl2', kind: 'personal', starts_at: new Date(Date.now() - 3600e3).toISOString(), duration_min: 60, status: 'scheduled', location: null, note: null, package_id: null, deducted: false }],
    checkins: [], messages: [], package_usage: [{ id: 'pk1', client_id: 'cl1', kind: 'package', name: 'Balík 10 tréningov', sessions_total: 10, sessions_used: 6, sessions_left: 4, valid_from: addDays(TODAY, -30), valid_until: addDays(TODAY, 30), price_eur: 300, active: true }],
    calorie_burns: [],
    documents: [{ id: 'doc1', trainer_id: TRAINER.id, title: 'DOMA FIT – domáci tréningový program', description: '10-týždňový program', path: `${TRAINER.id}/docs/x.pdf`, price_eur: 39.99, template_plan_id: 'p1', created_at: TODAY }],
    document_access: [],
    body_measurements: [
      { id: 'ib1', trainer_id: TRAINER.id, client_id: 'cl1', measured_on: addDays(TODAY, -35), inbody: true, weight_kg: 74.0, skeletal_muscle_kg: 28.9, fat_mass_kg: 22.5, body_fat_pct: 30.4, visceral_fat_level: 8, bmr_kcal: 1420, inbody_score: 71, created_at: TODAY },
      { id: 'ib2', trainer_id: TRAINER.id, client_id: 'cl1', measured_on: addDays(TODAY, -5), inbody: true, weight_kg: 72.4, skeletal_muscle_kg: 29.6, fat_mass_kg: 20.3, body_fat_pct: 28.0, visceral_fat_level: 7, bmr_kcal: 1445, inbody_score: 75, created_at: TODAY },
    ], payments: [], client_notes: [], message_templates: [], comments: [],
  };
}

const server = spawn('node_modules/.bin/vite', ['preview', '--port', '4173', '--strictPort', '--outDir', 'dist-test'], { stdio: 'pipe' });
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => { if (String(d).includes('4173')) res(); });
  server.on('exit', (c) => rej(new Error('vite preview skončil ' + c)));
  setTimeout(() => rej(new Error('vite preview nenaštartoval')), 20000);
});

async function wideElements(page) {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const out = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.right > W + 1 || r.left < -1)) {
        // prvky vo vnútri vodorovne posúvateľných pásov sú v poriadku
        let p = el.parentElement, scroller = false;
        while (p) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') { scroller = p !== document.body && p !== document.documentElement; if (scroller) break; } p = p.parentElement; }
        if (!scroller) out.push(`${el.tagName}.${el.className}`.slice(0, 80) + ` [${Math.round(r.left)}–${Math.round(r.right)}]`);
      }
    }
    return { scrollW: document.documentElement.scrollWidth, W, out: out.slice(0, 8) };
  });
}

const browser = await chromium.launch(process.env.OCR && process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' }, args: ['--ignore-certificate-errors'] } : {});
const results = [];
async function scenario(name, user, viewport, fn, colorScheme = 'light', patch = null) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const ctx = await browser.newContext({ viewport, locale: 'sk-SK', timezoneId: 'Europe/Bratislava', colorScheme, ...(viewport.width < 500 ? { isMobile: true, hasTouch: true } : {}) });
  const fx = fixtures();
  if (patch) patch(fx);
  const mock = createMock(fx, {
    shift_workouts: () => 2,
    add_doma_fit_template: () => 'tpl-df',
    add_strong_body_template: () => 'tpl-sb',
    copy_training_plan: () => 'plan-new',
    add_default_habits: () => 3,
    set_photo_consent: () => null,
    my_payment_account: () => [{ iban: 'SK3112000000198742637541', account_name: 'Mario Tréner' }],
    invite_info: () => [{ client_name: 'Zuzana Malá', client_email: 'zuzka@x.sk', trainer_name: 'Mario' }],
    my_package_status: () => [{ name: 'Balík 10 tréningov', sessions_total: 10, sessions_used: 6, sessions_left: 4, valid_until: addDays(TODAY, 30), last_date: new Date().toISOString(), last_status: 'completed', next_date: null }],
  });
  await ctx.route('http://localhost:54321/**', mock.handle);
  if (user) await ctx.addInitScript(sessionScript(user));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); if (process.env.DBG) console.log(e.stack?.slice(0, 800)); });
  try {
    await fn(page, mock);
    assert.deepEqual(errors, [], 'chyby v prehliadači');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, '-')}.png`, fullPage: true });
    results.push(['✓', name]);
  } catch (e) {
    await page.screenshot({ path: `test/e2e/fail-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
    results.push(['✗', name, e.message]);
  } finally {
    await ctx.close();
  }
}

await scenario('prehľad trénera a rýchle akcie', TRAINER, { width: 1280, height: 900 }, async (page) => {
  await page.goto(`${BASE}/t`);
  await page.getByText('Pridať klienta').first().waitFor();
  for (const t of ['Vytvoriť tréning', 'Vytvoriť jedálniček', 'Zapísať platbu', 'Dnešný rozpis', 'Treba vybaviť', 'Tržby v mesiaci']) await page.getByText(t).first().waitFor();
  await page.getByText('Dnešný tréning').first().waitFor(); // tréning klienta naplánovaný na dnes
});

await scenario('tréner upraví budúci týždeň a presunie ho', TRAINER, { width: 1400, height: 1000 }, async (page, mock) => {
  await page.goto(`${BASE}/t/plan/p1`);
  await page.getByRole('button', { name: /3\. týždeň/ }).click();
  await page.getByText('Budúci týždeň').waitFor();
  await page.getByText(/Naposledy .*57,?5? kg × 8|Naposledy .*57.5 kg × 8/).first().waitFor();
  const sets = page.locator('.ex-row').first().getByLabel('Série');
  await sets.fill('5');
  await sets.blur();
  await page.waitForTimeout(300);
  const patch = mock.writes.find((w) => w.method === 'PATCH' && w.table === 'workout_exercises');
  assert.ok(patch, 'PATCH workout_exercises neodoslaný');
  assert.deepEqual(patch.body, { sets: 5 });
  assert.equal(patch.filters.id, 'eq.we2');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Presunúť týždeň' }).click();
  await page.getByRole('dialog').getByLabel('O koľko dní').fill('2');
  await page.getByRole('dialog').getByRole('button', { name: 'Presunúť' }).click();
  await page.waitForTimeout(300);
  const rpc = mock.writes.find((w) => w.method === 'RPC' && w.table === 'shift_workouts');
  assert.deepEqual(rpc.body, { p_plan: 'p1', p_days: 2, p_week: 3, p_workout: null, p_from_week: null });
});

await scenario('jedálniček sa prepočíta po zmene gramáže a upozorní na alergén', TRAINER, { width: 1400, height: 1000 }, async (page, mock) => {
  await page.goto(`${BASE}/t/jedalnicek/mp1`);
  const total = page.getByTestId('meal-total-m1');
  // 60 g ryže (210,6) + 150 g kuracieho (165) + 20 g mandlí (115,8) = 491 kcal
  await total.getByText('491 kcal').waitFor();
  await page.getByText('⚠ orechy').first().waitFor();
  const grams = page.getByLabel('Gramáž Ryža basmati');
  await grams.fill('100');
  // bez uloženia sa hneď prepočíta jedlo aj deň: 351 + 165 + 115,8 = 632 kcal
  await total.getByText('632 kcal').waitFor();
  await page.locator('.stat-value', { hasText: '632' }).waitFor();
  await grams.blur();
  await page.waitForTimeout(300);
  const patch = mock.writes.find((w) => w.method === 'PATCH' && w.table === 'meal_items');
  assert.deepEqual(patch.body, { grams: 100 });
  assert.equal(patch.filters.id, 'eq.i1');
  // zmena stavu na pripravené: 100 g varenej ryže = 38,5 g surovej → 135 kcal
  await page.locator('tr', { hasText: 'Ryža basmati' }).locator('select').selectOption('cooked');
  await total.getByText('416 kcal').waitFor();
});

await scenario('klient na mobile zapíše tréning', CLIENT_USER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/k`);
  await page.getByText('Dnešný tréning').waitFor();
  await page.getByRole('link', { name: /Začať tréning/ }).first().click();
  await page.getByText('Rozcvička 5 min').waitFor();
  await page.getByLabel('Drep s veľkou činkou séria 1 kg').fill('62,5');
  await page.getByLabel('Drep s veľkou činkou séria 2 opakovania').fill('7');
  await page.getByPlaceholder('Ako sa ti cvičilo').fill('Super tréning');
  await page.getByLabel('Spálené kalórie').fill('430');
  await page.getByRole('button', { name: 'Označiť ako splnený' }).click();
  await page.waitForURL(`${BASE}/k/trening`);
  const log = mock.writes.find((w) => w.method === 'POST' && w.table === 'workout_logs');
  assert.equal(log.body.completed, true);
  assert.equal(log.body.workout_id, 'w-today');
  assert.equal(log.body.comment, 'Super tréning');
  const sets = mock.writes.find((w) => w.method === 'POST' && w.table === 'set_logs').body;
  assert.deepEqual(sets.map((s) => [s.set_no, s.reps, s.load_kg]), [[1, 8, 62.5], [2, 7, 60]]);
  const burn = mock.writes.find((w) => w.method === 'POST' && w.table === 'calorie_burns');
  assert.equal(burn.body.kcal, 430);
  assert.equal(burn.body.workout_log_id, log.body.id ?? mock.tables.workout_logs[0].id);
});

await scenario('klient nevidí zónu trénera', CLIENT_USER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/t/klienti`);
  await page.waitForURL(`${BASE}/k`);
});

await scenario('prihlasovacia obrazovka', null, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/prihlasenie`);
  await page.getByText('Mario · osobný tréner').waitFor();
  await page.getByRole('button', { name: 'Prihlásiť sa' }).waitFor();
  assert.equal(await page.getByText('Registrácia trénera').count(), 0, 'registrácia trénerov má byť skrytá');
});

await scenario('mobilná aplikácia trénera', TRAINER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/t`);
  await page.getByText('Na vybavenie').waitFor();
  await page.locator('.bottom-nav').getByRole('button', { name: 'Viac' }).click();
  await page.getByText('Platby a balíky').waitFor();
  await page.getByText('Knižnica cvikov, potravín a šablón').click();
  await page.waitForURL(`${BASE}/t/kniznica`);
  await page.locator('.bottom-nav').getByRole('link', { name: 'Klienti' }).click();
  await page.getByText('Jana Horváthová').first().click();
  await page.waitForURL(/\/t\/klienti\/cl1/);
  await page.getByText('Citlivé kríže').waitFor();
}, 'dark');

await scenario('manifest a inštalovateľnosť', null, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/prihlasenie`);
  const m = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json();
  assert.equal(m.short_name, 'Mario');
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.sizes === '512x512'));
  const sw = await page.request.get(`${BASE}/sw.js`);
  assert.equal(sw.status(), 200);
});

await scenario('kalendár: dochádzka jedným ťuknutím a nový klient podľa mena', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/kalendar`);
  await page.getByText('Zuzana Malá').first().waitFor();
  // okno existujúceho termínu sa zmestí na displej iPhonu
  await page.locator('.slot-main').first().click();
  const m = await page.locator('.modal').boundingBox();
  const inner = await page.locator('.modal-body').evaluate((e) => [e.scrollWidth, e.clientWidth]);
  assert.ok(m.x >= 0 && m.x + m.width <= 391 && inner[0] <= inner[1], `okno termínu presahuje: ${JSON.stringify([m, inner])}`);
  await page.keyboard.press('Escape');
  // force: Playwright pri posúvaní umiestni tlačidlo pod plávajúcu spodnú navigáciu (len artefakt testu)
  await page.getByRole('button', { name: 'Prišiel', exact: true }).click({ force: true });
  await page.getByText(/prišiel\/a – odpočítané/).waitFor();
  const att = mock.writes.find((w) => w.method === 'PATCH' && w.table === 'appointments');
  assert.deepEqual(att.body, { status: 'completed', deducted: true });
  await page.getByRole('button', { name: 'voľné' }).first().click();
  await page.getByLabel('Klient').fill('Zuzka');
  await page.getByText('+ Nový klient „Zuzka“').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Uložiť' }).click();
  await page.waitForTimeout(400);
  const newClient = mock.writes.find((w) => w.method === 'POST' && w.table === 'clients');
  assert.equal(newClient.body.full_name, 'Zuzka');
  const appt = mock.writes.find((w) => w.method === 'POST' && w.table === 'appointments');
  assert.equal(appt.body[0].client_id, mock.tables.clients.find((c) => c.full_name === 'Zuzka').id);
});

await scenario('kalendár: mesačný pohľad', TRAINER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/t/kalendar`);
  await page.getByRole('tab', { name: 'Mesiac' }).click();
  await page.getByText('termínov v mesiaci').waitFor();
  assert.ok(await page.locator('.mg-day').count() >= 28);
  assert.equal(await page.locator('.mg-day.is-today .mg-count').innerText(), '1', 'počet tréningov dnes');
  const r = await wideElements(page);
  assert.ok(r.scrollW <= r.W, 'mesiac presahuje displej');
  await page.locator('.mg-day.is-today').click();
  await page.getByText('Zuzana Malá').first().waitFor();
});

await scenario('profil klienta: dnes prišla, váha', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/klienti/cl1`);
  await page.getByText('z 10 zostáva').waitFor();
  await page.getByRole('button', { name: '✓ Dnes prišiel/a' }).click();
  await page.waitForTimeout(400);
  const post = mock.writes.find((w) => w.method === 'POST' && w.table === 'appointments');
  assert.equal(post.body.status, 'completed');
  assert.equal(post.body.package_id, 'pk1');
  await page.getByPlaceholder('napr. 72,4').fill('71,6');
  await page.getByRole('button', { name: 'Zapísať', exact: true }).click();
  await page.waitForTimeout(300);
  const w = mock.writes.find((x) => x.method === 'POST' && x.table === 'body_measurements');
  assert.equal(w.body.weight_kg, 71.6);
});

await scenario('InBody: tréner zapíše meranie', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/klienti/cl1`);
  await page.getByText('Kostrová svalová hmota').first().waitFor();
  await page.getByText('+0,7 kg').first().waitFor(); // svaly 28,9 → 29,6 kg (zelené)
  await page.getByRole('button', { name: 'Nové meranie' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Hmotnosť').fill('71,8');
  await dlg.getByLabel('Kostrová svalová hmota').fill('30,1');
  await dlg.getByLabel('Tuková hmota').fill('19,5');
  await dlg.getByRole('button', { name: 'Uložiť meranie' }).click();
  await page.waitForTimeout(400);
  const w = mock.writes.find((x) => x.method === 'POST' && x.table === 'body_measurements');
  assert.equal(w.body.inbody, true);
  assert.equal(w.body.skeletal_muscle_kg, 30.1);
  assert.equal(w.body.body_fat_pct, 27.2); // dopočítané 19,5 / 71,8
});

await scenario('InBody: z PDF sa hodnoty vyplnia samé', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/klienti/cl1`);
  await page.getByRole('button', { name: 'Nové meranie' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Vybrať fotku alebo PDF').setInputFiles(new URL('./fixtures/inbody.pdf', import.meta.url).pathname);
  await dlg.getByText(/Načítal som 1\d hodnôt/).waitFor({ timeout: 20000 });
  assert.equal(await dlg.getByLabel('Hmotnosť').inputValue(), '66,6');
  assert.equal(await dlg.getByLabel('Kostrová svalová hmota').inputValue(), '24,5');
  assert.equal(await dlg.getByLabel('Percento tuku').inputValue(), '32,3');
  assert.equal(await dlg.getByLabel('InBody skóre').inputValue(), '72');
  await dlg.getByRole('button', { name: 'Uložiť meranie' }).click();
  await page.waitForTimeout(600);
  const w = mock.writes.find((x) => x.method === 'POST' && x.table === 'body_measurements');
  assert.equal(w.body.measured_on, '2026-11-20');
  assert.equal(w.body.visceral_fat_level, 8);
  assert.equal(w.body.bmr_kcal, 1366);
});

if (process.env.OCR) await scenario('InBody: z fotky sa hodnoty vyplnia samé (OCR, potrebuje internet)', TRAINER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/t/klienti/cl1`);
  await page.getByRole('button', { name: 'Nové meranie' }).click();
  const dlg = page.getByRole('dialog');
  // INBODY_FILE = vlastný výpis na vyskúšanie (vypíše, čo sa vyplnilo; nič sa neukladá)
  await dlg.getByLabel('Vybrať fotku alebo PDF').setInputFiles(process.env.INBODY_FILE || new URL('./fixtures/inbody-foto.jpg', import.meta.url).pathname);
  await dlg.getByText(/Načítal som/).waitFor({ timeout: 180000 });
  if (process.env.INBODY_FILE) {
    for (const l of ['Hmotnosť', 'Kostrová svalová hmota', 'Tuková hmota', 'Percento tuku', 'Viscerálny tuk (úroveň)', 'Bazálny metabolizmus', 'InBody skóre', 'Celková voda v tele', 'Bielkoviny', 'Minerály', 'Pomer pás / boky', 'Dátum merania'])
      console.log('   ', l, '=', await dlg.getByLabel(l, { exact: true }).inputValue());
    return;
  }
  const want = { 'Hmotnosť': '66,6', 'Kostrová svalová hmota': '24,5', 'Tuková hmota': '21,5', 'Percento tuku': '32,3', 'Viscerálny tuk (úroveň)': '8',
    'Bazálny metabolizmus': '1366', 'InBody skóre': '72', 'Celková voda v tele': '33,1', 'Bielkoviny': '8,9', 'Minerály': '3,12', 'Pomer pás / boky': '0,89' };
  for (const [l, v] of Object.entries(want)) assert.equal(await dlg.getByLabel(l, { exact: true }).inputValue(), v, l);
});

await scenario('klient vidí svoje InBody', CLIENT_USER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/k/pokrok`);
  await page.getByText('Kostrová svalová hmota').first().waitFor();
  assert.equal(await page.getByRole('button', { name: 'Nové meranie' }).count(), 0, 'klient nemá zapisovať InBody');
});

await scenario('štítok Netlify neprekrýva tlačidlá', TRAINER, { width: 390, height: 844 }, async (page) => {
  // napodobený štítok „Powered by Netlify“ ako na bezplatnom pláne
  await page.addInitScript(() => window === window.top && document.addEventListener('DOMContentLoaded', () => {
    const f = document.createElement('iframe'); f.title = 'Powered by Netlify';
    f.style.cssText = 'position:fixed;bottom:0;right:0;width:216px;height:62px;border:0;z-index:2147483645;background:#123';
    document.body.appendChild(f);
  }));
  const free = async (loc) => {
    const b = await loc.boundingBox();
    return page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName !== 'IFRAME', [b.x + b.width - 10, b.y + b.height / 2]);
  };
  await page.goto(`${BASE}/t`);
  await page.getByRole('button', { name: 'Zapísať platbu' }).click();
  { const m = await page.locator('.modal').boundingBox(); assert.ok(m.x >= 0 && m.x + m.width <= 391, 'okno platby presahuje'); }
  assert.ok(await free(page.getByRole('dialog').getByRole('button', { name: 'Uložiť' })), 'Uložiť je pod štítkom');
  await page.keyboard.press('Escape');
  assert.ok(await free(page.locator('.bottom-nav').getByRole('button', { name: 'Viac' })), 'menu je pod štítkom');
});

for (const [who, user, paths] of [
  ['tréner', TRAINER, ['/t', '/t/klienti', '/t/klienti/cl1', '/t/klienti/cl1/treningy', '/t/klienti/cl1/platby', '/t/kalendar', '/t/spravy', '/t/platby', '/t/kniznica', '/t/nastavenia', '/t/plan/p1', '/t/jedalnicek/mp1']],
  ['klient', CLIENT_USER, ['/k', '/k/trening', '/k/trening/w-today', '/k/jedalnicek', '/k/pokrok', '/k/checkin', '/k/spravy']],
]) {
  await scenario(`mobil bez vodorovného posúvania – ${who}`, user, { width: 390, height: 844 }, async (page) => {
    const bad = [];
    for (const path of paths) {
      await page.goto(`${BASE}${path}`);
      await page.waitForTimeout(700);
      const r = await wideElements(page);
      if (r.scrollW > r.W || r.out.length) bad.push(`${path}: šírka ${r.scrollW}/${r.W} ${r.out.join(', ')}`);
    }
    assert.deepEqual(bad, []);
  });
}

await scenario('progresia: +2,5 kg na budúci týždeň', TRAINER, { width: 1400, height: 1000 }, async (page, mock) => {
  await page.goto(`${BASE}/t/plan/p1`);
  await page.getByRole('button', { name: /3\. týždeň/ }).click();
  await page.getByRole('button', { name: 'Progresia' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Použiť' }).click();
  await page.getByText('Upravené cviky: 2').waitFor();
  const p = mock.writes.filter((w) => w.method === 'PATCH' && w.table === 'workout_exercises');
  assert.deepEqual(p.map((x) => [x.filters.id, x.body.load_kg]).sort(), [['eq.we2', 65], ['eq.we3', 52.5]]);
});

await scenario('rôzna váha v sériách a zápis trénerom', TRAINER, { width: 1400, height: 1000 }, async (page, mock) => {
  await page.goto(`${BASE}/t/plan/p1`);
  await page.getByRole('button', { name: /3\. týždeň/ }).click();
  await page.getByRole('button', { name: '+ Rôzna váha v sériách' }).first().click();
  await page.getByLabel('Séria 3 kg').fill('');
  await page.getByLabel('Séria 3 kg').pressSequentially('67,5', { delay: 40 }); // písanie po znakoch – čiarka nesmie zmiznúť
  assert.equal(await page.getByLabel('Séria 3 kg').inputValue(), '67,5');
  await page.getByLabel('Séria 3 kg').blur();
  await page.waitForTimeout(300);
  const p = mock.writes.filter((w) => w.method === 'PATCH' && w.table === 'workout_exercises' && w.body.set_details).pop();
  assert.deepEqual(p.body.set_details.map((d) => d.load), [62.5, 62.5, 67.5]);
  assert.equal(p.body.sets, 3);
  await page.getByRole('button', { name: 'Zapísať výsledky' }).first().click();
  await page.getByText('Zapisuješ tréning za klienta').waitFor();
  await page.getByLabel('Drep s veľkou činkou séria 3 kg').waitFor();
  assert.equal(await page.getByLabel('Drep s veľkou činkou séria 3 kg').inputValue(), '67,5');
});

await scenario('kalkulačka kalórií a vlastné kalórie trénera', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/klienti/cl1/jedalnicek`);
  await page.getByText('Kalkulačka kalórií').waitFor();
  await page.getByLabel('Pohlavie').selectOption('f');
  await page.getByLabel('Dátum narodenia').fill('1994-05-10');
  await page.getByText('Denný výdaj').waitFor();          // výška 168 a váha 72,4 z posledného merania
  await page.getByText('BMI').first().waitFor();
  await page.getByLabel('Vlastné kalórie (prepíše výpočet)').fill('1650');
  await page.getByText('nastavené trénerom').waitFor();
  await page.getByRole('button', { name: 'Uložiť', exact: true }).click();
  await page.waitForTimeout(300);
  const u = mock.writes.find((w) => w.method === 'PATCH' && w.table === 'clients');
  assert.equal(u.body.kcal_override, 1650);
  assert.equal(u.body.sex, 'f');
});

await scenario('klient zapíše spálené kalórie', CLIENT_USER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/k`);
  await page.getByText('Spálené kalórie').first().waitFor();
  await page.getByRole('button', { name: 'Zapísať' }).first().click();
  await page.getByRole('dialog').getByLabel('Spálené kalórie').fill('512');
  await page.getByRole('dialog').getByRole('button', { name: 'Uložiť' }).click();
  await page.waitForTimeout(300);
  const b = mock.writes.find((w) => w.method === 'POST' && w.table === 'calorie_burns');
  assert.equal(b.body.kcal, 512);
  assert.equal(b.body.client_id, 'cl1');
});

await scenario('programy: DOMA FIT a predaj PDF', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/kniznica/programy`);
  await page.getByRole('button', { name: 'Pridať DOMA FIT do knižnice' }).click();
  await page.waitForTimeout(300);
  assert.ok(mock.writes.find((w) => w.method === 'RPC' && w.table === 'add_doma_fit_template'));
  await page.getByText('Level 1 / 2 / 3').waitFor();
  await page.getByRole('button', { name: 'Pridať STRONG BODY do knižnice' }).click();
  await page.waitForTimeout(300);
  assert.ok(mock.writes.find((w) => w.method === 'RPC' && w.table === 'add_strong_body_template'));
  await page.getByRole('button', { name: 'Sprístupniť klientovi' }).click();
  await page.getByRole('dialog').locator('select').first().selectOption('cl1');
  await page.getByRole('dialog').getByText('Už zaplatil – odomknúť hneď').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sprístupniť' }).click();
  await page.waitForTimeout(500);
  const acc = mock.writes.find((w) => w.method === 'POST' && w.table === 'document_access');
  assert.equal(acc.body.client_id, 'cl1');
  const pay = mock.writes.find((w) => w.method === 'POST' && w.table === 'payments');
  assert.equal(pay.body.amount_eur, 39.99);
  assert.equal(pay.body.status, 'paid');
  const cp = mock.writes.find((w) => w.method === 'RPC' && w.table === 'copy_training_plan');
  assert.equal(cp.body.p_src, 'p1');
  assert.equal(cp.body.p_client, 'cl1');
});

await scenario('programy: vymazanie PDF a programu', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/kniznica/programy`);
  await page.getByText('2. PDF na predaj').waitFor();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Vymazať PDF' }).click();
  await page.waitForTimeout(400);
  assert.ok(mock.writes.find((w) => w.method === 'DELETE' && w.table === 'documents'), 'PDF vymazané');
});

await scenario('predaj cez QR: program čaká na platbu, tréner potvrdí', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/kniznica/programy`);
  await page.getByRole('button', { name: 'Sprístupniť klientovi' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.locator('select').first().selectOption('cl1');
  await dlg.getByText('Klient zaplatí cez QR kód').waitFor();
  await dlg.getByRole('button', { name: 'Poslať na zaplatenie' }).click();
  await page.waitForTimeout(500);
  const pay = mock.writes.find((w) => w.method === 'POST' && w.table === 'payments');
  assert.equal(pay.body.status, 'unpaid');
  assert.match(pay.body.variable_symbol, /^\d{10}$/);
  const acc = mock.writes.find((w) => w.method === 'POST' && w.table === 'document_access');
  assert.equal(acc.body.plan_id, 'plan-new');
  assert.ok(acc.body.payment_id, 'prístup je naviazaný na platbu');
  assert.ok(!mock.writes.find((w) => w.method === 'PATCH' && w.table === 'training_plans'), 'plán sa pred zaplatením nezverejní');
  page.on('dialog', (d) => d.accept());
  await page.getByText('čaká na platbu', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Zaplatené', exact: true }).click();
  await page.waitForTimeout(400);
  const upd = mock.writes.find((w) => w.method === 'PATCH' && w.table === 'payments');
  assert.equal(upd.body.status, 'paid');
});

await scenario('klient vidí zamknutý program s QR kódom', CLIENT_USER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/k`);
  await page.getByText('🔒 Čaká na platbu').waitFor();
  await page.getByText('PAY by square').waitFor();
  await page.getByText('2612020001').waitFor();
  await page.getByText('SK31 1200 0000 1987 4263 7541').first().waitFor();
  const img = page.locator('img[alt="QR kód na platbu"]').first();
  await img.waitFor();
  assert.match(await img.getAttribute('src'), /^data:image\/png;base64,/);
  assert.equal(await page.getByRole('button', { name: 'Otvoriť' }).count(), 0, 'PDF sa pred zaplatením nedá otvoriť');
  const w = await wideElements(page);
  assert.ok(w.scrollW <= w.W, 'nič nepreteká: ' + w.out.join(', '));
}, 'light', (fx) => {
  fx.payments = [{ id: 'pay-df', trainer_id: TRAINER.id, client_id: 'cl1', package_id: null, amount_eur: 39.99, description: 'DOMA FIT', period_month: null, due_date: TODAY, status: 'unpaid', paid_on: null, created_at: TODAY, variable_symbol: '2612020001' }];
  fx.document_access = [{ id: 'da1', trainer_id: TRAINER.id, document_id: 'doc1', client_id: 'cl1', granted_at: TODAY, payment_id: 'pay-df', plan_id: null }];
});

await scenario('nastavenia: IBAN a ukážka QR', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/nastavenia`);
  await page.getByText('Platby cez QR kód').waitFor();
  await page.locator('img[alt="QR kód na platbu"]').waitFor();
  const inp = page.getByPlaceholder('SK..');
  await inp.fill('SK31 1200 0000 1987 4263 7542');
  await page.getByText('IBAN nie je správny').waitFor();
  await inp.fill('sk31 1200 0000 1987 4263 7541');
  await page.getByRole('button', { name: 'Uložiť' }).first().click();
  await page.waitForTimeout(400);
  const w = mock.writes.find((x) => x.table === 'trainer_settings');
  assert.equal(w.body.iban, 'SK3112000000198742637541');
});

const photoFx = (fx) => {
  fx.progress_photos = [
    { id: 'ph1', trainer_id: TRAINER.id, client_id: 'cl1', taken_on: addDays(TODAY, -84), pose: 'front', path: `${TRAINER.id}/cl1/progress/1.jpg`, weight_kg: 87.2, uploaded_by: CLIENT_USER.id, created_at: TODAY },
    { id: 'ph3', trainer_id: TRAINER.id, client_id: 'cl1', taken_on: addDays(TODAY, -40), pose: 'front', path: `${TRAINER.id}/cl1/progress/3.jpg`, weight_kg: 76.0, uploaded_by: CLIENT_USER.id, created_at: TODAY },
    { id: 'ph2', trainer_id: TRAINER.id, client_id: 'cl1', taken_on: addDays(TODAY, -2), pose: 'front', path: `${TRAINER.id}/cl1/progress/2.jpg`, weight_kg: 65.4, uploaded_by: CLIENT_USER.id, created_at: TODAY },
  ];
  const created = addDays(TODAY, -30) + 'T08:00:00Z';
  fx.habits = [
    { id: 'h1', trainer_id: TRAINER.id, client_id: 'cl1', name: 'Voda', icon: '💧', target: '2,5 l', position: 0, active: true, created_at: created },
    { id: 'h2', trainer_id: TRAINER.id, client_id: 'cl1', name: 'Kroky', icon: '👟', target: '8 000', position: 1, active: true, created_at: created },
    { id: 'h3', trainer_id: TRAINER.id, client_id: 'cl1', name: 'Spánok', icon: '😴', target: '7+ hodín', position: 2, active: true, created_at: created },
  ];
  fx.habit_logs = [1, 2, 3, 4, 5].flatMap((d) => ['h1', 'h2', 'h3'].map((h) => ({ id: `hl-${h}-${d}`, habit_id: h, client_id: 'cl1', trainer_id: TRAINER.id, day: addDays(TODAY, -d) })));
};

await scenario('klient: návyky a séria dní', CLIENT_USER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/k`);
  await page.getByText('Dnešné návyky').waitFor();
  await page.getByText('5 dní po sebe').waitFor();
  for (const n of ['Voda', 'Kroky', 'Spánok']) await page.getByRole('button', { name: new RegExp(n) }).click();
  await page.getByText('Všetko splnené!').waitFor();
  await page.getByText('6 dní po sebe').first().waitFor();
  const ins = mock.writes.filter((w) => w.method === 'POST' && w.table === 'habit_logs');
  assert.equal(ins.length, 3);
  assert.equal(ins[0].body.day, TODAY);
  await page.getByRole('button', { name: /Voda/ }).click();
  await page.waitForTimeout(300);
  assert.ok(mock.writes.find((w) => w.method === 'DELETE' && w.table === 'habit_logs'));
  const w = await wideElements(page);
  assert.ok(w.scrollW <= w.W, 'nič nepreteká: ' + w.out.join(', '));
}, 'light', photoFx);

await scenario('klient: fotky pred a po s posuvníkom', CLIENT_USER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/k/pokrok`);
  await page.getByText('Fotky pred a po').waitFor();
  const ba = page.locator('.ba');
  await ba.waitFor();
  await ba.scrollIntoViewIfNeeded();
  await page.getByText('−21,8 kg').waitFor();
  await page.waitForTimeout(300);
  if (process.env.SHOTS) await page.locator('.card', { hasText: 'Fotky pred a po' }).screenshot({ path: `${process.env.SHOTS}/foto-posuvnik.png` });
  const box = await ba.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  const clip = await page.locator('.ba img[alt="Pred"]').evaluate((el) => el.style.clipPath);
  assert.match(clip, /inset\(0px (7\d|8\d)(\.\d+)?% 0px 0px\)/, 'posuvník sa posunul: ' + clip);
  await page.getByText('−21,8 kg').waitFor();
  await page.getByText('za 82 dní').waitFor();
  await page.locator('.photo-thumb.pick').first().click();
  await page.getByText('−10,6 kg').waitFor();
  await page.getByRole('tab', { name: 'Časová os' }).click();
  await page.getByText('TERAZ ·').waitFor();
  await page.getByRole('slider', { name: 'Časová os fotiek' }).fill('0');
  await page.getByText('pred 82 dňami').waitFor();
  await page.waitForTimeout(300);
  if (process.env.SHOTS) await page.locator('.card', { hasText: 'Fotky pred a po' }).screenshot({ path: `${process.env.SHOTS}/foto-casova-os.png` });
  await page.getByRole('tab', { name: 'Vedľa seba' }).click();
  await page.locator('.ba-side img').first().waitFor();
  await page.getByText('Súhlasím, aby tréner použil').click();
  await page.waitForTimeout(300);
  const rpc = mock.writes.find((w) => w.method === 'RPC' && w.table === 'set_photo_consent');
  assert.deepEqual(rpc.body, { p_value: true });
  const w = await wideElements(page);
  assert.ok(w.scrollW <= w.W, 'nič nepreteká: ' + w.out.join(', '));
}, 'light', photoFx);

await scenario('tréner: návyky klienta a fotky bez súhlasu', TRAINER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/t/klienti/cl2/pokrok`);
  await page.getByText('Denné návyky').waitFor();
  await page.getByRole('button', { name: /Pridať základné/ }).click();
  await page.waitForTimeout(300);
  assert.deepEqual(mock.writes.find((w) => w.method === 'RPC' && w.table === 'add_default_habits').body, { p_client: 'cl2' });
  await page.goto(`${BASE}/t/klienti/cl1/pokrok`);
  await page.getByText('aktuálna séria').waitFor();
  await page.getByText('🔒 Klient nedal súhlas na zdieľanie').waitFor();
  assert.equal(await page.locator('.habit-heat .cell').count(), 28);
  await page.locator('.card', { hasText: 'Denné návyky' }).getByRole('button', { name: 'Pridať' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Bez sladkostí/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Pridať' }).click();
  await page.waitForTimeout(300);
  const ins = mock.writes.find((w) => w.method === 'POST' && w.table === 'habits');
  assert.equal(ins.body.name, 'Bez sladkostí');
  assert.equal(ins.body.client_id, 'cl1');
}, 'light', photoFx);

await scenario('klient vyplní dotazník trénera', CLIENT_USER, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/k/dotaznik`);
  await page.getByText('Telesné parametre').waitFor();
  await page.getByText('2. Načrtni mi tvoj bežný deň').waitFor();
  await page.getByRole('button', { name: 'Odoslať dotazník' }).click();
  assert.equal(await page.getByText('Vyplň, prosím').count(), 3, 'výška, váha a vek sú povinné');
  await page.getByLabel('Výška').fill('168');
  await page.getByLabel('Váha').fill('87,2');
  await page.getByLabel('Vek').fill('29');
  await page.getByLabel(/^3\. Konkrétny cieľ/).fill('schudnúť 10 kg za 20 týždňov');
  await page.getByLabel(/^8\. Obľúbené jedlá/).fill('špagety, 2× týždenne');
  await page.getByText('Vyplnené 5 z 11').waitFor();
  assert.equal(await page.getByText('Vyplň, prosím').count(), 0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dotaznik.png`, fullPage: true });
  const w = await wideElements(page);
  assert.ok(w.scrollW <= w.W, 'nič nepreteká: ' + w.out.join(', '));
  await page.getByRole('button', { name: 'Odoslať dotazník' }).click();
  await page.waitForTimeout(400);
  const rpc = mock.writes.find((x) => x.method === 'RPC' && x.table === 'submit_intake');
  assert.deepEqual(rpc.body.p_answers, { height: '168', weight: '87,2', age: '29', goal: 'schudnúť 10 kg za 20 týždňov', favorite_foods: 'špagety, 2× týždenne' });
}, 'light', (fx) => { fx.intake_forms = [{ id: 'if1', trainer_id: TRAINER.id, client_id: 'cl1', status: 'sent', answers: {}, sent_at: TODAY, submitted_at: null }]; });

await scenario('tréner vidí odpovede z dotazníka', TRAINER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/t/klienti/cl1`);
  await page.getByText('Telesné parametre: Výška 168 cm · Váha 87,2 kg · Vek 29 rokov').waitFor();
  await page.getByText('5. Zaradenie mäsa, mliečnych výrobkov a pečiva').waitFor();
  await page.getByText('mäso denne, pečivo len ráno').waitFor();
}, 'light', (fx) => { fx.intake_forms = [{ id: 'if1', trainer_id: TRAINER.id, client_id: 'cl1', status: 'submitted', sent_at: TODAY, submitted_at: new Date().toISOString(),
  answers: { height: '168', weight: '87,2', age: '29', meat_dairy_bread: 'mäso denne, pečivo len ráno', experience: 'staršia odpoveď' } }]; });

await scenario('klient vidí zakúpený program', CLIENT_USER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/k`);
  await page.getByText('Moje programy').waitFor();
  await page.getByText('DOMA FIT – domáci tréningový program').waitFor();
});

await scenario('klient vidí zostatok balíka', CLIENT_USER, { width: 390, height: 844 }, async (page) => {
  await page.goto(`${BASE}/k`);
  await page.getByText('z 10 tréningov zostáva').waitFor();
  await page.getByText('✓ dnes – odcvičené').waitFor();
});

await scenario('pozývací odkaz pre klienta', null, { width: 390, height: 844 }, async (page, mock) => {
  await page.goto(`${BASE}/pozvanka/tok_abcdefghijklmnopqrstuvwxyz`);
  await page.getByText('Ahoj Zuzana').waitFor();
  await page.getByLabel('Heslo').fill('tajneheslo1');
  await page.getByRole('button', { name: 'Vytvoriť účet' }).click();
  await page.getByText('Skontroluj e-mail').waitFor();
  const su = mock.writes.find((w) => w.method === 'AUTH' && w.table.endsWith('/signup'));
  assert.equal(su.body.email, 'zuzka@x.sk');
  assert.equal(su.body.data.invite_token, 'tok_abcdefghijklmnopqrstuvwxyz');
});

await browser.close();
server.kill();
for (const r of results) console.log(r.join(' '));
if (results.some((r) => r[0] === '✗')) process.exit(1);
