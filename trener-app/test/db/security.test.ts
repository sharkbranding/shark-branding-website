/**
 * Testy prístupových práv a databázovej logiky na skutočnom PostgreSQL s migráciami.
 * Spúšťa sa cez `npm run test:db` (test/db/run.sh).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';

const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error('TEST_DATABASE_URL nie je nastavené – spúšťajte cez npm run test:db');
const db = new pg.Client({ connectionString: url });

type Ids = { trainer: string; trainer2: string; peterUser: string; janaUser: string; evaUser: string;
  peter: string; jana: string; eva: string; lucia: string; martin: string };
const ids = {} as Ids;

async function createUser(email: string, role: 'trainer' | 'client', name: string) {
  const r = await db.query(
    `insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3) returning id`,
    [email, JSON.stringify({ full_name: name }), JSON.stringify(role === 'trainer' ? { role } : {})]);
  return r.rows[0].id as string;
}

/** Spustí dotazy v mene používateľa (rola authenticated + JWT claims), vždy s rollbackom. */
async function as<T>(userId: string | null, fn: (q: (sql: string, params?: unknown[]) => Promise<pg.QueryResult>) => Promise<T>): Promise<T> {
  await db.query('begin');
  try {
    if (userId) {
      await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: 'authenticated' })]);
      await db.query('set local role authenticated');
    } else {
      await db.query('set local role anon');
    }
    return await fn((sql, params) => db.query(sql, params as unknown[]));
  } finally {
    await db.query('rollback');
  }
}

/** Ako `as`, ale zmeny potvrdí. */
async function asCommit<T>(userId: string, fn: (q: (sql: string, params?: unknown[]) => Promise<pg.QueryResult>) => Promise<T>): Promise<T> {
  await db.query('begin');
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId, role: 'authenticated' })]);
    await db.query('set local role authenticated');
    const res = await fn((sql, params) => db.query(sql, params as unknown[]));
    await db.query('commit');
    return res;
  } catch (e) {
    await db.query('rollback');
    throw e;
  }
}

async function expectDenied(p: Promise<unknown>) {
  await expect(p).rejects.toThrow(/row-level security|permission denied|violates|Nemáte prístup|neexistuje/);
}

const CLIENT_TABLES = ['client_notes', 'intake_forms', 'training_plans', 'workout_logs', 'set_logs', 'meal_plans',
  'checkins', 'checkin_photos', 'messages', 'comments', 'packages', 'appointments', 'payments', 'body_measurements', 'calorie_burns', 'document_access'];

beforeAll(async () => {
  await db.connect();
  ids.trainer = await createUser('mario@demo.sk', 'trainer', 'Mario');
  ids.trainer2 = await createUser('iny.mario@demo.sk', 'trainer', 'Iný Tréner');
  ids.peterUser = await createUser('peter@demo.sk', 'client', 'Peter Novák');
  ids.janaUser = await createUser('jana@demo.sk', 'client', 'Jana Horváthová');
  ids.evaUser = await createUser('eva@demo.sk', 'client', 'Eva (iný tréner)');
  await db.query('select seed_demo_trainer($1)', [ids.trainer]);
  ids.peter = (await db.query('select seed_demo_personal($1,$2) id', [ids.trainer, ids.peterUser])).rows[0].id;
  ids.jana = (await db.query('select seed_demo_online($1,$2) id', [ids.trainer, ids.janaUser])).rows[0].id;
  await db.query('select seed_demo_trainer($1)', [ids.trainer2]);
  ids.eva = (await db.query('select seed_demo_online($1,$2) id', [ids.trainer2, ids.evaUser])).rows[0].id;
  ids.lucia = (await db.query(`select id from clients where full_name = 'Lucia Bieliková' and trainer_id = $1`, [ids.trainer])).rows[0].id;
  ids.martin = (await db.query(`select id from clients where full_name = 'Martin Kováč'`)).rows[0].id;
  await db.query(`insert into body_measurements (trainer_id, client_id, weight_kg) values ($1, $2, 80), ($1, $3, 70), ($4, $5, 60)`, [ids.trainer, ids.peter, ids.jana, ids.trainer2, ids.eva]);
  await db.query(`insert into calorie_burns (trainer_id, client_id, kcal) values ($1, $2, 400), ($1, $3, 350), ($4, $5, 500)`, [ids.trainer, ids.peter, ids.jana, ids.trainer2, ids.eva]);
});

afterAll(async () => { await db.end(); });

describe('registrácia', () => {
  it('bežnou registráciou sa už nikto nestane trénerom, ani keď si to zapíše do údajov', async () => {
    const id = (await db.query(`insert into auth.users (email, raw_user_meta_data) values ('hacker@x.sk', '{"role":"trainer"}') returning id`)).rows[0].id;
    const p = await db.query('select role from profiles where id = $1', [id]);
    expect(p.rows[0].role).toBe('client');
    await as(id, async (q) => {
      expect((await q('select * from clients')).rowCount).toBe(0);
      await expectDenied(q(`insert into clients (trainer_id, full_name) values ($1, 'x')`, [id]));
    });
    await as(null, async (q) => { expect((await q('select trainer_exists() t')).rows[0].t).toBe(true); });
  });
});

