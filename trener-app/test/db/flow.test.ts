/**
 * Celý postup prvej verzie na databázovej úrovni – rovnaké operácie, aké robí aplikácia,
 * v mene trénera a klienta (RLS sa uplatňuje):
 * založenie klienta → plán zo šablóny + vlastný cvik → zverejnenie → jedálniček → zverejnenie
 * → klient zapíše tréning → odošle check-in → tréner vyhodnotí a odpovie.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';

const db = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
type Q = (sql: string, params?: unknown[]) => Promise<pg.QueryResult>;
async function as<T>(uid: string, fn: (q: Q) => Promise<T>): Promise<T> {
  await db.query('begin');
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
    await db.query('set local role authenticated');
    const r = await fn((s, p) => db.query(s, p as unknown[]));
    await db.query('commit');
    return r;
  } catch (e) { await db.query('rollback'); throw e; }
}

let trainer: string; let clientUser: string; let clientId: string; let planId: string; let mealPlanId: string; let workoutId: string; let checkinId: string;

beforeAll(async () => {
  await db.connect();
  trainer = (await db.query(`insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ('flow.trener@test.sk', '{}', '{"role":"trainer"}') returning id`)).rows[0].id;
  await db.query('select seed_demo_trainer($1)', [trainer]);
});
afterAll(async () => { await db.end(); });

describe('celý postup od založenia klienta po vyhodnotenie check-inu', () => {
  it('1. tréner založí klienta bez pozvánky', async () => {
    clientId = await as(trainer, async (q) => (await q(
      `insert into clients (trainer_id, full_name, email, cooperation, allergies, mod_nutrition, mod_checkins)
       values ($1, 'Eva Testová', 'eva.flow@test.sk', 'online', '{orechy}', true, true) returning id`, [trainer])).rows[0].id);
    expect(clientId).toBeTruthy();
  });

  it('2. pozvánka: vznikne účet klienta a prepojí sa (ako Netlify funkcia)', async () => {
    clientUser = (await db.query(`insert into auth.users (email, raw_user_meta_data) values ('eva.flow@test.sk', '{"role":"client"}') returning id`)).rows[0].id;
    await db.query(`update clients set user_id = $1, invited_at = now() where id = $2`, [clientUser, clientId]);
    await db.query(`insert into intake_forms (trainer_id, client_id) values ($1, $2)`, [trainer, clientId]);
    await as(clientUser, async (q) => {
      await q(`select submit_intake($1)`, [JSON.stringify({ goal: 'Schudnúť 5 kg', limitations: 'koleno' })]);
    });
    const r = await as(trainer, (q) => q(`select status, answers->>'goal' goal from intake_forms where client_id = $1`, [clientId]));
    expect(r.rows[0]).toEqual({ status: 'submitted', goal: 'Schudnúť 5 kg' });
  });

  it('3. tréner vytvorí plán zo šablóny, upraví ho a pridá vlastný cvik', async () => {
    await as(trainer, async (q) => {
      const tpl = (await q(`select id from training_plans where is_template and name like 'Full body%'`)).rows[0].id;
      planId = (await q(`select copy_training_plan($1, $2, current_date, 'Plán pre Evu') id`, [tpl, clientId])).rows[0].id;
      workoutId = (await q(`select id from plan_workouts where plan_id = $1 order by scheduled_date limit 1`, [planId])).rows[0].id;
      const ex = (await q(`insert into exercises (trainer_id, name, muscle_group, equipment) values ($1, 'Môj cvik', 'nohy', 'stroj') returning id`, [trainer])).rows[0].id;
      await q(`insert into workout_exercises (trainer_id, workout_id, exercise_id, position, sets, reps, load_kg, group_type, group_key) values ($1, $2, $3, 9, 3, '12', 20, 'superset', 'Z')`, [trainer, workoutId, ex]);
      await q(`update workout_exercises set sets = 4 where workout_id = $1 and position = 0`, [workoutId]);
    });
    // koncept klient nevidí
    expect((await as(clientUser, (q) => q('select * from training_plans'))).rowCount).toBe(0);
  });

  it('4. zverejnenie plánu – klient ho vidí', async () => {
    await as(trainer, (q) => q(`update training_plans set status = 'published', published_at = now() where id = $1`, [planId]));
    const r = await as(clientUser, (q) => q(`select count(*)::int n from workout_exercises where workout_id = $1`, [workoutId]));
    expect(r.rows[0].n).toBe(5);
  });

  it('5. jedálniček: deň, jedlo, suroviny so zmenou gramáže, zverejnenie', async () => {
    await as(trainer, async (q) => {
      mealPlanId = (await q(`insert into meal_plans (trainer_id, client_id, name, mode, training_kcal) values ($1, $2, 'Jedálniček Eva', 'both', 1800) returning id`, [trainer, clientId])).rows[0].id;
      const day = (await q(`insert into meal_days (trainer_id, plan_id, name) values ($1, $2, 'Tréningový deň') returning id`, [trainer, mealPlanId])).rows[0].id;
      const meal = (await q(`insert into meals (trainer_id, day_id, name) values ($1, $2, 'Obed') returning id`, [trainer, day])).rows[0].id;
      const rice = (await q(`select id from foods where name = 'Ryža basmati'`)).rows[0].id;
      const item = (await q(`insert into meal_items (trainer_id, meal_id, food_id, grams) values ($1, $2, $3, 80) returning id`, [trainer, meal, rice])).rows[0].id;
      await q(`update meal_items set grams = 100 where id = $1`, [item]);
      await q(`update meal_plans set status = 'published' where id = $1`, [mealPlanId]);
    });
    const r = await as(clientUser, (q) => q(`select mi.grams, f.kcal from meal_items mi join foods f on f.id = mi.food_id`));
    expect(r.rows).toEqual([{ grams: '100.0', kcal: '351.0' }]);
  });

  it('6. klient zapíše tréning a označí ho ako splnený', async () => {
    await as(clientUser, async (q) => {
      const log = (await q(`insert into workout_logs (trainer_id, client_id, workout_id, completed, comment) values ($1, $2, $3, true, 'Išlo to!') returning id`, [trainer, clientId, workoutId])).rows[0].id;
      const ex = (await q(`select id, exercise_id from workout_exercises where workout_id = $1 order by position`, [workoutId])).rows;
      for (const [i, e] of ex.entries()) {
        await q(`insert into set_logs (trainer_id, client_id, log_id, workout_exercise_id, exercise_id, set_no, reps, load_kg) values ($1, $2, $3, $4, $5, 1, 10, $6)`,
          [trainer, clientId, log, e.id, e.exercise_id, 10 + i]);
      }
      await q(`insert into comments (trainer_id, client_id, target_type, target_id, body) values ($1, $2, 'workout', $3, 'Bolelo koleno')`, [trainer, clientId, workoutId]);
    });
    const r = await as(trainer, (q) => q(`select l.completed, l.prescription->'exercises'->0->>'sets' sets, (select count(*)::int from set_logs s where s.log_id = l.id) n
                                            from workout_logs l where workout_id = $1`, [workoutId]));
    expect(r.rows[0]).toEqual({ completed: true, sets: '4', n: 5 });
  });

  it('7. klient odošle check-in, tréner ho vyhodnotí a odpovie', async () => {
    checkinId = await as(clientUser, async (q) => (await q(
      `insert into checkins (trainer_id, client_id, period_date, weight_kg, energy, answers) values ($1, $2, current_date, 70.5, 7, '{"q1":"dobre"}') returning id`, [trainer, clientId])).rows[0].id);
    const pending = await as(trainer, (q) => q(`select id from checkins where reviewed_at is null and client_id = $1`, [clientId]));
    expect(pending.rows.map((r) => r.id)).toEqual([checkinId]);
    await as(trainer, async (q) => {
      await q(`update checkins set trainer_reply = 'Super, pokračuj!', replied_at = now(), reviewed_at = now() where id = $1`, [checkinId]);
      await q(`insert into client_notes (trainer_id, client_id, checkin_id, body) values ($1, $2, $3, 'Sledovať koleno')`, [trainer, clientId, checkinId]);
      await q(`insert into messages (trainer_id, client_id, sender_id, body) values ($1, $2, $1, 'Odpoveď na check-in')`, [trainer, clientId]);
    });
    const seen = await as(clientUser, async (q) => ({
      ci: (await q(`select trainer_reply from checkins where id = $1`, [checkinId])).rows[0],
      notes: (await q(`select * from client_notes`)).rowCount,
      msgs: (await q(`select body from messages`)).rows.map((r) => r.body),
    }));
    expect(seen).toEqual({ ci: { trainer_reply: 'Super, pokračuj!' }, notes: 0, msgs: ['Odpoveď na check-in'] });
  });

  it('8. vypnutie modulu skryje údaje aj na serveri', async () => {
    await as(trainer, (q) => q(`update clients set mod_nutrition = false, mod_checkins = false where id = $1`, [clientId]));
    const r = await as(clientUser, async (q) => [(await q('select * from meal_plans')).rowCount, (await q('select * from checkins')).rowCount]);
    expect(r).toEqual([0, 0]);
  });
});
