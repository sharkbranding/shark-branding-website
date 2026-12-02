-- =====================================================================
-- Váha a merania zapísané trénerom + nepravidelný check-in
-- =====================================================================

-- 0 = nepravidelný check-in (bez pevného dňa, klient ho pošle kedykoľvek)
alter table public.clients drop constraint if exists clients_checkin_every_weeks_check;
alter table public.clients add constraint clients_checkin_every_weeks_check check (checkin_every_weeks between 0 and 8);

create table if not exists public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  measured_on date not null default current_date,
  weight_kg numeric(5,1),
  body_fat_pct numeric(4,1),
  waist_cm numeric(5,1), hips_cm numeric(5,1), chest_cm numeric(5,1), arm_cm numeric(5,1), thigh_cm numeric(5,1),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists body_measurements_client_idx on public.body_measurements (client_id, measured_on);

alter table public.body_measurements enable row level security;
drop policy if exists body_measurements_trainer on public.body_measurements;
create policy body_measurements_trainer on public.body_measurements for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
drop policy if exists body_measurements_client on public.body_measurements;
create policy body_measurements_client on public.body_measurements for select
  using (client_id = public.my_client_id() and (public.client_module('progress') or public.client_module('checkins')));

revoke all on public.body_measurements from anon;
grant select, insert, update, delete on public.body_measurements to authenticated;
grant all on public.body_measurements to service_role;

-- =====================================================================
-- Pozývací odkaz (bez servera): tréner vytvorí odkaz, klient sa cez neho
-- zaregistruje a automaticky sa spojí so svojím profilom.
-- =====================================================================
alter table public.clients add column if not exists invite_token text unique;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_token text := nullif(new.raw_user_meta_data->>'invite_token', '');
  v_invited boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('handle_new_user'));
  if v_token is not null then
    v_invited := exists (select 1 from public.clients where invite_token = v_token and user_id is null);
  end if;
  if coalesce(new.raw_app_meta_data->>'role', '') = 'trainer' then
    v_role := 'trainer';
  elsif v_invited then
    v_role := 'client';
  elsif not exists (select 1 from public.profiles where role = 'trainer') then
    v_role := 'trainer';
  else
    v_role := 'client';
  end if;
  insert into public.profiles (id, role, full_name, email)
  values (new.id, v_role, new.raw_user_meta_data->>'full_name', new.email)
  on conflict (id) do nothing;
  if v_role = 'trainer' then
    insert into public.trainer_settings (trainer_id) values (new.id) on conflict do nothing;
  elsif v_invited then
    update public.clients set user_id = new.id, invite_token = null
     where invite_token = v_token and user_id is null;
  end if;
  return new;
end $$;

-- čo pozvánka obsahuje (pre stránku pozvánky; iba meno a e-mail klienta a meno trénera)
create or replace function public.invite_info(p_token text)
returns table (client_name text, client_email text, trainer_name text)
language sql stable security definer set search_path = public as $$
  select c.full_name, c.email, coalesce(p.full_name, 'tréner')
  from public.clients c join public.profiles p on p.id = c.trainer_id
  where c.invite_token = p_token and c.user_id is null and p_token is not null and length(p_token) >= 20
$$;

-- prijatie pozvánky už existujúcim (neprepojeným) klientskym účtom
create or replace function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Najprv sa prihlás.'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'trainer') then
    raise exception 'Účet trénera nemôže prijať pozvánku klienta.';
  end if;
  if exists (select 1 from public.clients where user_id = auth.uid()) then
    raise exception 'Tento účet je už prepojený s klientom.';
  end if;
  update public.clients set user_id = auth.uid(), invite_token = null
   where invite_token = p_token and user_id is null and length(p_token) >= 20
  returning id into v_id;
  if v_id is null then raise exception 'Pozvánka je neplatná alebo už bola použitá.'; end if;
  return v_id;
end $$;

grant execute on function public.invite_info(text) to anon, authenticated;
grant execute on function public.accept_invite(text) to authenticated;