describe('ukážkové dáta', () => {
  it('vytvorí oddelené dáta pre osobné tréningy a online koučing', async () => {
    const r = await db.query(`select full_name, cooperation, mod_nutrition, mod_checkins from clients where trainer_id = $1 order by full_name`, [ids.trainer]);
    expect(r.rows.map((x) => [x.full_name, x.cooperation])).toEqual([
      ['Jana Horváthová', 'online'], ['Lucia Bieliková', 'online'], ['Martin Kováč', 'personal'], ['Peter Novák', 'personal']]);
    const profiles = await db.query(`select role from profiles where id = any($1) order by role`, [[ids.trainer, ids.peterUser]]);
    expect(profiles.rows.map((x) => x.role)).toEqual(['client', 'trainer']);
  });
});

describe('klient vidí iba svoje údaje', () => {
  for (const who of ['peter', 'jana', 'eva'] as const) {
    it(`${who}: každý riadok vo všetkých tabuľkách patrí jemu`, async () => {
      const user = ids[`${who}User` as const];
      const client = ids[who];
      await as(user, async (q) => {
        for (const t of CLIENT_TABLES) {
          const r = await q(`select client_id from ${t}`);
          for (const row of r.rows) expect(row.client_id, `${who} vidí cudzí riadok v ${t}`).toBe(client);
        }
        const clients = await q('select id from clients');
        expect(clients.rows.map((r) => r.id)).toEqual([client]);
        const notes = await q('select * from client_notes');
        expect(notes.rowCount, 'interné poznámky sú iba pre trénera').toBe(0);
        const pays = await q('select client_id from payments');
        for (const row of pays.rows) expect(row.client_id, 'klient vidí iba svoje platby').toBe(client);
      });
    });
  }

  it('klient vidí iba zverejnené plány a iba sprístupnené moduly', async () => {
    // Peter nemá sprístupnený jedálniček ani check-iny
    await as(ids.peterUser, async (q) => {
      expect((await q('select * from meal_plans')).rowCount).toBe(0);
      expect((await q('select * from checkins')).rowCount).toBe(0);
      expect((await q('select * from training_plans')).rowCount).toBe(1);
      expect((await q('select * from workout_exercises')).rowCount).toBeGreaterThan(0);
    });
    // Jana vidí len zverejnený jedálniček (nie šablónu trénera)
    await as(ids.janaUser, async (q) => {
      const mp = await q('select status, client_id from meal_plans');
      expect(mp.rows).toEqual([{ status: 'published', client_id: ids.jana }]);
      const meals = await q('select count(*)::int n from meals');
      expect(meals.rows[0].n).toBe(7);
    });
    // Po skrytí plánu (koncept) ho klient nevidí
    await db.query(`update meal_plans set status = 'draft' where client_id = $1`, [ids.jana]);
    await as(ids.janaUser, async (q) => {
      expect((await q('select * from meal_plans')).rowCount).toBe(0);
      expect((await q('select * from meal_items')).rowCount).toBe(0);
    });
    await db.query(`update meal_plans set status = 'published' where client_id = $1`, [ids.jana]);
  });

  it('klient nemôže zapisovať do cudzích údajov', async () => {
    const peterWorkout = (await db.query(
      `select w.id from plan_workouts w join training_plans p on p.id = w.plan_id where p.client_id = $1 limit 1`, [ids.peter])).rows[0].id;
    await as(ids.janaUser, async (q) => {
      await expectDenied(q(`insert into workout_logs (trainer_id, client_id, workout_id) values ($1, $2, $3)`, [ids.trainer, ids.peter, peterWorkout]));
    });
    await as(ids.janaUser, async (q) => {
      await expectDenied(q(`insert into workout_logs (trainer_id, client_id, workout_id) values ($1, $2, $3)`, [ids.trainer, ids.jana, peterWorkout]));
    });
    await as(ids.janaUser, async (q) => {
      await expectDenied(q(`insert into messages (trainer_id, client_id, body) values ($1, $2, 'ahoj')`, [ids.trainer, ids.peter]));
    });
    await as(ids.janaUser, async (q) => {
      await expectDenied(q(`insert into messages (trainer_id, client_id, body, kind) values ($1, $2, 'x', 'reminder')`, [ids.trainer, ids.jana]));
    });
    await as(ids.peterUser, async (q) => {
      // Peter nemá check-iny sprístupnené
      await expectDenied(q(`insert into checkins (trainer_id, client_id, period_date) values ($1, $2, current_date)`, [ids.trainer, ids.peter]));
    });
    await as(ids.janaUser, async (q) => {
      const upd = await q(`update clients set mod_nutrition = false, trainer_id = $1 where id = $2`, [ids.trainer2, ids.jana]);
      expect(upd.rowCount, 'klient nemôže meniť svoj profil spolupráce').toBe(0);
      const del = await q(`delete from training_plans`);
      expect(del.rowCount).toBe(0);
    });
  });

  it('klient nemôže zmeniť odpoveď trénera ani vyhodnotený check-in', async () => {
    await as(ids.janaUser, async (q) => {
      const open = await q(`update checkins set trainer_reply = 'hack', client_note = 'doplnené' where reviewed_at is null returning trainer_reply, client_note`);
      expect(open.rows).toEqual([{ trainer_reply: null, client_note: 'doplnené' }]);
      const reviewed = await q(`update checkins set weight_kg = 50 where reviewed_at is not null`);
      expect(reviewed.rowCount).toBe(0);
    });
  });

  it('klient môže odoslať check-in a zapísať tréning', async () => {
    const workout = (await db.query(
      `select w.id from plan_workouts w join training_plans p on p.id = w.plan_id
       where p.client_id = $1 and not exists (select 1 from workout_logs l where l.workout_id = w.id)
       order by scheduled_date desc limit 1`, [ids.jana])).rows[0].id;
    await as(ids.janaUser, async (q) => {
      await q(`insert into checkins (trainer_id, client_id, period_date, weight_kg, trainer_reply) values ($1, $2, current_date + 7, 72.1, 'x')`, [ids.trainer, ids.jana]);
      const c = await q(`select trainer_reply, weight_kg from checkins where period_date = current_date + 7`);
      expect(c.rows[0]).toEqual({ trainer_reply: null, weight_kg: '72.1' });
      const log = await q(`insert into workout_logs (trainer_id, client_id, workout_id, completed) values ($1, $2, $3, true) returning id, prescription`, [ids.trainer, ids.jana, workout]);
      expect(log.rows[0].prescription.exercises.length).toBeGreaterThan(0);
      // pokus podvrhnúť trainer_id / client_id v sérii sa prepíše podľa záznamu
      const s = await q(`insert into set_logs (trainer_id, client_id, log_id, set_no, reps, load_kg) values ($1, $2, $3, 1, 10, 20) returning client_id`, [ids.trainer2, ids.peter, log.rows[0].id]);
      expect(s.rows[0].client_id).toBe(ids.jana);
    });
  });

  it('úložisko: klient pracuje iba vo svojom priečinku', async () => {
    await as(ids.janaUser, async (q) => {
      await q(`insert into storage.objects (bucket_id, name) values ('media', $1)`, [`${ids.trainer}/${ids.jana}/videos/drep.mp4`]);
    });
    await as(ids.janaUser, async (q) => {
      await expectDenied(q(`insert into storage.objects (bucket_id, name) values ('media', $1)`, [`${ids.trainer}/${ids.peter}/videos/drep.mp4`]));
    });
    await db.query(`insert into storage.objects (bucket_id, name) values ('media', $1), ('media', $2), ('media', $3)`,
      [`${ids.trainer}/${ids.peter}/photos/a.jpg`, `${ids.trainer}/${ids.jana}/photos/b.jpg`, `${ids.trainer}/library/c.mp4`]);
    await as(ids.janaUser, async (q) => {
      const r = await q(`select name from storage.objects order by name`);
      expect(r.rows.map((x) => x.name)).toEqual([`${ids.trainer}/${ids.jana}/photos/b.jpg`, `${ids.trainer}/library/c.mp4`]);
    });
    await as(ids.trainer2, async (q) => {
      expect((await q(`select * from storage.objects`)).rowCount).toBe(0);
    });
  });

  it('anonymný používateľ nevidí nič', async () => {
    await as(null, async (q) => {
      await expectDenied(q('select * from clients'));
    });
  });
});

