-- =====================================================================
-- Ukážkové dáta (spúšťa iba service_role cez scripts/seed-demo.mjs)
--   seed_demo_trainer  – šablóny, recepty, šablóny správ
--   seed_demo_personal – osobné tréningy (balík, termíny, platby)
--   seed_demo_online   – online koučing (jedálniček, check-iny)
-- Všetky dátumy sú relatívne k dnešku.
-- =====================================================================

create or replace function public.demo_ex(p_name text) returns uuid language sql stable as $$
  select id from public.exercises where trainer_id is null and name = p_name limit 1
$$;
create or replace function public.demo_food(p_name text) returns uuid language sql stable as $$
  select id from public.foods where trainer_id is null and name = p_name limit 1
$$;

-- pridá cvik do tréningu
create or replace function public.demo_add_ex(p_trainer uuid, p_workout uuid, p_pos int, p_ex text,
  p_sets int, p_reps text, p_load numeric, p_rest int, p_rir numeric default 2, p_group text default null,
  p_group_type text default 'single', p_notes text default null, p_sub text default null)
returns uuid language sql as $$
  insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, sets, reps, load_kg, rest_sec, rir,
    group_key, group_type, notes, substitute_exercise_id, tempo)
  values (p_trainer, p_workout, public.demo_ex(p_ex), p_pos, p_sets, p_reps, p_load, p_rest, p_rir,
    p_group, p_group_type, p_notes, case when p_sub is null then null else public.demo_ex(p_sub) end,
    case when p_group_type = 'single' then '3-1-1-0' else null end)
  returning id
$$;

-- zapíše odcvičený tréning podľa zadania (váha * p_factor)
create or replace function public.demo_log_workout(p_workout uuid, p_factor numeric, p_comment text default null)
returns uuid language plpgsql as $$
declare v_log uuid; w record; r record; i int;
begin
  select pw.*, tp.client_id into w from public.plan_workouts pw join public.training_plans tp on tp.id = pw.plan_id
  where pw.id = p_workout;
  insert into public.workout_logs (trainer_id, client_id, workout_id, performed_on, completed, comment, feeling)
  values (w.trainer_id, w.client_id, w.id, w.scheduled_date, true, p_comment, 4) returning id into v_log;
  for r in select * from public.workout_exercises where workout_id = p_workout order by position loop
    for i in 1..coalesce(r.sets, 3) loop
      insert into public.set_logs (trainer_id, client_id, log_id, workout_exercise_id, exercise_id, set_no, reps, load_kg)
      values (w.trainer_id, w.client_id, v_log, r.id, r.exercise_id, i,
              coalesce(nullif(split_part(r.reps, '-', 2), '')::int, nullif(regexp_replace(r.reps, '\D', '', 'g'), '')::int, 10) - (i - 1) / 2,
              case when r.load_kg is null then null else round(r.load_kg * p_factor / 2.5) * 2.5 end);
    end loop;
  end loop;
  return v_log;
end $$;