-- =====================================================================
-- Ukážkové dáta tlačidlom (bez servera) – klienti zatiaľ bez účtu;
-- do ich klientskej zóny sa dá vstúpiť cez pozývací odkaz.
-- =====================================================================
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
  values (p_trainer, p_client_user, 'Peter Novák', coalesce((select email from auth.users where id = p_client_user), 'peter@demo.sk'), '+421 905 111 222',
    'active', 'personal', 'Zvýšiť silu a schudnúť 5 kg pred letom.', 'Rok cvičí sám, technika drepu potrebuje prácu.',
    'Po, St, Pi večer po 17:00', 'Posilňovňa – plné vybavenie', 'Občas bolesť ľavého ramena pri tlakoch nad hlavu.',
    'Bez obmedzení, nerád ryby.', true, false, false, true, true, true, case when p_client_user is null then null else now() - interval '30 days' end, 182)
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
    (p_trainer, v_client, p_trainer, 'Ahoj Peter, v stredu skúsime drep 85 kg. Dobre sa vyspi!', now() - interval '2 days', now() - interval '2 days');
  if p_client_user is not null then
    insert into public.messages (trainer_id, client_id, sender_id, body, created_at, read_at) values
      (p_trainer, v_client, p_client_user, 'Jasné, budem tam o 17:30.', now() - interval '1 day', null);
  end if;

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
  values (p_trainer, p_client_user, 'Jana Horváthová', coalesce((select email from auth.users where id = p_client_user), 'jana@demo.sk'), '+421 948 555 666',
    'active', 'online', 'Schudnúť 6 kg a spevniť postavu.', 'Začiatočníčka, predtým skupinové lekcie.',
    '4× týždenne po 45–60 min, ráno', 'Fitnescentrum pri práci', 'Citlivé kríže pri dlhom státí.',
    'Nejem bravčové, rada varím, obľubujem ryby.', '{orechy}', '{laktóza}',
    true, true, true, true, true, true, 6, 1, v_last_sunday - 28,
    '[{"id":"q1","text":"Čo sa ti tento týždeň podarilo?"},{"id":"q2","text":"S čím potrebuješ pomôcť?"}]'::jsonb,
    case when p_client_user is null then null else now() - interval '35 days' end, 168)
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
    (p_trainer, v_client, p_trainer, 'Ahoj Jana, posielam upravený jedálniček na voľné dni.', now() - interval '3 days', now() - interval '3 days');
  if p_client_user is not null then
    insert into public.messages (trainer_id, client_id, sender_id, body, created_at, read_at) values
      (p_trainer, v_client, p_client_user, 'Ďakujem! Môžem raňajky nahradiť niečím bez jogurtu?', now() - interval '5 hours', null),
      (p_trainer, v_client, p_client_user, 'A ešte – v stredu nestihnem tréning, môžem ho dať vo štvrtok?', now() - interval '4 hours', null);
  end if;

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


create or replace function public.seed_demo_for_me() returns void
language plpgsql security definer set search_path = public as $$
declare v_trainer uuid := auth.uid();
begin
  if v_trainer is null or not public.is_trainer() then raise exception 'Iba pre trénera.'; end if;
  if exists (select 1 from public.clients where trainer_id = v_trainer and full_name in ('Peter Novák', 'Jana Horváthová')) then
    raise exception 'Ukážkové dáta už sú nahraté.';
  end if;
  perform public.seed_demo_trainer(v_trainer);
  perform public.seed_demo_personal(v_trainer, null);
  perform public.seed_demo_online(v_trainer, null);
  update public.clients set invite_token = encode(gen_random_bytes(18), 'hex')
   where trainer_id = v_trainer and full_name in ('Peter Novák', 'Jana Horváthová') and user_id is null;
end $$;

revoke execute on function public.seed_demo_personal(uuid, uuid), public.seed_demo_online(uuid, uuid) from public, anon, authenticated;
grant execute on function public.seed_demo_personal(uuid, uuid), public.seed_demo_online(uuid, uuid) to service_role;
revoke execute on function public.seed_demo_for_me() from public, anon;
grant execute on function public.seed_demo_for_me() to authenticated;

-- =====================================================================
-- Zostatok balíka pre klienta (vidí ho vždy, aj bez modulu Termíny)
-- =====================================================================
create or replace function public.my_package_status()
returns table (name text, sessions_total int, sessions_used int, sessions_left int, valid_until date,
               last_date timestamptz, last_status text, next_date timestamptz)
language sql stable security definer set search_path = public as $$
  select p.name, p.sessions_total, u.sessions_used, u.sessions_left, p.valid_until,
         (select a.starts_at from public.appointments a where a.client_id = p.client_id and a.status in ('completed','no_show') order by a.starts_at desc limit 1),
         (select a.status from public.appointments a where a.client_id = p.client_id and a.status in ('completed','no_show') order by a.starts_at desc limit 1),
         (select a.starts_at from public.appointments a where a.client_id = p.client_id and a.status in ('scheduled','rescheduled') and a.starts_at > now() order by a.starts_at limit 1)
  from public.packages p
  join lateral (
    select count(*) filter (where a.deducted)::int as sessions_used,
           (p.sessions_total - count(*) filter (where a.deducted))::int as sessions_left
    from public.appointments a where a.package_id = p.id
  ) u on true
  where p.client_id = public.my_client_id() and p.active and p.kind = 'package'
  order by (p.valid_until is null or p.valid_until >= current_date) desc, p.valid_from desc
  limit 1
$$;
grant execute on function public.my_package_status() to authenticated;