describe('oddelenie trénerov', () => {
  it('tréner vidí iba svojich klientov a nemôže zapisovať k cudzím', async () => {
    await as(ids.trainer2, async (q) => {
      const r = await q('select id from clients');
      expect(r.rows.map((x) => x.id)).not.toContain(ids.jana);
      for (const t of CLIENT_TABLES) {
        const rows = await q(`select client_id from ${t} where client_id = any($1)`, [[ids.jana, ids.peter, ids.lucia, ids.martin]]);
        expect(rows.rowCount, t).toBe(0);
      }
      expect((await q('select * from message_templates where trainer_id = $1', [ids.trainer])).rowCount).toBe(0);
    });
    await as(ids.trainer2, async (q) => {
      await expectDenied(q(`insert into training_plans (trainer_id, client_id, name) values ($1, $2, 'x')`, [ids.trainer2, ids.jana]));
    });
    await as(ids.trainer2, async (q) => {
      await expectDenied(q(`insert into messages (trainer_id, client_id, body) values ($1, $2, 'x')`, [ids.trainer2, ids.jana]));
    });
    const janaPlan = (await db.query(`select id from training_plans where client_id = $1`, [ids.jana])).rows[0].id;
    await as(ids.trainer2, async (q) => {
      await expectDenied(q(`select copy_training_plan($1, null, null)`, [janaPlan]));
    });
    await as(ids.trainer2, async (q) => {
      await expectDenied(q(`select shift_workouts($1, 7)`, [janaPlan]));
    });
    const janaWorkout = (await db.query(`select id from plan_workouts where plan_id = $1 limit 1`, [janaPlan])).rows[0].id;
    await as(ids.trainer2, async (q) => {
      const myPlan = (await q(`insert into training_plans (trainer_id, is_template, name) values ($1, true, 'x') returning id`, [ids.trainer2])).rows[0].id;
      await expectDenied(q(`insert into plan_workouts (trainer_id, plan_id) values ($1, $2)`, [ids.trainer2, janaPlan]));
      void myPlan;
    });
    await as(ids.trainer2, async (q) => {
      const upd = await q(`update workout_exercises set sets = 99 where workout_id = $1`, [janaWorkout]);
      expect(upd.rowCount).toBe(0);
    });
  });
});