-- ---------------------------------------------------------------------
create or replace function public.seed_demo_trainer(p_trainer uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_plan uuid; v_w uuid; v_mp uuid; v_day uuid; v_meal uuid; v_rec uuid;
begin
  update public.profiles set full_name = coalesce(full_name, 'Tomáš Tréner') where id = p_trainer;
  insert into public.trainer_settings (trainer_id, business_name) values (p_trainer, 'Tomáš Tréner – Fitness')
  on conflict (trainer_id) do update set business_name = excluded.business_name;

  -- vlastný cvik
  insert into public.exercises (trainer_id, name, muscle_group, equipment, video_url, instructions)
  values (p_trainer, 'Landmine press v kľaku', 'ramená', 'veľká činka', 'https://www.youtube.com/watch?v=example',
          'Kľak na jednom kolene, tlač šikmo hore, spevnené brucho.');

  -- šablóna 1: Full body 3×
  insert into public.training_plans (trainer_id, is_template, name, description, weeks, training_days)
  values (p_trainer, true, 'Full body pre začiatočníkov 3×', 'Celotelový plán, 3 dni v týždni, progresia záťaže.', 4, '{0,2,4}')
  returning id into v_plan;
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name)
  values (p_trainer, v_plan, 1, 0, 0, 'Full body A') returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Goblet drep', 3, '10-12', 16, 90);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Tlak s jednoručkami na šikmej lavičke', 3, '10-12', 14, 90);
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Sťahovanie kladky k hrudníku', 3, '10-12', 40, 90);
  perform public.demo_add_ex(p_trainer, v_w, 3, 'Plank', 3, '30 s', null, 45);
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name)
  values (p_trainer, v_plan, 1, 2, 0, 'Full body B') returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Rumunský mŕtvy ťah', 3, '8-10', 40, 120);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Tlak s jednoručkami v sede', 3, '10-12', 10, 90);
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Jednoručné veslovanie', 3, '10-12', 16, 90);
  perform public.demo_add_ex(p_trainer, v_w, 3, 'Dead bug', 3, '10', null, 45);
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name)
  values (p_trainer, v_plan, 1, 4, 0, 'Full body C') returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Leg press', 3, '12', 80, 90);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Kľuky', 3, '8-12', null, 60, 2, 'A', 'superset');
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Veslovanie na kladke v sede', 3, '10-12', 35, 90, 2, 'A', 'superset');
  perform public.demo_add_ex(p_trainer, v_w, 3, 'Farmárska chôdza', 3, '30 m', 20, 60);
  perform public.copy_week_internal(v_plan, 1, 2);
  perform public.copy_week_internal(v_plan, 1, 3);
  perform public.copy_week_internal(v_plan, 1, 4);

  -- šablóna 2: kondičný okruh
  insert into public.training_plans (trainer_id, is_template, name, description, weeks, training_days)
  values (p_trainer, true, 'Kondičný okruh 2×', 'Okruhový tréning na spaľovanie a kondíciu.', 4, '{1,3}')
  returning id into v_plan;
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name)
  values (p_trainer, v_plan, 1, 1, 0, 'Okruh') returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Kettlebell swing', 1, '15', 16, 0, null, 'O', 'circuit');
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Výpady s jednoručkami', 1, '10/nohu', 8, 0, null, 'O', 'circuit');
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Kľuky', 1, '10', null, 0, null, 'O', 'circuit');
  perform public.demo_add_ex(p_trainer, v_w, 3, 'Burpees', 1, '8', null, 90, null, 'O', 'circuit');
  update public.workout_exercises set group_rounds = 4 where workout_id = v_w;

  -- recepty
  insert into public.recipes (trainer_id, name, servings, instructions)
  values (p_trainer, 'Proteínová ovsená kaša', 1, 'Vločky povar v mlieku, primiešaj proteín, navrch ovocie.')
  returning id into v_rec;
  insert into public.recipe_items (trainer_id, recipe_id, food_id, grams, position) values
    (p_trainer, v_rec, public.demo_food('Ovsené vločky'), 60, 0),
    (p_trainer, v_rec, public.demo_food('Mlieko 1,5 %'), 200, 1),
    (p_trainer, v_rec, public.demo_food('Srvátkový proteín'), 25, 2),
    (p_trainer, v_rec, public.demo_food('Čučoriedky'), 80, 3);
  insert into public.recipes (trainer_id, name, servings, instructions)
  values (p_trainer, 'Kuracie prsia s ryžou a zeleninou', 2, 'Ryžu uvar, mäso opeč na oleji, zeleninu podus.')
  returning id into v_rec;
  insert into public.recipe_items (trainer_id, recipe_id, food_id, grams, state, position) values
    (p_trainer, v_rec, public.demo_food('Kuracie prsia'), 300, 'raw', 0),
    (p_trainer, v_rec, public.demo_food('Ryža basmati'), 160, 'raw', 1),
    (p_trainer, v_rec, public.demo_food('Brokolica'), 300, 'raw', 2),
    (p_trainer, v_rec, public.demo_food('Olivový olej'), 10, 'raw', 3);

  -- vlastná potravina bez úplných údajov (ukážka neúplného súčtu)
  insert into public.foods (trainer_id, name, category, basis, portion_name, portion_grams, kcal, protein, fat, carbs, allergens)
  values (p_trainer, 'Proteínová tyčinka (domáca)', 'doplnky', 'portion', 'tyčinka', 45, 190, 15, null, null, '{mlieko,orechy}');

  -- šablóna jedálnička
  insert into public.meal_plans (trainer_id, is_template, name, mode, training_kcal, training_protein, training_fat, training_carbs,
    rest_kcal, rest_protein, rest_fat, rest_carbs, notes)
  values (p_trainer, true, 'Redukcia 1 800 kcal', 'both', 1900, 140, 60, 195, 1700, 140, 65, 140,
          'Pitný režim aspoň 2,5 l denne.')
  returning id into v_mp;
  insert into public.meal_days (trainer_id, plan_id, position, name, day_type) values (p_trainer, v_mp, 0, 'Tréningový deň', 'training')
  returning id into v_day;
  perform public.insert_recipe_as_meal_internal(p_trainer, (select id from public.recipes where trainer_id = p_trainer and name = 'Proteínová ovsená kaša'), v_day, 'Raňajky');
  perform public.insert_recipe_as_meal_internal(p_trainer, (select id from public.recipes where trainer_id = p_trainer and name = 'Kuracie prsia s ryžou a zeleninou'), v_day, 'Obed');

  -- šablóny správ
  insert into public.message_templates (trainer_id, title, body) values
    (p_trainer, 'Pochvala po check-ine', 'Ahoj {meno}, super týždeň! Vidím pekný progres, len tak ďalej. Na budúci týždeň pridáme trochu záťaže.'),
    (p_trainer, 'Pripomienka check-inu', 'Ahoj {meno}, nezabudni prosím dnes vyplniť týždenný check-in. Ďakujem!'),
    (p_trainer, 'Obnova spolupráce', 'Ahoj {meno}, tvoj balík sa blíži ku koncu. Chceš pokračovať? Rád ti pripravím ďalší blok.'),
    (p_trainer, 'Úprava plánu', 'Ahoj {meno}, upravil som ti plán na ďalší týždeň. Pozri si ho prosím v aplikácii.');