describe('úprava budúceho týždňa', () => {
  it('tréner upraví a presunie budúci týždeň, odcvičené tréningy ostanú nezmenené', async () => {
    const plan = (await db.query(`select id, start_date from training_plans where client_id = $1`, [ids.peter])).rows[0];
    // aktuálny týždeň plánu = 4 (začiatok pred 3 týždňami) → budúci týždeň = 5
    const before = await db.query(
      `select id, week, scheduled_date::text d, exists (select 1 from workout_logs l where l.workout_id = w.id) logged
       from plan_workouts w where plan_id = $1 order by scheduled_date`, [plan.id]);
    const nextWeek = before.rows.filter((r) => r.week === 5);
    expect(nextWeek.length).toBe(3);
    const logged = before.rows.filter((r) => r.logged);
    expect(logged.length).toBeGreaterThan(5);
    const loggedLog = (await db.query(`select id, prescription from workout_logs where workout_id = $1`, [logged[0].id])).rows[0];

    await asCommit(ids.trainer, async (q) => {
      // úprava zadania v budúcom týždni
      const ex = await q(`update workout_exercises set sets = 5, reps = '3', load_kg = 95
                          where workout_id = $1 and position = 0 returning id`, [nextWeek[0].id]);
      expect(ex.rowCount).toBe(1);
      // presun celého budúceho týždňa o 2 dni (klient cestuje)
      const moved = await q(`select shift_workouts($1, 2, 5) n`, [plan.id]);
      expect(moved.rows[0].n).toBe(3);
      // pokus presunúť celý plán o 1 deň: odcvičené tréningy sa nepohnú
      await q(`select shift_workouts($1, 1, null, null, 1)`, [plan.id]);
      // úprava tréningu, ktorý klient už odcvičil
      await q(`update workout_exercises set sets = 1 where workout_id = $1`, [logged[0].id]);
    });

    const after = await db.query(`select id, scheduled_date::text d from plan_workouts where plan_id = $1`, [plan.id]);
    const byId = new Map(after.rows.map((r) => [r.id, r.d]));
    for (const r of nextWeek) {
      const exp = new Date(r.d + 'T00:00:00Z'); exp.setUTCDate(exp.getUTCDate() + 3);
      expect(byId.get(r.id)).toBe(exp.toISOString().slice(0, 10));
    }
    for (const r of logged) expect(byId.get(r.id), 'odcvičený tréning sa nepresúva').toBe(r.d);

    // pôvodné zadanie odcvičeného tréningu ostáva v zázname
    const logAfter = (await db.query(`select prescription from workout_logs where id = $1`, [loggedLog.id])).rows[0];
    expect(logAfter.prescription).toEqual(loggedLog.prescription);
    expect(logAfter.prescription.exercises[0].sets).not.toBe(1);

    // klient vidí upravené zadanie
    await as(ids.peterUser, async (q) => {
      const r = await q(`select sets, reps, load_kg from workout_exercises where workout_id = $1 and position = 0`, [nextWeek[0].id]);
      expect(r.rows[0]).toEqual({ sets: 5, reps: '3', load_kg: '95.00' });
    });
  });

  it('kopírovanie týždňa a priradenie šablóny vytvorí samostatnú kópiu', async () => {
    await asCommit(ids.trainer, async (q) => {
      const tpl = (await q(`select id from training_plans where is_template and name like 'Full body%'`)).rows[0].id;
      const copy = (await q(`select copy_training_plan($1, $2, '2027-01-04') id`, [tpl, ids.lucia])).rows[0].id;
      const w = await q(`select scheduled_date::text d, weekday from plan_workouts where plan_id = $1 and week = 1 order by weekday`, [copy]);
      expect(w.rows.map((r) => r.d)).toEqual(['2027-01-04', '2027-01-06', '2027-01-08']);
      await q(`update workout_exercises set sets = 7 where workout_id in (select id from plan_workouts where plan_id = $1)`, [copy]);
      const tplSets = await q(`select count(*)::int n from workout_exercises we join plan_workouts w on w.id = we.workout_id
                               where w.plan_id = $1 and we.sets = 7`, [tpl]);
      expect(tplSets.rows[0].n, 'šablóna sa úpravou kópie nemení').toBe(0);
      const n = (await q(`select copy_week($1, 1, 6) n`, [copy])).rows[0].n;
      expect(n).toBe(3);
      const weeks = (await q(`select weeks from training_plans where id = $1`, [copy])).rows[0].weeks;
      expect(weeks).toBe(6);
    });
  });
});

describe('balíky a termíny', () => {
  it('absolvovaný termín odpočíta jednotku, oprava stavu ju vráti, pri zrušení rozhoduje tréner', async () => {
    const usage = async () => (await db.query(`select sessions_used, sessions_left from package_usage where client_id = $1`, [ids.peter])).rows[0];
    const start = await usage();
    expect(start).toEqual({ sessions_used: 5, sessions_left: 5 });
    const appt = (await db.query(`select id from appointments where client_id = $1 and status = 'scheduled' and package_id is not null order by starts_at limit 1`, [ids.peter])).rows[0].id;
    await asCommit(ids.trainer, async (q) => { await q(`update appointments set status = 'completed' where id = $1`, [appt]); });
    expect(await usage()).toEqual({ sessions_used: 6, sessions_left: 4 });
    await asCommit(ids.trainer, async (q) => { await q(`update appointments set status = 'scheduled' where id = $1`, [appt]); });
    expect(await usage()).toEqual({ sessions_used: 5, sessions_left: 5 });
    await asCommit(ids.trainer, async (q) => { await q(`update appointments set status = 'no_show', deducted = true where id = $1`, [appt]); });
    expect(await usage()).toEqual({ sessions_used: 6, sessions_left: 4 });
    await asCommit(ids.trainer, async (q) => { await q(`update appointments set status = 'cancelled', deducted = false where id = $1`, [appt]); });
    expect(await usage()).toEqual({ sessions_used: 5, sessions_left: 5 });
  });
});

describe('jedálniček', () => {
  it('zmena porcie prepočíta gramáže a kópia dňa je nezávislá', async () => {
    await asCommit(ids.trainer, async (q) => {
      const meal = (await q(`select m.id from meals m join meal_days d on d.id = m.day_id join meal_plans p on p.id = d.plan_id
                             where p.client_id = $1 and m.name like 'Obed – losos%'`, [ids.jana])).rows[0].id;
      const before = (await q(`select grams from meal_items where meal_id = $1 order by position`, [meal])).rows.map((r) => Number(r.grams));
      await q(`select scale_meal($1, 1.5)`, [meal]);
      const after = (await q(`select grams from meal_items where meal_id = $1 order by position`, [meal])).rows.map((r) => Number(r.grams));
      expect(after).toEqual(before.map((g) => Math.round(g * 1.5)));
      const day = (await q(`select day_id, (select plan_id from meal_days where id = day_id) plan from meals where id = $1`, [meal])).rows[0];
      const newDay = (await q(`select copy_meal_day($1, $2) id`, [day.day_id, day.plan])).rows[0].id;
      const cnt = (await q(`select count(*)::int n from meal_items mi join meals m on m.id = mi.meal_id where m.day_id = $1`, [newDay])).rows[0].n;
      const orig = (await q(`select count(*)::int n from meal_items mi join meals m on m.id = mi.meal_id where m.day_id = $1`, [day.day_id])).rows[0].n;
      expect(cnt).toBe(orig);
    });
  });
});

describe('pozývací odkaz a ukážkové dáta tlačidlom', () => {
  it('klient sa zaregistruje cez odkaz a prepojí sa iba so svojím profilom', async () => {
    const cid = (await db.query(`insert into clients (trainer_id, full_name, email, invite_token) values ($1, 'Zuzka', 'zuzka@x.sk', 'tok_zuzka_1234567890abcdef') returning id`, [ids.trainer])).rows[0].id;
    // ktokoľvek s odkazom vidí iba meno, e-mail a meno trénera
    const info = await as(null, (q) => q(`select * from invite_info('tok_zuzka_1234567890abcdef')`));
    expect(info.rows[0]).toEqual({ client_name: 'Zuzka', client_email: 'zuzka@x.sk', trainer_name: 'Mario' });
    expect((await as(null, (q) => q(`select * from invite_info('zly')`))).rowCount).toBe(0);
    // registrácia s tokenom
    const uid = (await db.query(`insert into auth.users (email, raw_user_meta_data) values ('zuzka@x.sk', '{"invite_token":"tok_zuzka_1234567890abcdef"}') returning id`)).rows[0].id;
    const c = await db.query(`select user_id, invite_token from clients where id = $1`, [cid]);
    expect(c.rows[0]).toEqual({ user_id: uid, invite_token: null });
    await as(uid, async (q) => {
      expect((await q('select id from clients')).rows.map((r) => r.id)).toEqual([cid]);
      expect((await q('select * from appointments')).rowCount).toBe(0);
    });
    // odkaz sa nedá použiť druhýkrát
    const other = (await db.query(`insert into auth.users (email, raw_user_meta_data) values ('druhy@x.sk', '{"invite_token":"tok_zuzka_1234567890abcdef"}') returning id`)).rows[0].id;
    await as(other, async (q) => { expect((await q('select * from clients')).rowCount).toBe(0); });
    await as(other, async (q) => { await expect(q(`select accept_invite('tok_zuzka_1234567890abcdef')`)).rejects.toThrow(/neplatná/); });
  });

  it('existujúci klientsky účet prijme pozvánku; tréner nemôže', async () => {
    const cid = (await db.query(`insert into clients (trainer_id, full_name, invite_token) values ($1, 'Monika', 'tok_monika_1234567890abc') returning id`, [ids.trainer])).rows[0].id;
    const uid = (await db.query(`insert into auth.users (email) values ('monika@x.sk') returning id`)).rows[0].id;
    await as(ids.trainer2, async (q) => { await expect(q(`select accept_invite('tok_monika_1234567890abc')`)).rejects.toThrow(/trénera/); });
    const r = await as(uid, (q) => q(`select accept_invite('tok_monika_1234567890abc') id`));
    expect(r.rows[0].id).toBe(cid);
  });

  it('tréner nahrá ukážkové dáta tlačidlom, klient nemôže', async () => {
    const t = (await db.query(`insert into auth.users (email, raw_app_meta_data) values ('novy.trener@x.sk', '{"role":"trainer"}') returning id`)).rows[0].id;
    await asCommit(t, (q) => q('select seed_demo_for_me()'));
    const r = await db.query(`select full_name, user_id is null as no_user, invite_token is not null as has_link from clients where trainer_id = $1 order by full_name`, [t]);
    expect(r.rows.map((x) => x.full_name)).toEqual(['Jana Horváthová', 'Lucia Bieliková', 'Martin Kováč', 'Peter Novák']);
    expect(r.rows.filter((x) => x.has_link).length).toBe(2);
    await as(t, async (q) => { await expect(q('select seed_demo_for_me()')).rejects.toThrow(/už sú nahraté/); });
    await as(ids.janaUser, async (q) => { await expect(q('select seed_demo_for_me()')).rejects.toThrow(/Iba pre trénera/); });
  });

  it('nepravidelný check-in (0) je povolený', async () => {
    await as(ids.trainer, async (q) => { await q(`update clients set checkin_every_weeks = 0 where id = $1`, [ids.peter]); });
  });
});