end $$;

-- interné verzie bez kontroly auth.uid() (pre seed)
create or replace function public.copy_week_internal(p_plan uuid, p_from int, p_to int) returns void
language plpgsql as $$
declare r record; v_new uuid; v_start date;
begin
  select start_date into v_start from public.training_plans where id = p_plan;
  for r in select * from public.plan_workouts where plan_id = p_plan and week = p_from order by weekday, position loop
    insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, notes, scheduled_date)
    values (r.trainer_id, p_plan, p_to, r.weekday, r.position, r.name, r.notes, public.plan_slot_date(v_start, p_to, r.weekday))
    returning id into v_new;
    insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, group_type, group_key,
      group_rounds, sets, reps, load_kg, load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id)
    select trainer_id, v_new, exercise_id, position, group_type, group_key, group_rounds, sets, reps,
           case when load_kg is null then null else load_kg + 2.5 * (p_to - p_from) end,
           load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id
    from public.workout_exercises where workout_id = r.id;
  end loop;
end $$;

create or replace function public.insert_recipe_as_meal_internal(p_trainer uuid, p_recipe uuid, p_day uuid, p_name text)
returns uuid language plpgsql as $$
declare v_new uuid; v_pos int;
begin
  select coalesce(max(position), -1) + 1 into v_pos from public.meals where day_id = p_day;
  insert into public.meals (trainer_id, day_id, position, name, servings, instructions, note, time_label)
  select p_trainer, p_day, v_pos, p_name || ': ' || name, servings, instructions, note, null
  from public.recipes where id = p_recipe returning id into v_new;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position)
  select p_trainer, v_new, food_id, grams, state, position from public.recipe_items where recipe_id = p_recipe;
  return v_new;
end $$;