describe('zostatok balíka pre klienta', () => {
  it('klient vidí zostatok a posledný tréning; po odkliknutí „prišiel“ sa zníži', async () => {
    const before = (await as(ids.peterUser, (q) => q('select * from my_package_status()'))).rows[0];
    expect(before).toMatchObject({ name: 'Balík 10 osobných tréningov', sessions_total: 10 });
    const appt = (await db.query(`select id from appointments where client_id = $1 and status = 'scheduled' and package_id is not null order by starts_at limit 1`, [ids.peter])).rows[0].id;
    await asCommit(ids.trainer, (q) => q(`update appointments set status = 'completed' where id = $1`, [appt]));
    const after = (await as(ids.peterUser, (q) => q('select * from my_package_status()'))).rows[0];
    expect(after.sessions_left).toBe(before.sessions_left - 1);
    expect(after.last_status).toBe('completed');
    // vypnutý modul termínov zostatok neskryje
    await db.query(`update clients set mod_calendar = false where id = $1`, [ids.peter]);
    expect((await as(ids.peterUser, (q) => q('select * from my_package_status()'))).rows[0].sessions_left).toBe(after.sessions_left);
    await db.query(`update clients set mod_calendar = true where id = $1`, [ids.peter]);
    await asCommit(ids.trainer, (q) => q(`update appointments set status = 'scheduled' where id = $1`, [appt]));
    // tréner a cudzí klient
    expect((await as(ids.evaUser, (q) => q('select * from my_package_status()'))).rows.every((r) => r.name !== 'Balík 10 osobných tréningov')).toBe(true);
  });
});

describe('InBody', () => {
  it('tréner zapíše InBody meranie, klient ho vidí iba svoje a nemôže ho meniť', async () => {
    await asCommit(ids.trainer, (q) => q(`insert into body_measurements (trainer_id, client_id, inbody, weight_kg, skeletal_muscle_kg, fat_mass_kg, body_fat_pct, visceral_fat_level, seg_lean)
      values ($1, $2, true, 72.4, 29.8, 20.1, 27.8, 7, '{"ra": 2.4}')`, [ids.trainer, ids.jana]));
    const r = await as(ids.janaUser, (q) => q(`select skeletal_muscle_kg, seg_lean from body_measurements where inbody`));
    expect(r.rows).toEqual([{ skeletal_muscle_kg: '29.8', seg_lean: { ra: 2.4 } }]);
    expect((await as(ids.peterUser, (q) => q(`select * from body_measurements where inbody`))).rowCount).toBe(0);
    await as(ids.janaUser, async (q) => {
      const u = await q(`update body_measurements set weight_kg = 50`);
      expect(u.rowCount).toBe(0);
      await expectDenied(q(`insert into body_measurements (trainer_id, client_id, inbody, weight_kg) values ($1, $2, true, 50)`, [ids.trainer, ids.jana]));
    });
  });
});

describe('kalórie', () => {
  it('klient zapisuje spálené kalórie iba sebe; nastavenie kalórií mení iba tréner', async () => {
    await as(ids.janaUser, async (q) => {
      const r = await q(`insert into calorie_burns (trainer_id, client_id, kcal, activity) values ($1, $2, 420, 'Beh') returning kcal`, [ids.trainer, ids.jana]);
      expect(r.rows[0].kcal).toBe(420);
    });
    await as(ids.janaUser, async (q) => {
      await expectDenied(q(`insert into calorie_burns (trainer_id, client_id, kcal) values ($1, $2, 420)`, [ids.trainer, ids.peter]));
    });
    const peterLog = (await db.query(`select id from workout_logs where client_id = $1 limit 1`, [ids.peter])).rows[0].id;
    await as(ids.janaUser, async (q) => {
      await expectDenied(q(`insert into calorie_burns (trainer_id, client_id, kcal, workout_log_id) values ($1, $2, 300, $3)`, [ids.trainer, ids.jana, peterLog]));
    });
    await as(ids.janaUser, async (q) => {
      expect((await q(`update clients set kcal_override = 3000`)).rowCount).toBe(0);
    });
    await asCommit(ids.trainer, (q) => q(`update clients set sex = 'f', activity_level = 1.55, nutrition_goal = 'lose', kcal_override = 1650 where id = $1`, [ids.jana]));
    const c = await as(ids.janaUser, (q) => q(`select sex, nutrition_goal, kcal_override from clients`));
    expect(c.rows[0]).toEqual({ sex: 'f', nutrition_goal: 'lose', kcal_override: 1650 });
  });
});