-- ---------------------------------------------------------------------
create or replace function public.seed_demo_personal(p_trainer uuid, p_client_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_client uuid; v_client2 uuid; v_pkg uuid; v_pkg2 uuid; v_plan uuid; v_w uuid;
  v_monday date := date_trunc('week', current_date)::date;
  r record;
begin
  insert into public.clients (trainer_id, user_id, full_name, email, phone, status, cooperation, goal, experience,
    availability, equipment, limitations, food_preferences, mod_training, mod_nutrition, mod_checkins, mod_calendar,
    mod_messages, mod_progress, invited_at, height_cm)
  values (p_trainer, p_client_user, 'Peter Novák', (select email from auth.users where id = p_client_user), '+421 905 111 222',
    'active', 'personal', 'Zvýšiť silu a schudnúť 5 kg pred letom.', 'Rok cvičí sám, technika drepu potrebuje prácu.',
    'Po, St, Pi večer po 17:00', 'Posilňovňa – plné vybavenie', 'Občas bolesť ľavého ramena pri tlakoch nad hlavu.',
    'Bez obmedzení, nerád ryby.', true, false, false, true, true, true, now() - interval '30 days', 182)
  returning id into v_client;

  insert into public.intake_forms (trainer_id, client_id, status, answers, sent_at, submitted_at)
  values (p_trainer, v_client, 'submitted', jsonb_build_object(
    'goal', 'Silnejší drep a mŕtvy ťah, mínus 5 kg', 'experience', '1 rok, 3× týždenne',
    'availability', 'Po, St, Pi po 17:00', 'equipment', 'Posilňovňa',
    'limitations', 'Ľavé rameno – pobolieva pri tlakoch nad hlavu', 'food_preferences', 'Nemám rád ryby',
    'allergies', '', 'intolerances', '', 'sleep', '7 hodín', 'job', 'Kancelária, veľa sedenia'),
    now() - interval '30 days', now() - interval '29 days');

  insert into public.client_notes (trainer_id, client_id, body, pinned) values
    (p_trainer, v_client, 'Pri tlakoch nad hlavu radšej landmine press. Sledovať rameno.', true),
    (p_trainer, v_client, 'Motivuje ho vidieť čísla – ukazovať progres na drepe.', false);

  -- balík 10 tréningov
  insert into public.packages (trainer_id, client_id, kind, name, sessions_total, valid_from, valid_until, price_eur)
  values (p_trainer, v_client, 'package', 'Balík 10 osobných tréningov', 10, current_date - 21, current_date + 69, 350)
  returning id into v_pkg;
  insert into public.payments (trainer_id, client_id, package_id, amount_eur, description, due_date, status, paid_on)
  values (p_trainer, v_client, v_pkg, 350, 'Balík 10 osobných tréningov', current_date - 21, 'paid', current_date - 22);

  -- termíny: 5 absolvovaných, 1 neúčasť (bez odpočtu), dnes, budúce
  insert into public.appointments (trainer_id, client_id, kind, starts_at, status, location, package_id, deducted)
  select p_trainer, v_client, 'personal', (d + time '17:30') at time zone 'Europe/Bratislava', s, 'Gym Centrum', v_pkg, false
  from (values (current_date - 19, 'completed'), (current_date - 16, 'completed'), (current_date - 14, 'completed'),
               (current_date - 12, 'no_show'), (current_date - 9, 'completed'), (current_date - 5, 'completed'),
               (current_date, 'scheduled'), (current_date + 2, 'scheduled'), (current_date + 5, 'scheduled')) t(d, s);
  insert into public.appointments (trainer_id, client_id, kind, starts_at, status, note)
  values (p_trainer, v_client, 'progress', (current_date + 7 + time '18:30') at time zone 'Europe/Bratislava', 'scheduled',
          'Meranie a fotky po mesiaci');

  -- tréningový plán (zverejnený)
  insert into public.training_plans (trainer_id, client_id, name, description, start_date, weeks, training_days, status, published_at)
  values (p_trainer, v_client, 'Sila 3× týždenne', 'Dôraz na drep, tlak a ťah. Progresia +2,5 kg týždenne.',
          v_monday - 21, 6, '{0,2,4}', 'published', now() - interval '21 days')
  returning id into v_plan;
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, scheduled_date)
  values (p_trainer, v_plan, 1, 0, 0, 'Deň A – drep', v_monday - 21) returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Drep s veľkou činkou', 4, '5', 80, 180, 2, null, 'single', 'Hĺbka aspoň paralela, kolená von.');
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Rumunský mŕtvy ťah', 3, '8', 70, 120);
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Výpony v stoji', 3, '12', 60, 60);
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, scheduled_date)
  values (p_trainer, v_plan, 1, 2, 0, 'Deň B – tlak', v_monday - 19) returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Tlak na lavičke', 4, '5', 70, 180);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Tlak nad hlavu', 3, '10', 25, 90, 2, null, 'single', 'Namiesto tlaku nad hlavu (rameno).');
  update public.workout_exercises set exercise_id = (select id from public.exercises where trainer_id = p_trainer and name = 'Landmine press v kľaku')
   where workout_id = v_w and position = 1;
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Tricepsové sťahovanie kladky', 3, '12', 25, 60, 2, 'A', 'superset');
  perform public.demo_add_ex(p_trainer, v_w, 3, 'Upažovanie s jednoručkami', 3, '15', 8, 60, 2, 'A', 'superset');
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, scheduled_date)
  values (p_trainer, v_plan, 1, 4, 0, 'Deň C – ťah', v_monday - 17) returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Mŕtvy ťah', 3, '5', 100, 180);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Príťahy na hrazde', 3, '6-8', null, 120, 2, null, 'single', null, 'Sťahovanie kladky k hrudníku');
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Veslovanie s veľkou činkou', 3, '8-10', 60, 90);
  for i in 2..6 loop perform public.copy_week_internal(v_plan, 1, i); end loop;

  -- odcvičené tréningy (okrem jedného vynechaného)
  for r in select id, scheduled_date from public.plan_workouts where plan_id = v_plan and scheduled_date < current_date
           order by scheduled_date loop
    if r.scheduled_date <> v_monday - 12 then
      perform public.demo_log_workout(r.id, 1.0, case when r.scheduled_date = v_monday - 5 then 'Drep išiel ľahko, rameno OK.' end);
    end if;
  end loop;

  insert into public.messages (trainer_id, client_id, sender_id, body, created_at, read_at) values
    (p_trainer, v_client, p_trainer, 'Ahoj Peter, v stredu skúsime drep 85 kg. Dobre sa vyspi!', now() - interval '2 days', now() - interval '2 days'),
    (p_trainer, v_client, p_client_user, 'Jasné, budem tam o 17:30.', now() - interval '1 day', null);

  -- druhý klient na osobné tréningy (bez účtu, pozastavený, neuhradená platba)
  insert into public.clients (trainer_id, full_name, email, phone, status, cooperation, goal, mod_training, mod_calendar)
  values (p_trainer, 'Martin Kováč', 'martin.kovac@example.com', '+421 907 333 444', 'paused', 'personal',
          'Návrat po zranení kolena', true, true)
  returning id into v_client2;
  insert into public.packages (trainer_id, client_id, kind, name, sessions_total, valid_from, valid_until, price_eur)
  values (p_trainer, v_client2, 'package', 'Balík 5 osobných tréningov', 5, current_date - 40, current_date + 20, 190)
  returning id into v_pkg2;
  insert into public.appointments (trainer_id, client_id, kind, starts_at, status, location, package_id, deducted)
  select p_trainer, v_client2, 'personal', (current_date - d + time '07:00') at time zone 'Europe/Bratislava', 'completed', 'Gym Centrum', v_pkg2, true
  from unnest(array[35, 30, 25, 20]) d;
  insert into public.appointments (trainer_id, client_id, kind, starts_at, status, package_id, deducted, note)
  values (p_trainer, v_client2, 'personal', (current_date - 15 + time '07:00') at time zone 'Europe/Bratislava', 'cancelled', v_pkg2, false,
          'Zrušené 24 h vopred – neodpočítané');
  insert into public.payments (trainer_id, client_id, package_id, amount_eur, description, due_date, status)
  values (p_trainer, v_client2, v_pkg2, 190, 'Balík 5 osobných tréningov', current_date - 10, 'unpaid');
  return v_client;