describe('DOMA FIT a predávané materiály', () => {
  it('tréner pridá šablónu DOMA FIT (30 tréningov) a priradí ju klientovi', async () => {
    const t = (await db.query(`insert into auth.users (email, raw_app_meta_data) values ('dfit@x.sk', '{"role":"trainer"}') returning id`)).rows[0].id;
    const plan = await asCommit(t, async (q) => (await q('select add_doma_fit_template() id')).rows[0].id);
    const w = await db.query(`select count(*)::int n, count(distinct week)::int weeks from plan_workouts where plan_id = $1`, [plan]);
    expect(w.rows[0]).toEqual({ n: 30, weeks: 10 });
    const ex = await db.query(`select e.name, we.sets, we.reps, we.rest_sec from workout_exercises we join exercises e on e.id = we.exercise_id
      join plan_workouts pw on pw.id = we.workout_id where pw.plan_id = $1 and pw.week = 10 and pw.weekday = 0 order by we.position`, [plan]);
    expect(ex.rows[3]).toEqual({ name: 'Burpees', sets: 4, reps: '40 s', rest_sec: 20 });
    await as(t, async (q) => { await expect(q('select add_doma_fit_template()')).rejects.toThrow(/už existuje/); });
    await as(ids.janaUser, async (q) => { await expect(q('select add_doma_fit_template()')).rejects.toThrow(/Iba pre trénera/); });
  });

  it('tréner pridá šablónu STRONG BODY s váhami Level 1/2/3', async () => {
    const t = (await db.query(`insert into auth.users (email, raw_app_meta_data) values ('sbody@x.sk', '{"role":"trainer"}') returning id`)).rows[0].id;
    const plan = await asCommit(t, async (q) => (await q('select add_strong_body_template() id')).rows[0].id);
    const w = await db.query(`select count(*)::int n, count(distinct week)::int weeks from plan_workouts where plan_id = $1`, [plan]);
    expect(w.rows[0]).toEqual({ n: 30, weeks: 10 });
    const ex = await db.query(`select e.name, we.sets, we.reps, we.load_kg::float kg, we.load_note, we.rest_sec, we.tempo from workout_exercises we join exercises e on e.id = we.exercise_id
      join plan_workouts pw on pw.id = we.workout_id where pw.plan_id = $1 and pw.week = 1 and pw.weekday = 0 order by we.position`, [plan]);
    expect(ex.rows[0]).toEqual({ name: 'Goblet squat', sets: 3, reps: '10', kg: 5, load_note: 'Level 1 / 2 / 3: 5 / 6 / 7 kg', rest_sec: 75, tempo: '3-1' });
    expect(ex.rows[5]).toMatchObject({ name: 'Plank', reps: '30 s', kg: null, rest_sec: 60 });
    await as(t, async (q) => { await expect(q('select add_strong_body_template()')).rejects.toThrow(/už existuje/); });
    await as(ids.janaUser, async (q) => { await expect(q('select add_strong_body_template()')).rejects.toThrow(/Iba pre trénera/); });
  });

  it('PDF vidí iba klient, ktorému ho tréner sprístupnil', async () => {
    const path = `${ids.trainer}/docs/doma-fit.pdf`;
    const doc = await asCommit(ids.trainer, async (q) => {
      const d = (await q(`insert into documents (trainer_id, title, path, price_eur) values ($1, 'DOMA FIT', $2, 39.99) returning id`, [ids.trainer, path])).rows[0].id;
      await q(`insert into document_access (trainer_id, document_id, client_id) values ($1, $2, $3)`, [ids.trainer, d, ids.jana]);
      return d;
    });
    await db.query(`insert into storage.objects (bucket_id, name) values ('media', $1)`, [path]);
    await as(ids.janaUser, async (q) => {
      expect((await q('select title from documents')).rows).toEqual([{ title: 'DOMA FIT' }]);
      expect((await q(`select name from storage.objects where name = $1`, [path])).rowCount).toBe(1);
    });
    await as(ids.peterUser, async (q) => {
      expect((await q('select * from documents')).rowCount).toBe(0);
      expect((await q(`select name from storage.objects where name = $1`, [path])).rowCount).toBe(0);
    });
    await as(ids.trainer2, async (q) => {
      await expectDenied(q(`insert into document_access (trainer_id, document_id, client_id) values ($1, $2, $3)`, [ids.trainer2, doc, ids.eva]));
    });
  });
});

describe('platba cez QR odomkne program', () => {
  it('program je zamknutý, kým tréner neoznačí platbu ako uhradenú', async () => {
    const path = `${ids.trainer}/docs/qr-test.pdf`;
    await db.query(`insert into storage.objects (bucket_id, name) values ('media', $1)`, [path]);
    const r = await asCommit(ids.trainer, async (q) => {
      await q(`update trainer_settings set iban = 'SK3112000000198742637541', account_name = 'Mario Tréner' where trainer_id = $1`, [ids.trainer]);
      const doc = (await q(`insert into documents (trainer_id, title, path, price_eur) values ($1, 'Program QR', $2, 39.99) returning id`, [ids.trainer, path])).rows[0].id;
      const tpl = (await q(`select id from training_plans where is_template and trainer_id = $1 limit 1`, [ids.trainer])).rows[0].id;
      const plan = (await q(`select copy_training_plan($1, $2, current_date) id`, [tpl, ids.peter])).rows[0].id;
      const pay = (await q(`insert into payments (trainer_id, client_id, amount_eur, description, variable_symbol) values ($1, $2, 39.99, 'Program QR', '2612020001') returning id`, [ids.trainer, ids.peter])).rows[0].id;
      await q(`insert into document_access (trainer_id, document_id, client_id, payment_id, plan_id) values ($1, $2, $3, $4, $5)`, [ids.trainer, doc, ids.peter, pay, plan]);
      return { plan, pay };
    });
    await as(ids.peterUser, async (q) => {
      expect((await q(`select * from my_payment_account()`)).rows[0]).toEqual({ iban: 'SK3112000000198742637541', account_name: 'Mario Tréner' });
      expect((await q(`select variable_symbol, status from payments where id = $1`, [r.pay])).rows[0]).toEqual({ variable_symbol: '2612020001', status: 'unpaid' });
      expect((await q(`select title from documents`)).rows.map((x) => x.title)).toContain('Program QR');
      expect((await q(`select * from storage.objects where name = $1`, [path])).rowCount).toBe(0);
      expect((await q(`select * from training_plans where id = $1`, [r.plan])).rowCount).toBe(0);
      expect((await q(`update payments set status = 'paid' where id = $1`, [r.pay])).rowCount).toBe(0);
    });
    await asCommit(ids.trainer, (q) => q(`update payments set status = 'paid', paid_on = current_date where id = $1`, [r.pay]));
    await as(ids.peterUser, async (q) => {
      expect((await q(`select * from storage.objects where name = $1`, [path])).rowCount).toBe(1);
      expect((await q(`select status from training_plans where id = $1`, [r.plan])).rows[0].status).toBe('published');
    });
    await asCommit(ids.trainer, (q) => q(`update payments set status = 'unpaid', paid_on = null where id = $1`, [r.pay]));
    await as(ids.peterUser, async (q) => {
      expect((await q(`select * from training_plans where id = $1`, [r.plan])).rowCount).toBe(0);
    });
  });
});