end $$;

-- ---------------------------------------------------------------------
create or replace function public.seed_demo_online(p_trainer uuid, p_client_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_client uuid; v_client2 uuid; v_pkg uuid; v_plan uuid; v_w uuid; v_mp uuid; v_day uuid; v_meal uuid; v_ci uuid;
  v_monday date := date_trunc('week', current_date)::date;
  v_last_sunday date := date_trunc('week', current_date)::date - 1;
  r record; i int;
begin
  insert into public.clients (trainer_id, user_id, full_name, email, phone, status, cooperation, goal, experience,
    availability, equipment, limitations, food_preferences, allergies, intolerances, mod_training, mod_nutrition,
    mod_checkins, mod_calendar, mod_messages, mod_progress, checkin_weekday, checkin_every_weeks, checkin_start,
    checkin_questions, invited_at, height_cm)
  values (p_trainer, p_client_user, 'Jana Horváthová', (select email from auth.users where id = p_client_user), '+421 948 555 666',
    'active', 'online', 'Schudnúť 6 kg a spevniť postavu.', 'Začiatočníčka, predtým skupinové lekcie.',
    '4× týždenne po 45–60 min, ráno', 'Fitnescentrum pri práci', 'Citlivé kríže pri dlhom státí.',
    'Nejem bravčové, rada varím, obľubujem ryby.', '{orechy}', '{laktóza}',
    true, true, true, true, true, true, 6, 1, v_last_sunday - 28,
    '[{"id":"q1","text":"Čo sa ti tento týždeň podarilo?"},{"id":"q2","text":"S čím potrebuješ pomôcť?"}]'::jsonb,
    now() - interval '35 days', 168)
  returning id into v_client;

  insert into public.intake_forms (trainer_id, client_id, status, answers, sent_at, submitted_at)
  values (p_trainer, v_client, 'submitted', jsonb_build_object(
    'goal', 'Mínus 6 kg, pevnejšie nohy a zadok', 'experience', 'Pol roka skupinové lekcie',
    'availability', '4× týždenne ráno 6:30–7:30', 'equipment', 'Fitnescentrum (činky, kladky, stroje)',
    'limitations', 'Kríže pri dlhom státí', 'food_preferences', 'Nejem bravčové, mám rada ryby',
    'allergies', 'orechy', 'intolerances', 'laktóza', 'sleep', '6 hodín', 'job', 'Účtovníčka, sedavá práca'),
    now() - interval '35 days', now() - interval '34 days');

  insert into public.client_notes (trainer_id, client_id, body, pinned) values
    (p_trainer, v_client, 'Alergia na orechy – pozor pri receptoch a tyčinkách!', true);

  -- mesačný paušál
  insert into public.packages (trainer_id, client_id, kind, name, valid_from, price_eur)
  values (p_trainer, v_client, 'monthly', 'Online koučing – mesačne', current_date - 35, 120) returning id into v_pkg;
  insert into public.payments (trainer_id, client_id, package_id, amount_eur, description, period_month, due_date, status, paid_on) values
    (p_trainer, v_client, v_pkg, 120, 'Online koučing', date_trunc('month', current_date - 31)::date, date_trunc('month', current_date - 31)::date + 4, 'paid', date_trunc('month', current_date - 31)::date + 2),
    (p_trainer, v_client, v_pkg, 120, 'Online koučing', date_trunc('month', current_date)::date, date_trunc('month', current_date)::date + 4,
       case when current_date > date_trunc('month', current_date)::date + 4 then 'unpaid' else 'unpaid' end, null);

  -- tréningový plán horná/dolná 4×
  insert into public.training_plans (trainer_id, client_id, name, description, start_date, weeks, training_days, status, published_at)
  values (p_trainer, v_client, 'Horná / dolná 4×', 'Rána 6:30, max. 60 min. Pred tréningom 5 min rozcvička.',
          v_monday - 21, 4, '{0,1,3,4}', 'published', now() - interval '21 days') returning id into v_plan;
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, scheduled_date)
  values (p_trainer, v_plan, 1, 0, 0, 'Dolná časť A', v_monday - 21) returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Goblet drep', 3, '10-12', 16, 90);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Hip thrust', 3, '10-12', 50, 90);
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Zakopávanie na stroji', 3, '12', 25, 60, 2, 'A', 'superset');
  perform public.demo_add_ex(p_trainer, v_w, 3, 'Pallof press', 3, '12/stranu', 10, 60, 2, 'A', 'superset');
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, scheduled_date)
  values (p_trainer, v_plan, 1, 1, 0, 'Horná časť A', v_monday - 20) returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Sťahovanie kladky k hrudníku', 3, '10-12', 35, 90);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Tlak s jednoručkami na šikmej lavičke', 3, '10-12', 10, 90);
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Face pull', 3, '15', 15, 60);
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, scheduled_date)
  values (p_trainer, v_plan, 1, 3, 0, 'Dolná časť B', v_monday - 18) returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Rumunský mŕtvy ťah', 3, '10', 30, 90, 2, null, 'single', 'Neutrálny chrbát – kríže!');
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Bulharský drep', 3, '10/nohu', 6, 90);
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Dead bug', 3, '10', null, 45);
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, scheduled_date)
  values (p_trainer, v_plan, 1, 4, 0, 'Horná časť B + kardio', v_monday - 17) returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Veslovanie na kladke v sede', 3, '12', 30, 90);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Tlak s jednoručkami v sede', 3, '12', 7, 90);
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Chôdza do kopca na páse', 1, '20 min', null, 0);
  for i in 2..4 loop perform public.copy_week_internal(v_plan, 1, i); end loop;

  -- odcvičené tréningy; posledné dva naplánované pred dneškom sú vynechané (upozornenie)
  for r in select id, scheduled_date,
                  row_number() over (order by scheduled_date desc) as rn
           from public.plan_workouts where plan_id = v_plan and scheduled_date < current_date loop
    if r.rn > 2 then
      perform public.demo_log_workout(r.id, 1.0);
    end if;
  end loop;

  -- jedálniček (zverejnený)
  insert into public.meal_plans (trainer_id, client_id, name, mode, status, start_date, training_kcal, training_protein,
    training_fat, training_carbs, rest_kcal, rest_protein, rest_fat, rest_carbs, notes, published_at)
  values (p_trainer, v_client, 'Jedálniček – redukcia', 'both', 'published', v_monday - 21, 1750, 125, 55, 185,
          1550, 125, 60, 125, 'Bez orechov a laktózy. Pitný režim 2,5 l.', now() - interval '21 days') returning id into v_mp;

  insert into public.meal_days (trainer_id, plan_id, position, name, day_type, weekdays)
  values (p_trainer, v_mp, 0, 'Tréningový deň', 'training', '{0,1,3,4}') returning id into v_day;
  insert into public.meals (trainer_id, day_id, position, name, time_label, instructions, alternative)
  values (p_trainer, v_day, 0, 'Raňajky – ovsená kaša', '6:00', 'Vločky zalej vodou, povar 3 min, vmiešaj jogurt a ovocie.',
          'Tofu praženica s chlebom') returning id into v_meal;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position, substitute_food_id, substitute_grams) values
    (p_trainer, v_meal, public.demo_food('Ovsené vločky'), 50, 'raw', 0, null, null),
    (p_trainer, v_meal, public.demo_food('Grécky jogurt 0 %'), 150, 'raw', 1, public.demo_food('Tofu'), 120),
    (p_trainer, v_meal, public.demo_food('Čučoriedky'), 100, 'raw', 2, public.demo_food('Jablko'), 120);
  insert into public.meals (trainer_id, day_id, position, name, time_label, instructions)
  values (p_trainer, v_day, 1, 'Obed – losos s ryžou', '12:00', 'Lososa upeč na 200 °C 15 min. Ryžu uvar.')
  returning id into v_meal;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position) values
    (p_trainer, v_meal, public.demo_food('Losos'), 130, 'raw', 0),
    (p_trainer, v_meal, public.demo_food('Ryža basmati'), 60, 'raw', 1),
    (p_trainer, v_meal, public.demo_food('Brokolica'), 200, 'raw', 2),
    (p_trainer, v_meal, public.demo_food('Olivový olej'), 5, 'raw', 3);
  insert into public.meals (trainer_id, day_id, position, name, time_label, note)
  values (p_trainer, v_day, 2, 'Desiata po tréningu', '9:30', 'Môžeš zjesť aj cestou z práce.') returning id into v_meal;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position) values
    (p_trainer, v_meal, public.demo_food('Banán'), 120, 'raw', 0),
    (p_trainer, v_meal, public.demo_food('Srvátkový proteín'), 30, 'raw', 1);
  insert into public.meals (trainer_id, day_id, position, name, time_label, instructions)
  values (p_trainer, v_day, 3, 'Večera – kuracie s batátmi', '18:30', 'Batáty nakrájaj a upeč, mäso ugriluj.')
  returning id into v_meal;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position) values
    (p_trainer, v_meal, public.demo_food('Kuracie prsia'), 150, 'raw', 0),
    (p_trainer, v_meal, public.demo_food('Batáty'), 200, 'raw', 1),
    (p_trainer, v_meal, public.demo_food('Paprika'), 150, 'raw', 2);

  insert into public.meal_days (trainer_id, plan_id, position, name, day_type, weekdays)
  values (p_trainer, v_mp, 1, 'Voľný deň', 'rest', '{2,5,6}') returning id into v_day;
  insert into public.meals (trainer_id, day_id, position, name, time_label) values (p_trainer, v_day, 0, 'Raňajky – vajíčka', '8:00')
  returning id into v_meal;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position) values
    (p_trainer, v_meal, public.demo_food('Vajce'), 120, 'raw', 0),
    (p_trainer, v_meal, public.demo_food('Celozrnný chlieb'), 60, 'raw', 1),
    (p_trainer, v_meal, public.demo_food('Paradajky'), 150, 'raw', 2);
  insert into public.meals (trainer_id, day_id, position, name, time_label) values (p_trainer, v_day, 1, 'Obed – šošovicový šalát', '12:30')
  returning id into v_meal;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position) values
    (p_trainer, v_meal, public.demo_food('Šošovica červená'), 70, 'raw', 0),
    (p_trainer, v_meal, public.demo_food('Tuniak vo vlastnej šťave'), 100, 'cooked', 1),
    (p_trainer, v_meal, public.demo_food('Uhorka'), 150, 'raw', 2),
    (p_trainer, v_meal, public.demo_food('Olivový olej'), 8, 'raw', 3);
  insert into public.meals (trainer_id, day_id, position, name, time_label) values (p_trainer, v_day, 2, 'Večera – morčacie so zeleninou', '18:30')
  returning id into v_meal;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position) values
    (p_trainer, v_meal, public.demo_food('Morčacie prsia'), 150, 'raw', 0),
    (p_trainer, v_meal, public.demo_food('Zemiaky'), 200, 'raw', 1),
    (p_trainer, v_meal, public.demo_food('Špenát'), 100, 'raw', 2);

  -- check-iny: 3 vyhodnotené, posledný čaká na vyhodnotenie
  for i in 0..3 loop
    insert into public.checkins (trainer_id, client_id, period_date, submitted_at, weight_kg, waist_cm, hips_cm, chest_cm,
      arm_cm, thigh_cm, workouts_done, workouts_planned, diet_adherence, energy, hunger, sleep, stress, recovery, answers,
      client_note, trainer_reply, replied_at, reviewed_at)
    values (p_trainer, v_client, v_last_sunday - (3 - i) * 7, (v_last_sunday - (3 - i) * 7 + time '19:00') at time zone 'Europe/Bratislava',
      74.8 - i * 0.6, 84 - i * 0.8, 104 - i * 0.5, 96 - i * 0.3, 30.5 - i * 0.1, 60 - i * 0.4,
      case when i = 3 then 2 else 4 end, 4, 7 + (i % 2), 6 + (i % 3), 5, 6, 5, 7,
      jsonb_build_object('q1', case when i = 3 then 'Dodržala som jedálniček aj cez víkend.' else 'Zvládla som všetky tréningy.' end,
                         'q2', case when i = 3 then 'Tento týždeň veľa práce, vynechala som 2 tréningy.' else '' end),
      case when i = 3 then 'Cítim sa lepšie, ale som unavená.' else null end,
      case when i < 3 then 'Výborne, pokračujeme!' end,
      case when i < 3 then (v_last_sunday - (3 - i) * 7 + 1)::timestamptz end,
      case when i < 3 then (v_last_sunday - (3 - i) * 7 + 1)::timestamptz end)
    returning id into v_ci;
  end loop;

  insert into public.messages (trainer_id, client_id, sender_id, body, created_at, read_at) values
    (p_trainer, v_client, p_trainer, 'Ahoj Jana, posielam upravený jedálniček na voľné dni.', now() - interval '3 days', now() - interval '3 days'),
    (p_trainer, v_client, p_client_user, 'Ďakujem! Môžem raňajky nahradiť niečím bez jogurtu?', now() - interval '5 hours', null),
    (p_trainer, v_client, p_client_user, 'A ešte – v stredu nestihnem tréning, môžem ho dať vo štvrtok?', now() - interval '4 hours', null);

  insert into public.appointments (trainer_id, client_id, kind, starts_at, status, location, note)
  values (p_trainer, v_client, 'online', (current_date + 1 + time '19:00') at time zone 'Europe/Bratislava', 'scheduled', 'Google Meet',
          'Mesačná online konzultácia');

  -- druhý online klient bez účtu: oneskorený check-in, plán končí o 5 dní
  insert into public.clients (trainer_id, full_name, email, status, cooperation, goal, mod_training, mod_nutrition, mod_checkins,
    checkin_weekday, checkin_start, allergies)
  values (p_trainer, 'Lucia Bieliková', 'lucia.bielikova@example.com', 'active', 'online', 'Pripraviť sa na polmaratón',
    true, true, true, 0, v_monday - 14, '{lepok}') returning id into v_client2;
  insert into public.training_plans (trainer_id, client_id, name, start_date, weeks, training_days, status, published_at)
  values (p_trainer, v_client2, 'Silový doplnok k behu', v_monday - 23, 4, '{1,4}', 'published', now() - interval '23 days')
  returning id into v_plan;
  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, scheduled_date)
  values (p_trainer, v_plan, 1, 1, 0, 'Sila pre bežca', public.plan_slot_date(v_monday - 23, 1, 1)) returning id into v_w;
  perform public.demo_add_ex(p_trainer, v_w, 0, 'Bulharský drep', 3, '8/nohu', 10, 90);
  perform public.demo_add_ex(p_trainer, v_w, 1, 'Výpony v stoji', 3, '15', 40, 60);
  perform public.demo_add_ex(p_trainer, v_w, 2, 'Plank', 3, '40 s', null, 45);
  for i in 2..4 loop perform public.copy_week_internal(v_plan, 1, i); end loop;
  insert into public.meal_plans (trainer_id, client_id, name, mode, status, training_kcal, training_protein, training_fat, training_carbs,
    rest_kcal, rest_protein, rest_fat, rest_carbs)
  values (p_trainer, v_client2, 'Bezlepkový jedálniček – návrh', 'targets', 'draft', 2300, 120, 70, 290, 2000, 120, 70, 230);
  insert into public.packages (trainer_id, client_id, kind, name, valid_from, price_eur)
  values (p_trainer, v_client2, 'monthly', 'Online koučing – mesačne', current_date - 40, 99) returning id into v_pkg;
  insert into public.payments (trainer_id, client_id, package_id, amount_eur, description, period_month, due_date, status, paid_on)
  values (p_trainer, v_client2, v_pkg, 99, 'Online koučing', date_trunc('month', current_date)::date, date_trunc('month', current_date)::date + 4, 'paid', date_trunc('month', current_date)::date + 1);
  return v_client;
end $$;

revoke execute on function public.seed_demo_trainer(uuid), public.seed_demo_personal(uuid, uuid),
  public.seed_demo_online(uuid, uuid), public.copy_week_internal(uuid, int, int),
  public.insert_recipe_as_meal_internal(uuid, uuid, uuid, text), public.demo_log_workout(uuid, numeric, text),
  public.demo_add_ex(uuid, uuid, int, text, int, text, numeric, int, numeric, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.seed_demo_trainer(uuid), public.seed_demo_personal(uuid, uuid),
  public.seed_demo_online(uuid, uuid) to service_role;