describe('fotky pred/po a návyky', () => {
  it('klient vidí a nahráva iba svoje fotky, súhlas mení iba sám', async () => {
    const own = `${ids.trainer}/${ids.peter}/progress/a.jpg`;
    await as(ids.peterUser, async (q) => {
      await q(`insert into progress_photos (trainer_id, client_id, path, pose, taken_on) values ($1, $2, $3, 'front', current_date - 30)`, [ids.trainer, ids.peter, own]);
      expect((await q(`select * from progress_photos`)).rowCount).toBe(1);
      await q(`select set_photo_consent(true)`);
      expect((await q(`select photo_consent from clients where id = $1`, [ids.peter])).rows[0].photo_consent).toBe(true);
      await expectDenied(q(`insert into progress_photos (trainer_id, client_id, path) values ($1, $2, 'cudzia/cesta.jpg')`, [ids.trainer, ids.peter]));
    });
    await as(ids.janaUser, async (q) => {
      expect((await q(`select * from progress_photos where client_id = $1`, [ids.peter])).rowCount).toBe(0);
      await expectDenied(q(`insert into progress_photos (trainer_id, client_id, path) values ($1, $2, $3)`, [ids.trainer, ids.peter, own]));
    });
  });

  it('návyky: tréner nastaví, klient odškrtne len svoje a len posledné dni', async () => {
    const n = await asCommit(ids.trainer, async (q) => {
      const r = (await q(`select add_default_habits($1) n`, [ids.peter])).rows[0].n;
      const again = (await q(`select add_default_habits($1) n`, [ids.peter])).rows[0].n;
      return { r, again };
    });
    expect(n).toEqual({ r: 3, again: 0 });
    const h = await as(ids.peterUser, async (q) => {
      const rows = (await q(`select id, name from habits order by position`)).rows;
      expect(rows.map((x) => x.name)).toEqual(['Voda', 'Kroky', 'Spánok']);
      await q(`insert into habit_logs (habit_id, trainer_id, client_id, day) values ($1, $2, $3, current_date)`, [rows[0].id, ids.trainer, ids.peter]);
      expect((await q(`delete from habit_logs where habit_id = $1 returning id`, [rows[0].id])).rowCount).toBe(1);
      return rows;
    });
    await as(ids.peterUser, (q) => expectDenied(q(`insert into habit_logs (habit_id, trainer_id, client_id, day) values ($1, $2, $3, current_date - 30)`, [h[1].id, ids.trainer, ids.peter])));
    await as(ids.peterUser, (q) => expectDenied(q(`insert into habits (trainer_id, client_id, name) values ($1, $2, 'Hack')`, [ids.trainer, ids.peter])));
    await as(ids.janaUser, async (q) => {
      expect((await q(`select * from habits where client_id = $1`, [ids.peter])).rowCount).toBe(0);
      await expectDenied(q(`insert into habit_logs (habit_id, trainer_id, client_id, day) values ($1, $2, $3, current_date)`, [h[0].id, ids.trainer, ids.jana]));
    });
    await as(ids.trainer2, (q) => expectDenied(q(`select add_default_habits($1)`, [ids.peter])));
  });
});

describe('dotazník trénera', () => {
  it('výška, váha a vek z dotazníka sa uložia ku klientovi', async () => {
    await db.query(`insert into intake_forms (trainer_id, client_id, status, answers) values ($1, $2, 'sent', '{}')
                    on conflict (client_id) do update set status = 'sent', answers = '{}', submitted_at = null`, [ids.trainer, ids.peter]);
    await db.query(`update clients set height_cm = null, birth_date = null where id = $1`, [ids.peter]);
    await db.query(`delete from body_measurements where client_id = $1`, [ids.peter]);
    await as(ids.peterUser, async (q) => {
      await q(`select submit_intake($1)`, [JSON.stringify({ height: '168', weight: '87,2', age: '29', typical_day: '7:00 vajcia', goal: '-10 kg za 20 týždňov' })]);
      const c = (await q(`select height_cm, date_part('year', age(birth_date)) age from clients where id = $1`, [ids.peter])).rows[0];
      expect(Number(c.height_cm)).toBe(168);
      expect(Number(c.age)).toBe(29);
      const m = (await q(`select weight_kg, note from body_measurements where client_id = $1`, [ids.peter])).rows;
      expect(m.map((x) => [Number(x.weight_kg), x.note])).toEqual([[87.2, 'z dotazníka']]);
      expect((await q(`select answers->>'goal' g, status from intake_forms where client_id = $1`, [ids.peter])).rows[0]).toEqual({ g: '-10 kg za 20 týždňov', status: 'submitted' });
    });
  });
});
