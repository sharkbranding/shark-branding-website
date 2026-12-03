-- Celé nastavenie databázy aplikácie. V Supabase: SQL Editor → New query → vložiť celý súbor → Run.
-- Vygenerované z supabase/migrations (npm run build:sql). Neupravujte ručne.

-- =====================================================================
-- 20261201000001_schema.sql
-- =====================================================================
-- =====================================================================
-- Tréner – schéma databázy
-- Konvencie: každý riadok s údajmi klienta nesie trainer_id (vlastník)
-- a client_id, aby sa prístup dal kontrolovať priamo cez RLS.
-- Dni v týždni: 0 = pondelok … 6 = nedeľa.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Profily a nastavenia
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('trainer','client')),
  full_name text,
  email text,
  created_at timestamptz not null default now()
);

create table public.trainer_settings (
  trainer_id uuid primary key references public.profiles(id) on delete cascade,
  business_name text,
  -- pravidlá upozornení (null = vypnuté)
  rule_missed_workouts int default 2,
  rule_checkin_overdue_days int default 1,
  rule_plan_end_days int default 7,
  rule_package_low int default 2,
  rule_payment_overdue boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Klienti
-- ---------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  email text,
  phone text,
  birth_date date,
  height_cm numeric(5,1),
  status text not null default 'active' check (status in ('active','paused','archived')),
  cooperation text not null default 'personal' check (cooperation in ('personal','online','hybrid')),
  goal text,
  experience text,
  availability text,
  equipment text,
  limitations text,
  food_preferences text,
  allergies text[] not null default '{}',
  intolerances text[] not null default '{}',
  -- sprístupnené moduly klientskej zóny
  mod_training boolean not null default true,
  mod_nutrition boolean not null default false,
  mod_checkins boolean not null default false,
  mod_calendar boolean not null default true,
  mod_messages boolean not null default true,
  mod_progress boolean not null default true,
  -- check-in
  checkin_weekday int not null default 6 check (checkin_weekday between 0 and 6),
  checkin_every_weeks int not null default 1 check (checkin_every_weeks between 1 and 8),
  checkin_start date not null default current_date,
  checkin_metrics text[] not null default '{weight,measurements,photos,workouts,diet,energy,hunger,sleep,stress,recovery}',
  checkin_questions jsonb not null default '[]'::jsonb,
  invited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.clients (trainer_id);

-- Interné poznámky – iba pre trénera
create table public.client_notes (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  checkin_id uuid,
  body text not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.client_notes (client_id);

-- Vstupný dotazník
create table public.intake_forms (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null unique references public.clients(id) on delete cascade,
  status text not null default 'sent' check (status in ('sent','submitted')),
  answers jsonb not null default '{}'::jsonb,
  sent_at timestamptz not null default now(),
  submitted_at timestamptz
);

-- ---------------------------------------------------------------------
-- Knižnica cvikov
-- ---------------------------------------------------------------------
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid references public.profiles(id) on delete cascade, -- null = spoločná knižnica
  name text not null,
  muscle_group text not null default 'iné',
  equipment text not null default 'vlastná váha',
  video_url text,
  instructions text,
  created_at timestamptz not null default now()
);
create index on public.exercises (trainer_id);

-- ---------------------------------------------------------------------
-- Tréningové plány
-- ---------------------------------------------------------------------
create table public.training_plans (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade, -- null = šablóna
  is_template boolean not null default false,
  name text not null,
  description text,
  start_date date,
  weeks int not null default 4 check (weeks between 1 and 52),
  training_days int[] not null default '{0,2,4}',
  status text not null default 'draft' check (status in ('draft','published','archived')),
  published_at timestamptz,
  source_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_template = (client_id is null))
);
create index on public.training_plans (client_id);
create index on public.training_plans (trainer_id);

create table public.plan_workouts (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.training_plans(id) on delete cascade,
  week int not null default 1,
  weekday int not null default 0 check (weekday between 0 and 6),
  position int not null default 0,
  name text not null default 'Tréning',
  notes text,
  scheduled_date date,
  created_at timestamptz not null default now()
);
create index on public.plan_workouts (plan_id);
create index on public.plan_workouts (scheduled_date);

create table public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  workout_id uuid not null references public.plan_workouts(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id),
  position int not null default 0,
  group_type text not null default 'single' check (group_type in ('single','superset','circuit')),
  group_key text,          -- cviky s rovnakým kľúčom v tréningu tvoria supersériu / okruh
  group_rounds int,        -- počet kôl okruhu
  sets int,
  reps text,
  load_kg numeric(6,2),
  load_note text,
  rest_sec int,
  tempo text,
  rpe numeric(3,1),
  rir numeric(3,1),
  notes text,
  video_url text,
  substitute_exercise_id uuid references public.exercises(id) on delete set null
);
create index on public.workout_exercises (workout_id);

-- Záznamy tréningov (klient alebo tréner pri osobnom tréningu)
create table public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  workout_id uuid unique references public.plan_workouts(id) on delete set null,
  workout_name text,
  performed_on date not null default current_date,
  completed boolean not null default false,
  comment text,
  feeling int check (feeling between 1 and 5),
  video_path text,
  prescription jsonb,      -- snímka pôvodného zadania v čase zápisu
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.workout_logs (client_id, performed_on);

create table public.set_logs (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  log_id uuid not null references public.workout_logs(id) on delete cascade,
  workout_exercise_id uuid references public.workout_exercises(id) on delete set null,
  exercise_id uuid references public.exercises(id) on delete set null,
  exercise_name text,
  set_no int not null,
  reps int,
  load_kg numeric(6,2),
  rpe numeric(3,1),
  note text
);
create index on public.set_logs (log_id);
create index on public.set_logs (client_id, exercise_id);

-- ---------------------------------------------------------------------
-- Výživa
-- ---------------------------------------------------------------------
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid references public.profiles(id) on delete cascade, -- null = spoločná knižnica
  name text not null,
  category text,
  basis text not null default '100g' check (basis in ('100g','portion')),
  portion_name text,
  portion_grams numeric(7,1),
  kcal numeric(7,1),
  protein numeric(6,1),
  fat numeric(6,1),
  carbs numeric(6,1),
  values_state text not null default 'raw' check (values_state in ('raw','cooked')),
  cooked_ratio numeric(5,2),   -- hmotnosť po príprave / hmotnosť v surovom stave
  allergens text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index on public.foods (trainer_id);

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  servings numeric(5,2) not null default 1,
  instructions text,
  note text,
  created_at timestamptz not null default now()
);

create table public.recipe_items (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  food_id uuid not null references public.foods(id),
  grams numeric(7,1) not null default 100,
  state text not null default 'raw' check (state in ('raw','cooked')),
  position int not null default 0
);

create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  is_template boolean not null default false,
  name text not null,
  mode text not null default 'both' check (mode in ('days','targets','both')),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  start_date date,
  end_date date,
  training_kcal numeric(6,0), training_protein numeric(5,0), training_fat numeric(5,0), training_carbs numeric(5,0),
  rest_kcal numeric(6,0), rest_protein numeric(5,0), rest_fat numeric(5,0), rest_carbs numeric(5,0),
  notes text,
  published_at timestamptz,
  source_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_template = (client_id is null))
);
create index on public.meal_plans (client_id);

create table public.meal_days (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.meal_plans(id) on delete cascade,
  position int not null default 0,
  name text not null default 'Deň',
  day_type text not null default 'training' check (day_type in ('training','rest')),
  weekdays int[] not null default '{}'   -- v ktoré dni týždňa sa deň používa
);
create index on public.meal_days (plan_id);

create table public.meals (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  day_id uuid not null references public.meal_days(id) on delete cascade,
  position int not null default 0,
  name text not null default 'Jedlo',
  time_label text,
  servings numeric(5,2) not null default 1 check (servings > 0),
  instructions text,
  note text,
  alternative text
);
create index on public.meals (day_id);

create table public.meal_items (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  meal_id uuid not null references public.meals(id) on delete cascade,
  food_id uuid not null references public.foods(id),
  grams numeric(7,1) not null default 100 check (grams >= 0),
  state text not null default 'raw' check (state in ('raw','cooked')),
  position int not null default 0,
  note text,
  substitute_food_id uuid references public.foods(id) on delete set null,
  substitute_grams numeric(7,1)
);
create index on public.meal_items (meal_id);

-- ---------------------------------------------------------------------
-- Check-iny
-- ---------------------------------------------------------------------
create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  period_date date not null,
  submitted_at timestamptz not null default now(),
  weight_kg numeric(5,1),
  waist_cm numeric(5,1), hips_cm numeric(5,1), chest_cm numeric(5,1), arm_cm numeric(5,1), thigh_cm numeric(5,1),
  workouts_done int, workouts_planned int,
  diet_adherence int check (diet_adherence between 1 and 10),
  energy int check (energy between 1 and 10),
  hunger int check (hunger between 1 and 10),
  sleep int check (sleep between 1 and 10),
  stress int check (stress between 1 and 10),
  recovery int check (recovery between 1 and 10),
  answers jsonb not null default '{}'::jsonb,
  client_note text,
  trainer_reply text,
  replied_at timestamptz,
  reviewed_at timestamptz,
  unique (client_id, period_date)
);
create index on public.checkins (trainer_id, reviewed_at);

create table public.checkin_photos (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  checkin_id uuid not null references public.checkins(id) on delete cascade,
  path text not null,
  pose text,
  created_at timestamptz not null default now()
);

alter table public.client_notes
  add constraint client_notes_checkin_fk foreign key (checkin_id) references public.checkins(id) on delete set null;

-- ---------------------------------------------------------------------
-- Komunikácia
-- ---------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  body text not null,
  kind text not null default 'message' check (kind in ('message','reminder')),
  reminder_type text check (reminder_type in ('appointment','checkin','renewal')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.messages (client_id, created_at);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('workout','exercise','checkin')),
  target_id uuid not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.comments (target_type, target_id);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Kalendár, balíky, platby
-- ---------------------------------------------------------------------
create table public.packages (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  kind text not null default 'package' check (kind in ('package','monthly')),
  name text not null,
  sessions_total int,
  valid_from date not null default current_date,
  valid_until date,
  price_eur numeric(10,2),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.packages (client_id);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  kind text not null default 'personal' check (kind in ('personal','online','progress')),
  starts_at timestamptz not null,
  duration_min int not null default 60,
  status text not null default 'scheduled'
    check (status in ('scheduled','completed','cancelled','rescheduled','no_show')),
  location text,
  note text,
  package_id uuid references public.packages(id) on delete set null,
  deducted boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.appointments (trainer_id, starts_at);
create index on public.appointments (package_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  package_id uuid references public.packages(id) on delete set null,
  amount_eur numeric(10,2) not null check (amount_eur >= 0),
  description text,
  period_month date,
  due_date date not null default current_date,
  status text not null default 'unpaid' check (status in ('unpaid','paid','cancelled')),
  paid_on date,
  created_at timestamptz not null default now()
);
create index on public.payments (trainer_id, due_date);

-- Využitie balíkov (počíta sa z termínov s odpočtom)
create view public.package_usage with (security_invoker = true) as
select p.*,
       coalesce(u.used, 0)::int as sessions_used,
       case when p.sessions_total is null then null
            else p.sessions_total - coalesce(u.used, 0) end::int as sessions_left
from public.packages p
left join (
  select package_id, count(*) as used
  from public.appointments where deducted group by package_id
) u on u.package_id = p.id;

-- =====================================================================
-- 20261201000002_security.sql
-- =====================================================================
-- =====================================================================
-- Prístupové práva (RLS), pomocné funkcie a triggery
-- Tréner vidí iba svoje údaje (trainer_id = auth.uid()).
-- Klient vidí iba vlastné údaje, zverejnené plány a sprístupnené moduly.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Pomocné funkcie (security definer, aby nevznikala rekurzia v RLS)
-- ---------------------------------------------------------------------
create or replace function public.my_client_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.clients where user_id = auth.uid() and status <> 'archived'
$$;

create or replace function public.my_trainer_id() returns uuid
language sql stable security definer set search_path = public as $$
  select trainer_id from public.clients where user_id = auth.uid() and status <> 'archived'
$$;

create or replace function public.client_module(p_module text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case p_module
      when 'training' then mod_training
      when 'nutrition' then mod_nutrition
      when 'checkins' then mod_checkins
      when 'calendar' then mod_calendar
      when 'messages' then mod_messages
      when 'progress' then mod_progress
      else false end
    from public.clients where user_id = auth.uid() and status <> 'archived'
  ), false)
$$;

create or replace function public.is_trainer() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'trainer')
$$;

-- vlastníctvo nadradených záznamov (pre WITH CHECK pri zápise trénera)
create or replace function public.owns_client(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is null or exists (select 1 from public.clients where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_training_plan(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.training_plans where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_workout(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.plan_workouts where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_meal_plan(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meal_plans where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_meal_day(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meal_days where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_meal(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meals where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_recipe(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.recipes where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_log(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workout_logs where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_checkin(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.checkins where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.owns_package(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is null or exists (select 1 from public.packages where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.can_use_exercise(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is null or exists (select 1 from public.exercises
    where id = p_id and (trainer_id is null or trainer_id = auth.uid()))
$$;
create or replace function public.can_use_food(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_id is null or exists (select 1 from public.foods
    where id = p_id and (trainer_id is null or trainer_id = auth.uid()))
$$;

-- viditeľnosť pre klienta
create or replace function public.client_sees_training_plan(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.client_module('training') and exists (
    select 1 from public.training_plans
    where id = p_id and status = 'published' and client_id = public.my_client_id())
$$;
create or replace function public.client_sees_workout(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.plan_workouts w
    where w.id = p_id and public.client_sees_training_plan(w.plan_id))
$$;
create or replace function public.client_sees_meal_plan(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.client_module('nutrition') and exists (
    select 1 from public.meal_plans
    where id = p_id and status = 'published' and client_id = public.my_client_id())
$$;
create or replace function public.client_sees_meal_day(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meal_days d where d.id = p_id and public.client_sees_meal_plan(d.plan_id))
$$;
create or replace function public.client_sees_meal(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meals m where m.id = p_id and public.client_sees_meal_day(m.day_id))
$$;
create or replace function public.client_owns_log(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.workout_logs where id = p_id and client_id = public.my_client_id())
$$;
create or replace function public.client_owns_checkin(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.checkins where id = p_id and client_id = public.my_client_id())
$$;

-- ---------------------------------------------------------------------
-- Nový používateľ → profil
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
begin
  -- Trénerom sa stane iba prvý registrovaný účet, alebo účet, ktorému rolu trénera
  -- nastaví administrátor (app_metadata sa nedá nastaviť pri bežnej registrácii).
  -- Každý ďalší účet je klient – bez prepojenia so záznamom klienta nevidí nič.
  perform pg_advisory_xact_lock(hashtext('handle_new_user'));
  if coalesce(new.raw_app_meta_data->>'role', '') = 'trainer' then
    v_role := 'trainer';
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
  end if;
  return new;
end $$;

-- Či už existuje tréner (prihlasovacia obrazovka ponúkne prvé nastavenie)
create or replace function public.trainer_exists() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where role = 'trainer')
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Triggery
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger clients_touch before update on public.clients for each row execute function public.touch_updated_at();
create trigger training_plans_touch before update on public.training_plans for each row execute function public.touch_updated_at();
create trigger meal_plans_touch before update on public.meal_plans for each row execute function public.touch_updated_at();
create trigger workout_logs_touch before update on public.workout_logs for each row execute function public.touch_updated_at();

-- Odpočet z balíka: absolvovaný = odpočítať, naplánovaný/presunutý = vrátiť.
-- Pri zrušení a neúčasti rozhoduje tréner (hodnota deducted z aplikácie).
create or replace function public.appointment_deduction() returns trigger language plpgsql as $$
begin
  if new.status = 'completed' then
    new.deducted := true;
  elsif new.status in ('scheduled','rescheduled') then
    new.deducted := false;
  end if;
  if new.package_id is null then
    new.deducted := false;
  end if;
  return new;
end $$;
create trigger appointments_deduction before insert or update on public.appointments
  for each row execute function public.appointment_deduction();

-- Klient nemôže meniť odpoveď a vyhodnotenie trénera.
create or replace function public.checkin_protect() returns trigger language plpgsql as $$
begin
  -- auth.uid() je null iba pri service_role / migráciách
  if auth.uid() is not null and auth.uid() <> new.trainer_id then
    if tg_op = 'INSERT' then
      new.trainer_reply := null; new.replied_at := null; new.reviewed_at := null;
    else
      new.trainer_reply := old.trainer_reply; new.replied_at := old.replied_at; new.reviewed_at := old.reviewed_at;
      new.trainer_id := old.trainer_id; new.client_id := old.client_id;
    end if;
  end if;
  return new;
end $$;
create trigger checkins_protect before insert or update on public.checkins
  for each row execute function public.checkin_protect();

-- Pri zápise tréningu sa uloží snímka pôvodného zadania.
create or replace function public.workout_log_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- už uložená snímka sa nemení
  if tg_op = 'UPDATE' and old.prescription is not null then
    new.prescription := old.prescription;
    new.workout_name := old.workout_name;
    new.workout_id := old.workout_id;
    return new;
  end if;
  if new.workout_id is not null then
    select w.name,
           jsonb_build_object(
             'name', w.name, 'notes', w.notes, 'scheduled_date', w.scheduled_date, 'week', w.week,
             'exercises', coalesce((
               select jsonb_agg(jsonb_build_object(
                 'workout_exercise_id', we.id, 'exercise_id', we.exercise_id, 'name', e.name,
                 'group_type', we.group_type, 'group_key', we.group_key, 'sets', we.sets, 'reps', we.reps,
                 'load_kg', we.load_kg, 'load_note', we.load_note, 'rest_sec', we.rest_sec, 'tempo', we.tempo,
                 'rpe', we.rpe, 'rir', we.rir, 'notes', we.notes) order by we.position)
               from public.workout_exercises we join public.exercises e on e.id = we.exercise_id
               where we.workout_id = w.id), '[]'::jsonb))
      into new.workout_name, new.prescription
    from public.plan_workouts w where w.id = new.workout_id;
  end if;
  return new;
end $$;
create trigger workout_logs_snapshot before insert or update on public.workout_logs
  for each row execute function public.workout_log_snapshot();

-- Klient pri zápise série nemôže meniť trainer_id / client_id
create or replace function public.set_log_fill() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select l.trainer_id, l.client_id into new.trainer_id, new.client_id
  from public.workout_logs l where l.id = new.log_id;
  if new.exercise_name is null and new.exercise_id is not null then
    select name into new.exercise_name from public.exercises where id = new.exercise_id;
  end if;
  return new;
end $$;
create trigger set_logs_fill before insert or update on public.set_logs
  for each row execute function public.set_log_fill();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.trainer_settings enable row level security;
alter table public.clients enable row level security;
alter table public.client_notes enable row level security;
alter table public.intake_forms enable row level security;
alter table public.exercises enable row level security;
alter table public.training_plans enable row level security;
alter table public.plan_workouts enable row level security;
alter table public.workout_exercises enable row level security;
alter table public.workout_logs enable row level security;
alter table public.set_logs enable row level security;
alter table public.foods enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_items enable row level security;
alter table public.meal_plans enable row level security;
alter table public.meal_days enable row level security;
alter table public.meals enable row level security;
alter table public.meal_items enable row level security;
alter table public.checkins enable row level security;
alter table public.checkin_photos enable row level security;
alter table public.messages enable row level security;
alter table public.comments enable row level security;
alter table public.message_templates enable row level security;
alter table public.packages enable row level security;
alter table public.appointments enable row level security;
alter table public.payments enable row level security;

-- profily
create policy profiles_self on public.profiles for select using (id = auth.uid());
create policy profiles_trainer_sees_clients on public.profiles for select
  using (exists (select 1 from public.clients c where c.user_id = profiles.id and c.trainer_id = auth.uid()));
create policy profiles_client_sees_trainer on public.profiles for select using (id = public.my_trainer_id());
create policy profiles_update_self on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- nastavenia trénera
create policy trainer_settings_own on public.trainer_settings for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid());

-- klienti
create policy clients_trainer on public.clients for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.is_trainer());
create policy clients_self on public.clients for select using (user_id = auth.uid() and status <> 'archived');

-- interné poznámky: iba tréner
create policy client_notes_trainer on public.client_notes for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_client(client_id));

-- dotazník
create policy intake_trainer on public.intake_forms for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
create policy intake_client_select on public.intake_forms for select using (client_id = public.my_client_id());
create policy intake_client_update on public.intake_forms for update
  using (client_id = public.my_client_id() and status = 'sent')
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id());

-- cviky
create policy exercises_read on public.exercises for select
  using (trainer_id is null or trainer_id = auth.uid() or trainer_id = public.my_trainer_id());
create policy exercises_write on public.exercises for insert with check (trainer_id = auth.uid() and public.is_trainer());
create policy exercises_update on public.exercises for update using (trainer_id = auth.uid()) with check (trainer_id = auth.uid());
create policy exercises_delete on public.exercises for delete using (trainer_id = auth.uid());

-- tréningové plány
create policy training_plans_trainer on public.training_plans for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_client(client_id));
create policy training_plans_client on public.training_plans for select
  using (public.client_sees_training_plan(id));

create policy plan_workouts_trainer on public.plan_workouts for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_training_plan(plan_id));
create policy plan_workouts_client on public.plan_workouts for select
  using (public.client_sees_training_plan(plan_id));

create policy workout_exercises_trainer on public.workout_exercises for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_workout(workout_id)
              and public.can_use_exercise(exercise_id) and public.can_use_exercise(substitute_exercise_id));
create policy workout_exercises_client on public.workout_exercises for select
  using (public.client_sees_workout(workout_id));

-- záznamy tréningov
create policy workout_logs_trainer on public.workout_logs for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_client(client_id)
              and (workout_id is null or public.owns_workout(workout_id)));
create policy workout_logs_client_select on public.workout_logs for select
  using (client_id = public.my_client_id() and public.client_module('training'));
create policy workout_logs_client_insert on public.workout_logs for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and workout_id is not null and public.client_sees_workout(workout_id));
create policy workout_logs_client_update on public.workout_logs for update
  using (client_id = public.my_client_id() and public.client_module('training'))
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and workout_id is not null and public.client_sees_workout(workout_id));

create policy set_logs_trainer on public.set_logs for all
  using (trainer_id = auth.uid()) with check (public.owns_log(log_id));
create policy set_logs_client on public.set_logs for all
  using (client_id = public.my_client_id() and public.client_module('training'))
  with check (public.client_owns_log(log_id) and public.client_module('training'));

-- potraviny a recepty
create policy foods_read on public.foods for select
  using (trainer_id is null or trainer_id = auth.uid() or trainer_id = public.my_trainer_id());
create policy foods_insert on public.foods for insert with check (trainer_id = auth.uid() and public.is_trainer());
create policy foods_update on public.foods for update using (trainer_id = auth.uid()) with check (trainer_id = auth.uid());
create policy foods_delete on public.foods for delete using (trainer_id = auth.uid());

create policy recipes_trainer on public.recipes for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.is_trainer());
create policy recipe_items_trainer on public.recipe_items for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_recipe(recipe_id) and public.can_use_food(food_id));

-- jedálničky
create policy meal_plans_trainer on public.meal_plans for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_client(client_id));
create policy meal_plans_client on public.meal_plans for select using (public.client_sees_meal_plan(id));

create policy meal_days_trainer on public.meal_days for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_meal_plan(plan_id));
create policy meal_days_client on public.meal_days for select using (public.client_sees_meal_plan(plan_id));

create policy meals_trainer on public.meals for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_meal_day(day_id));
create policy meals_client on public.meals for select using (public.client_sees_meal_day(day_id));

create policy meal_items_trainer on public.meal_items for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_meal(meal_id)
              and public.can_use_food(food_id) and public.can_use_food(substitute_food_id));
create policy meal_items_client on public.meal_items for select using (public.client_sees_meal(meal_id));

-- check-iny
create policy checkins_trainer on public.checkins for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
create policy checkins_client_select on public.checkins for select
  using (client_id = public.my_client_id() and public.client_module('checkins'));
create policy checkins_client_insert on public.checkins for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and public.client_module('checkins'));
create policy checkins_client_update on public.checkins for update
  using (client_id = public.my_client_id() and reviewed_at is null and public.client_module('checkins'))
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id());

create policy checkin_photos_trainer on public.checkin_photos for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_checkin(checkin_id));
create policy checkin_photos_client on public.checkin_photos for select
  using (client_id = public.my_client_id() and public.client_module('checkins'));
create policy checkin_photos_client_insert on public.checkin_photos for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and public.client_owns_checkin(checkin_id));

-- správy a komentáre
create policy messages_trainer on public.messages for select using (trainer_id = auth.uid());
create policy messages_trainer_insert on public.messages for insert
  with check (trainer_id = auth.uid() and sender_id = auth.uid() and public.owns_client(client_id));
create policy messages_trainer_update on public.messages for update using (trainer_id = auth.uid());
create policy messages_trainer_delete on public.messages for delete using (trainer_id = auth.uid());
create policy messages_client on public.messages for select
  using (client_id = public.my_client_id() and public.client_module('messages'));
create policy messages_client_insert on public.messages for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and sender_id = auth.uid() and kind = 'message' and public.client_module('messages'));
create policy messages_client_update on public.messages for update
  using (client_id = public.my_client_id());

create policy comments_trainer on public.comments for select using (trainer_id = auth.uid());
create policy comments_trainer_insert on public.comments for insert
  with check (trainer_id = auth.uid() and author_id = auth.uid() and public.owns_client(client_id));
create policy comments_trainer_update on public.comments for update using (trainer_id = auth.uid());
create policy comments_trainer_delete on public.comments for delete using (trainer_id = auth.uid() and author_id = auth.uid());
create policy comments_client on public.comments for select using (client_id = public.my_client_id());
create policy comments_client_insert on public.comments for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id() and author_id = auth.uid());
create policy comments_client_update on public.comments for update using (client_id = public.my_client_id());

create policy message_templates_trainer on public.message_templates for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid());

-- kalendár, balíky, platby
create policy packages_trainer on public.packages for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
create policy packages_client on public.packages for select
  using (client_id = public.my_client_id() and public.client_module('calendar'));

create policy appointments_trainer on public.appointments for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_client(client_id) and public.owns_package(package_id));
create policy appointments_client on public.appointments for select
  using (client_id = public.my_client_id() and public.client_module('calendar'));

create policy payments_trainer on public.payments for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_client(client_id) and public.owns_package(package_id));

-- ---------------------------------------------------------------------
-- Oprávnenia (anon nemá prístup k žiadnej tabuľke)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
-- správy a komentáre: po odoslaní sa dá meniť iba čas prečítania
revoke update on public.messages, public.comments from authenticated;
grant update (read_at) on public.messages to authenticated;
grant update (read_at) on public.comments to authenticated;
-- profil: iba meno
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;
grant select on public.package_usage to authenticated;
grant all on all tables in schema public to service_role;

revoke execute on all functions in schema public from anon;
grant execute on function public.trainer_exists() to anon, authenticated;

-- =====================================================================
-- 20261201000003_functions.sql
-- =====================================================================
-- =====================================================================
-- Funkcie pre kopírovanie a presúvanie (security invoker → platí RLS)
-- =====================================================================

-- dátum tréningu v pláne: začiatok + týždeň + posun na požadovaný deň v týždni
create or replace function public.plan_slot_date(p_start date, p_week int, p_weekday int) returns date
language sql immutable as $$
  select case when p_start is null then null else
    p_start + (p_week - 1) * 7 + ((p_weekday - (extract(isodow from p_start)::int - 1)) + 7) % 7
  end
$$;

-- skopíruje jeden tréning (aj s cvikmi) do plánu / týždňa / dňa
create or replace function public.copy_workout(p_src uuid, p_target_plan uuid, p_week int, p_weekday int)
returns uuid language plpgsql set search_path = public as $$
declare
  v_new uuid;
  v_plan public.training_plans;
  v_pos int;
begin
  select * into v_plan from public.training_plans where id = p_target_plan and trainer_id = auth.uid();
  if not found then raise exception 'Plán neexistuje alebo k nemu nemáte prístup'; end if;
  select coalesce(max(position), -1) + 1 into v_pos from public.plan_workouts
    where plan_id = p_target_plan and week = p_week;

  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, notes, scheduled_date)
  select auth.uid(), p_target_plan, p_week, p_weekday, v_pos, w.name, w.notes,
         public.plan_slot_date(v_plan.start_date, p_week, p_weekday)
  from public.plan_workouts w where w.id = p_src and w.trainer_id = auth.uid()
  returning id into v_new;
  if v_new is null then raise exception 'Tréning neexistuje'; end if;

  insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, group_type, group_key,
    group_rounds, sets, reps, load_kg, load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id)
  select auth.uid(), v_new, exercise_id, position, group_type, group_key, group_rounds, sets, reps, load_kg,
         load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id
  from public.workout_exercises where workout_id = p_src;

  if p_week > v_plan.weeks then
    update public.training_plans set weeks = p_week where id = p_target_plan;
  end if;
  return v_new;
end $$;

-- skopíruje celý týždeň
create or replace function public.copy_week(p_plan uuid, p_from_week int, p_to_week int)
returns int language plpgsql set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id, weekday from public.plan_workouts
           where plan_id = p_plan and week = p_from_week and trainer_id = auth.uid()
           order by weekday, position loop
    perform public.copy_workout(r.id, p_plan, p_to_week, r.weekday);
    n := n + 1;
  end loop;
  return n;
end $$;

-- skopíruje plán (zo šablóny klientovi, klientovi do šablóny, alebo duplikát)
create or replace function public.copy_training_plan(p_src uuid, p_client uuid, p_start date, p_name text default null)
returns uuid language plpgsql set search_path = public as $$
declare
  v_src public.training_plans;
  v_new uuid;
  r record;
  v_w uuid;
begin
  select * into v_src from public.training_plans where id = p_src and trainer_id = auth.uid();
  if not found then raise exception 'Plán neexistuje alebo k nemu nemáte prístup'; end if;

  insert into public.training_plans (trainer_id, client_id, is_template, name, description, start_date, weeks,
                                     training_days, status, source_id)
  values (auth.uid(), p_client, p_client is null, coalesce(p_name, v_src.name), v_src.description,
          case when p_client is null then null else coalesce(p_start, current_date) end,
          v_src.weeks, v_src.training_days, 'draft', v_src.id)
  returning id into v_new;

  for r in select * from public.plan_workouts where plan_id = p_src order by week, weekday, position loop
    insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, notes, scheduled_date)
    values (auth.uid(), v_new, r.week, r.weekday, r.position, r.name, r.notes,
            case when p_client is null then null
                 else public.plan_slot_date(coalesce(p_start, current_date), r.week, r.weekday) end)
    returning id into v_w;
    insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, group_type, group_key,
      group_rounds, sets, reps, load_kg, load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id)
    select auth.uid(), v_w, exercise_id, position, group_type, group_key, group_rounds, sets, reps, load_kg,
           load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id
    from public.workout_exercises where workout_id = r.id;
  end loop;
  return v_new;
end $$;

-- presunie tréning, týždeň alebo všetko od daného týždňa o p_days dní.
-- Odcvičené tréningy (so záznamom) sa nepresúvajú.
create or replace function public.shift_workouts(p_plan uuid, p_days int, p_week int default null,
                                                 p_workout uuid default null, p_from_week int default null)
returns int language plpgsql set search_path = public as $$
declare n int;
begin
  if not public.owns_training_plan(p_plan) then raise exception 'Nemáte prístup k plánu'; end if;
  update public.plan_workouts w
     set scheduled_date = w.scheduled_date + p_days,
         weekday = ((w.weekday + p_days) % 7 + 7) % 7
   where w.plan_id = p_plan
     and w.scheduled_date is not null
     and (p_workout is null or w.id = p_workout)
     and (p_week is null or w.week = p_week)
     and (p_from_week is null or w.week >= p_from_week)
     and not exists (select 1 from public.workout_logs l where l.workout_id = w.id);
  get diagnostics n = row_count;
  return n;
end $$;

-- prepočíta dátumy tréningov podľa nového začiatku plánu (iba neodcvičené)
create or replace function public.reschedule_plan(p_plan uuid, p_start date)
returns int language plpgsql set search_path = public as $$
declare n int;
begin
  if not public.owns_training_plan(p_plan) then raise exception 'Nemáte prístup k plánu'; end if;
  update public.training_plans set start_date = p_start where id = p_plan;
  update public.plan_workouts w set scheduled_date = public.plan_slot_date(p_start, w.week, w.weekday)
   where w.plan_id = p_plan and not exists (select 1 from public.workout_logs l where l.workout_id = w.id);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Jedálničky
-- ---------------------------------------------------------------------
create or replace function public.copy_meal(p_src uuid, p_target_day uuid)
returns uuid language plpgsql set search_path = public as $$
declare v_new uuid; v_pos int;
begin
  if not public.owns_meal_day(p_target_day) then raise exception 'Nemáte prístup ku dňu'; end if;
  select coalesce(max(position), -1) + 1 into v_pos from public.meals where day_id = p_target_day;
  insert into public.meals (trainer_id, day_id, position, name, time_label, servings, instructions, note, alternative)
  select auth.uid(), p_target_day, v_pos, name, time_label, servings, instructions, note, alternative
  from public.meals where id = p_src and trainer_id = auth.uid()
  returning id into v_new;
  if v_new is null then raise exception 'Jedlo neexistuje'; end if;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position, note, substitute_food_id, substitute_grams)
  select auth.uid(), v_new, food_id, grams, state, position, note, substitute_food_id, substitute_grams
  from public.meal_items where meal_id = p_src;
  return v_new;
end $$;

create or replace function public.copy_meal_day(p_src uuid, p_target_plan uuid, p_name text default null)
returns uuid language plpgsql set search_path = public as $$
declare v_new uuid; v_pos int; r record;
begin
  if not public.owns_meal_plan(p_target_plan) then raise exception 'Nemáte prístup k jedálničku'; end if;
  select coalesce(max(position), -1) + 1 into v_pos from public.meal_days where plan_id = p_target_plan;
  insert into public.meal_days (trainer_id, plan_id, position, name, day_type, weekdays)
  select auth.uid(), p_target_plan, v_pos, coalesce(p_name, name || ' (kópia)'), day_type, '{}'
  from public.meal_days where id = p_src and trainer_id = auth.uid()
  returning id into v_new;
  if v_new is null then raise exception 'Deň neexistuje'; end if;
  for r in select id from public.meals where day_id = p_src order by position loop
    perform public.copy_meal(r.id, v_new);
  end loop;
  return v_new;
end $$;

create or replace function public.copy_meal_plan(p_src uuid, p_client uuid, p_start date, p_name text default null)
returns uuid language plpgsql set search_path = public as $$
declare v_src public.meal_plans; v_new uuid; r record; m record; v_day uuid;
begin
  select * into v_src from public.meal_plans where id = p_src and trainer_id = auth.uid();
  if not found then raise exception 'Jedálniček neexistuje alebo k nemu nemáte prístup'; end if;
  insert into public.meal_plans (trainer_id, client_id, is_template, name, mode, status, start_date, end_date,
    training_kcal, training_protein, training_fat, training_carbs, rest_kcal, rest_protein, rest_fat, rest_carbs,
    notes, source_id)
  values (auth.uid(), p_client, p_client is null, coalesce(p_name, v_src.name), v_src.mode, 'draft',
    case when p_client is null then null else coalesce(p_start, current_date) end, null,
    v_src.training_kcal, v_src.training_protein, v_src.training_fat, v_src.training_carbs,
    v_src.rest_kcal, v_src.rest_protein, v_src.rest_fat, v_src.rest_carbs, v_src.notes, v_src.id)
  returning id into v_new;
  for r in select * from public.meal_days where plan_id = p_src order by position loop
    insert into public.meal_days (trainer_id, plan_id, position, name, day_type, weekdays)
    values (auth.uid(), v_new, r.position, r.name, r.day_type, r.weekdays) returning id into v_day;
    for m in select id from public.meals where day_id = r.id order by position loop
      perform public.copy_meal(m.id, v_day);
    end loop;
  end loop;
  return v_new;
end $$;

-- vloží recept z knižnice ako nové jedlo
create or replace function public.insert_recipe_as_meal(p_recipe uuid, p_target_day uuid)
returns uuid language plpgsql set search_path = public as $$
declare v_new uuid; v_pos int;
begin
  if not public.owns_meal_day(p_target_day) then raise exception 'Nemáte prístup ku dňu'; end if;
  select coalesce(max(position), -1) + 1 into v_pos from public.meals where day_id = p_target_day;
  insert into public.meals (trainer_id, day_id, position, name, servings, instructions, note)
  select auth.uid(), p_target_day, v_pos, name, servings, instructions, note
  from public.recipes where id = p_recipe and trainer_id = auth.uid()
  returning id into v_new;
  if v_new is null then raise exception 'Recept neexistuje'; end if;
  insert into public.meal_items (trainer_id, meal_id, food_id, grams, state, position)
  select auth.uid(), v_new, food_id, grams, state, position from public.recipe_items where recipe_id = p_recipe;
  return v_new;
end $$;

-- zmena veľkosti porcie: vynásobí gramáže jedla
create or replace function public.scale_meal(p_meal uuid, p_factor numeric)
returns void language plpgsql set search_path = public as $$
begin
  if not public.owns_meal(p_meal) then raise exception 'Nemáte prístup k jedlu'; end if;
  if p_factor <= 0 then raise exception 'Neplatný násobok'; end if;
  update public.meal_items
     set grams = round(grams * p_factor, 0),
         substitute_grams = case when substitute_grams is null then null else round(substitute_grams * p_factor, 0) end
   where meal_id = p_meal;
end $$;

-- klient odošle vstupný dotazník
create or replace function public.submit_intake(p_answers jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_client uuid := public.my_client_id();
begin
  if v_client is null then raise exception 'Nie ste klient'; end if;
  update public.intake_forms set answers = p_answers, status = 'submitted', submitted_at = now()
   where client_id = v_client and status = 'sent';
  if not found then raise exception 'Dotazník nie je k dispozícii'; end if;
end $$;

grant execute on function public.plan_slot_date(date,int,int), public.copy_workout(uuid,uuid,int,int),
  public.copy_week(uuid,int,int), public.copy_training_plan(uuid,uuid,date,text),
  public.shift_workouts(uuid,int,int,uuid,int), public.reschedule_plan(uuid,date),
  public.copy_meal(uuid,uuid), public.copy_meal_day(uuid,uuid,text), public.copy_meal_plan(uuid,uuid,date,text),
  public.insert_recipe_as_meal(uuid,uuid), public.scale_meal(uuid,numeric), public.submit_intake(jsonb),
  public.my_client_id(), public.my_trainer_id(), public.client_module(text)
  to authenticated;

-- =====================================================================
-- 20261201000004_storage.sql
-- =====================================================================
-- =====================================================================
-- Súkromné úložisko pre fotografie a videá
-- Cesty: {trainer_id}/{client_id}/...   (súbory klienta)
--        {trainer_id}/library/...       (videá cvikov trénera)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 104857600)
on conflict (id) do update set public = false;

create policy media_trainer_all on storage.objects for all to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text and public.is_trainer());

create policy media_client_read on storage.objects for select to authenticated
  using (bucket_id = 'media'
         and (storage.foldername(name))[1] = public.my_trainer_id()::text
         and ((storage.foldername(name))[2] = public.my_client_id()::text
              or (storage.foldername(name))[2] = 'library'));

create policy media_client_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media'
              and (storage.foldername(name))[1] = public.my_trainer_id()::text
              and (storage.foldername(name))[2] = public.my_client_id()::text);

-- =====================================================================
-- 20261201000005_library.sql
-- =====================================================================
-- =====================================================================
-- Spoločná knižnica cvikov a potravín (trainer_id = null, iba na čítanie)
-- Nutričné hodnoty sú orientačné, na 100 g.
-- =====================================================================
insert into public.exercises (name, muscle_group, equipment, instructions) values
  ('Drep s veľkou činkou', 'nohy', 'veľká činka', 'Chrbát neutrálny, kolená smerujú nad špičky, klesaj aspoň po paralelu.'),
  ('Goblet drep', 'nohy', 'jednoručka', 'Jednoručku drž pri hrudi, lakte medzi kolenami.'),
  ('Leg press', 'nohy', 'stroj', 'Spodnú časť chrbta nechaj na operadle, kolená nezamykaj.'),
  ('Rumunský mŕtvy ťah', 'zadná strana stehien', 'veľká činka', 'Boky dozadu, činka kĺže po stehnách, mierne pokrčené kolená.'),
  ('Mŕtvy ťah', 'chrbát', 'veľká činka', 'Činka nad stredom chodidla, napnutý chrbát, tlač zemou.'),
  ('Výpady s jednoručkami', 'nohy', 'jednoručky', 'Krok dopredu, zadné koleno takmer k zemi, trup vzpriamený.'),
  ('Bulharský drep', 'nohy', 'jednoručky', 'Zadná noha na lavičke, váha na prednej nohe.'),
  ('Hip thrust', 'zadok', 'veľká činka', 'Lopatky na lavičke, v hornej pozícii stiahni zadok, brada k hrudi.'),
  ('Zakopávanie na stroji', 'zadná strana stehien', 'stroj', 'Pomalá excentrická fáza, boky nedvíhaj.'),
  ('Predkopávanie na stroji', 'nohy', 'stroj', 'Hore krátka pauza, pomaly dole.'),
  ('Výpony v stoji', 'lýtka', 'stroj', 'Plný rozsah, pauza v dolnej pozícii.'),
  ('Tlak na lavičke', 'hrudník', 'veľká činka', 'Lopatky stiahnuté, činka k spodnej časti hrudníka.'),
  ('Tlak s jednoručkami na šikmej lavičke', 'hrudník', 'jednoručky', 'Lavička 30°, lakte asi 45° od tela.'),
  ('Kľuky', 'hrudník', 'vlastná váha', 'Telo v jednej línii, hrudník k zemi.'),
  ('Rozpažovanie na kladke', 'hrudník', 'kladka', 'Mierne pokrčené lakte, pohyb vedie hrudník.'),
  ('Tlak nad hlavu', 'ramená', 'veľká činka', 'Spevnený trup, činka ide tesne okolo tváre.'),
  ('Tlak s jednoručkami v sede', 'ramená', 'jednoručky', 'Lakte mierne pred telom.'),
  ('Upažovanie s jednoručkami', 'ramená', 'jednoručky', 'Ťahaj lakťami do strán, bez švihu.'),
  ('Face pull', 'ramená', 'kladka', 'Lano k tvári, lakte vysoko, vytoč ruky von.'),
  ('Príťahy na hrazde', 'chrbát', 'hrazda', 'Začni stiahnutím lopatiek, brada nad hrazdu.'),
  ('Sťahovanie kladky k hrudníku', 'chrbát', 'kladka', 'Hrudník hore, lakte smerom k bokom.'),
  ('Veslovanie s veľkou činkou', 'chrbát', 'veľká činka', 'Predklon okolo 45°, činka k pupku.'),
  ('Jednoručné veslovanie', 'chrbát', 'jednoručka', 'Opora o lavičku, lakeť smerom k boku.'),
  ('Veslovanie na kladke v sede', 'chrbát', 'kladka', 'Vzpriamený trup, stiahni lopatky.'),
  ('Bicepsový zdvih s jednoručkami', 'biceps', 'jednoručky', 'Lakte pri tele, kontrolovane dole.'),
  ('Kladivové zdvihy', 'biceps', 'jednoručky', 'Neutrálny úchop, bez švihu.'),
  ('Tricepsové sťahovanie kladky', 'triceps', 'kladka', 'Lakte pri tele, plné vystretie.'),
  ('Francúzsky tlak', 'triceps', 'EZ činka', 'Lakte smerujú hore, činka za hlavu.'),
  ('Plank', 'stred tela', 'vlastná váha', 'Spevnené brucho a zadok, neprehýbaj sa v krížoch.'),
  ('Dead bug', 'stred tela', 'vlastná váha', 'Kríže pritlačené k zemi, pomalé striedanie.'),
  ('Pallof press', 'stred tela', 'gumový expander', 'Odolávaj rotácii, ruky pred hrudník a späť.'),
  ('Farmárska chôdza', 'celé telo', 'jednoručky', 'Vzpriamený postoj, krátke kroky.'),
  ('Kettlebell swing', 'celé telo', 'kettlebell', 'Pohyb z bokov, nie z ramien.'),
  ('Burpees', 'celé telo', 'vlastná váha', 'Plynulý pohyb, výskok na konci.'),
  ('Veslovací trenažér', 'kardio', 'trenažér', 'Nohy – trup – ruky, pri návrate opačne.'),
  ('Bicykel – intervaly', 'kardio', 'trenažér', '30 s rýchlo / 60 s voľne.'),
  ('Chôdza do kopca na páse', 'kardio', 'bežecký pás', 'Sklon 8–12 %, svižné tempo.');

insert into public.foods (name, category, kcal, protein, fat, carbs, values_state, cooked_ratio, allergens) values
  ('Ovsené vločky', 'obilniny', 372, 13.5, 7.0, 58.7, 'raw', null, '{lepok}'),
  ('Ryža basmati', 'obilniny', 351, 8.0, 0.8, 77.0, 'raw', 2.6, '{}'),
  ('Ryža basmati varená', 'obilniny', 130, 2.9, 0.3, 28.0, 'cooked', null, '{}'),
  ('Cestoviny celozrnné', 'obilniny', 348, 13.0, 2.5, 64.0, 'raw', 2.3, '{lepok}'),
  ('Quinoa', 'obilniny', 368, 14.1, 6.1, 57.2, 'raw', 2.7, '{}'),
  ('Zemiaky', 'zelenina', 77, 2.0, 0.1, 17.0, 'raw', 0.95, '{}'),
  ('Batáty', 'zelenina', 86, 1.6, 0.1, 20.1, 'raw', 0.9, '{}'),
  ('Celozrnný chlieb', 'pečivo', 247, 9.0, 3.4, 41.0, 'raw', null, '{lepok}'),
  ('Kuracie prsia', 'mäso', 110, 23.1, 1.2, 0.0, 'raw', 0.75, '{}'),
  ('Morčacie prsia', 'mäso', 104, 23.5, 1.0, 0.0, 'raw', 0.75, '{}'),
  ('Hovädzie zadné', 'mäso', 128, 21.5, 4.6, 0.0, 'raw', 0.7, '{}'),
  ('Losos', 'ryby', 208, 20.0, 13.0, 0.0, 'raw', 0.8, '{ryby}'),
  ('Tuniak vo vlastnej šťave', 'ryby', 116, 25.5, 1.0, 0.0, 'cooked', null, '{ryby}'),
  ('Vajce', 'vajcia', 143, 12.6, 9.5, 0.7, 'raw', null, '{vajcia}'),
  ('Vaječný bielok', 'vajcia', 52, 10.9, 0.2, 0.7, 'raw', null, '{vajcia}'),
  ('Grécky jogurt 0 %', 'mliečne', 59, 10.3, 0.4, 3.6, 'raw', null, '{mlieko}'),
  ('Tvaroh polotučný', 'mliečne', 98, 12.0, 4.0, 3.5, 'raw', null, '{mlieko}'),
  ('Mlieko 1,5 %', 'mliečne', 46, 3.4, 1.5, 4.8, 'raw', null, '{mlieko}'),
  ('Syr Eidam 30 %', 'mliečne', 263, 29.0, 16.0, 0.1, 'raw', null, '{mlieko}'),
  ('Srvátkový proteín', 'doplnky', 390, 78.0, 6.0, 7.0, 'raw', null, '{mlieko}'),
  ('Tofu', 'strukoviny', 144, 15.5, 8.7, 2.0, 'raw', null, '{sója}'),
  ('Šošovica červená', 'strukoviny', 358, 24.0, 2.2, 54.0, 'raw', 2.4, '{}'),
  ('Cícer varený', 'strukoviny', 164, 8.9, 2.6, 27.4, 'cooked', null, '{}'),
  ('Brokolica', 'zelenina', 34, 2.8, 0.4, 4.0, 'raw', null, '{}'),
  ('Paprika', 'zelenina', 31, 1.0, 0.3, 6.0, 'raw', null, '{}'),
  ('Paradajky', 'zelenina', 18, 0.9, 0.2, 3.9, 'raw', null, '{}'),
  ('Uhorka', 'zelenina', 15, 0.7, 0.1, 3.6, 'raw', null, '{}'),
  ('Špenát', 'zelenina', 23, 2.9, 0.4, 1.4, 'raw', null, '{}'),
  ('Banán', 'ovocie', 89, 1.1, 0.3, 22.8, 'raw', null, '{}'),
  ('Jablko', 'ovocie', 52, 0.3, 0.2, 13.8, 'raw', null, '{}'),
  ('Čučoriedky', 'ovocie', 57, 0.7, 0.3, 14.5, 'raw', null, '{}'),
  ('Avokádo', 'ovocie', 160, 2.0, 14.7, 8.5, 'raw', null, '{}'),
  ('Olivový olej', 'tuky', 884, 0.0, 100.0, 0.0, 'raw', null, '{}'),
  ('Arašidové maslo', 'tuky', 588, 25.0, 50.0, 20.0, 'raw', null, '{arašidy}'),
  ('Vlašské orechy', 'orechy', 654, 15.2, 65.2, 13.7, 'raw', null, '{orechy}'),
  ('Mandle', 'orechy', 579, 21.2, 49.9, 21.6, 'raw', null, '{orechy}'),
  ('Med', 'sladidlá', 304, 0.3, 0.0, 82.4, 'raw', null, '{}');

-- =====================================================================
-- 20261201000006_demo.sql
-- =====================================================================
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
  update public.profiles set full_name = coalesce(full_name, 'Mario') where id = p_trainer;
  insert into public.trainer_settings (trainer_id, business_name) values (p_trainer, 'Mario – osobný tréner')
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

-- =====================================================================
-- 20261201000007_realtime.sql
-- =====================================================================
-- Správy a komentáre v reálnom čase (ak je publikácia dostupná)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.comments;
  end if;
end $$;

-- =====================================================================
-- 20261201000008_attendance_weight.sql
-- =====================================================================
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

-- =====================================================================
-- 20261201000009_inbody.sql
-- =====================================================================
-- =====================================================================
-- InBody analýza – rozšírenie meraní (zapisuje tréner, klient vidí svoje)
-- =====================================================================
alter table public.body_measurements
  add column if not exists inbody boolean not null default false,
  add column if not exists skeletal_muscle_kg numeric(5,1),
  add column if not exists fat_mass_kg numeric(5,1),
  add column if not exists total_body_water_l numeric(5,1),
  add column if not exists protein_kg numeric(5,1),
  add column if not exists minerals_kg numeric(5,2),
  add column if not exists visceral_fat_level int,
  add column if not exists bmr_kcal int,
  add column if not exists inbody_score int,
  add column if not exists whr numeric(4,2),
  add column if not exists ecw_tbw numeric(5,3),
  add column if not exists seg_lean jsonb,
  add column if not exists seg_fat jsonb,
  add column if not exists photo_path text;

create index if not exists body_measurements_inbody_idx on public.body_measurements (client_id, measured_on) where inbody;

-- =====================================================================
-- 20261201000010_calories.sql
-- =====================================================================
-- =====================================================================
-- Kalkulačka kalórií (údaje pri klientovi) a spálené kalórie
-- =====================================================================
alter table public.clients
  add column if not exists sex text check (sex in ('f', 'm')),
  add column if not exists activity_level numeric(4,3) default 1.375,
  add column if not exists nutrition_goal text default 'maintain' check (nutrition_goal in ('lose', 'maintain', 'gain')),
  add column if not exists kcal_override int check (kcal_override between 800 and 6000);

create table if not exists public.calorie_burns (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  performed_on date not null default current_date,
  kcal int not null check (kcal between 1 and 5000),
  minutes int check (minutes between 1 and 600),
  activity text,
  workout_log_id uuid unique references public.workout_logs(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists calorie_burns_client_idx on public.calorie_burns (client_id, performed_on);

alter table public.calorie_burns enable row level security;
drop policy if exists calorie_burns_trainer on public.calorie_burns;
create policy calorie_burns_trainer on public.calorie_burns for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
drop policy if exists calorie_burns_client on public.calorie_burns;
create policy calorie_burns_client on public.calorie_burns for all
  using (client_id = public.my_client_id())
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and (workout_log_id is null or public.client_owns_log(workout_log_id)));

revoke all on public.calorie_burns from anon;
grant select, insert, update, delete on public.calorie_burns to authenticated;
grant all on public.calorie_burns to service_role;

-- =====================================================================
-- 20261201000011_set_details.sql
-- =====================================================================
-- =====================================================================
-- Rôzna záťaž a opakovania v jednotlivých sériách (napr. 20 kg, 20 kg, 23 kg)
-- set_details = [{"reps": "10", "load": 20}, {"reps": "10", "load": 20}, {"reps": "8", "load": 23}]
-- =====================================================================
alter table public.workout_exercises add column if not exists set_details jsonb;

create or replace function public.copy_workout(p_src uuid, p_target_plan uuid, p_week int, p_weekday int)
returns uuid language plpgsql set search_path = public as $$
declare
  v_new uuid;
  v_plan public.training_plans;
  v_pos int;
begin
  select * into v_plan from public.training_plans where id = p_target_plan and trainer_id = auth.uid();
  if not found then raise exception 'Plán neexistuje alebo k nemu nemáte prístup'; end if;
  select coalesce(max(position), -1) + 1 into v_pos from public.plan_workouts
    where plan_id = p_target_plan and week = p_week;

  insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, notes, scheduled_date)
  select auth.uid(), p_target_plan, p_week, p_weekday, v_pos, w.name, w.notes,
         public.plan_slot_date(v_plan.start_date, p_week, p_weekday)
  from public.plan_workouts w where w.id = p_src and w.trainer_id = auth.uid()
  returning id into v_new;
  if v_new is null then raise exception 'Tréning neexistuje'; end if;

  insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, group_type, group_key,
    group_rounds, sets, reps, load_kg, load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id, set_details)
  select auth.uid(), v_new, exercise_id, position, group_type, group_key, group_rounds, sets, reps, load_kg,
         load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id, set_details
  from public.workout_exercises where workout_id = p_src;

  if p_week > v_plan.weeks then
    update public.training_plans set weeks = p_week where id = p_target_plan;
  end if;
  return v_new;
end $$;

-- skopíruje celý týždeň

create or replace function public.copy_training_plan(p_src uuid, p_client uuid, p_start date, p_name text default null)
returns uuid language plpgsql set search_path = public as $$
declare
  v_src public.training_plans;
  v_new uuid;
  r record;
  v_w uuid;
begin
  select * into v_src from public.training_plans where id = p_src and trainer_id = auth.uid();
  if not found then raise exception 'Plán neexistuje alebo k nemu nemáte prístup'; end if;

  insert into public.training_plans (trainer_id, client_id, is_template, name, description, start_date, weeks,
                                     training_days, status, source_id)
  values (auth.uid(), p_client, p_client is null, coalesce(p_name, v_src.name), v_src.description,
          case when p_client is null then null else coalesce(p_start, current_date) end,
          v_src.weeks, v_src.training_days, 'draft', v_src.id)
  returning id into v_new;

  for r in select * from public.plan_workouts where plan_id = p_src order by week, weekday, position loop
    insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, notes, scheduled_date)
    values (auth.uid(), v_new, r.week, r.weekday, r.position, r.name, r.notes,
            case when p_client is null then null
                 else public.plan_slot_date(coalesce(p_start, current_date), r.week, r.weekday) end)
    returning id into v_w;
    insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, group_type, group_key,
      group_rounds, sets, reps, load_kg, load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id, set_details)
    select auth.uid(), v_w, exercise_id, position, group_type, group_key, group_rounds, sets, reps, load_kg,
           load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id, set_details
    from public.workout_exercises where workout_id = r.id;
  end loop;
  return v_new;
end $$;

-- presunie tréning, týždeň alebo všetko od daného týždňa o p_days dní.
-- Odcvičené tréningy (so záznamom) sa nepresúvajú.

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
      group_rounds, sets, reps, load_kg, load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id, set_details)
    select trainer_id, v_new, exercise_id, position, group_type, group_key, group_rounds, sets, reps,
           case when load_kg is null then null else load_kg + 2.5 * (p_to - p_from) end,
           load_note, rest_sec, tempo, rpe, rir, notes, video_url, substitute_exercise_id, set_details
    from public.workout_exercises where workout_id = r.id;
  end loop;
end $$;

create or replace function public.workout_log_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- už uložená snímka sa nemení
  if tg_op = 'UPDATE' and old.prescription is not null then
    new.prescription := old.prescription;
    new.workout_name := old.workout_name;
    new.workout_id := old.workout_id;
    return new;
  end if;
  if new.workout_id is not null then
    select w.name,
           jsonb_build_object(
             'name', w.name, 'notes', w.notes, 'scheduled_date', w.scheduled_date, 'week', w.week,
             'exercises', coalesce((
               select jsonb_agg(jsonb_build_object(
                 'workout_exercise_id', we.id, 'exercise_id', we.exercise_id, 'name', e.name,
                 'group_type', we.group_type, 'group_key', we.group_key, 'sets', we.sets, 'reps', we.reps,
                 'load_kg', we.load_kg, 'load_note', we.load_note, 'rest_sec', we.rest_sec, 'tempo', we.tempo,
                 'rpe', we.rpe, 'rir', we.rir, 'notes', we.notes, 'set_details', we.set_details) order by we.position)
               from public.workout_exercises we join public.exercises e on e.id = we.exercise_id
               where we.workout_id = w.id), '[]'::jsonb))
      into new.workout_name, new.prescription
    from public.plan_workouts w where w.id = new.workout_id;
  end if;
  return new;
end $$;

-- =====================================================================
-- 20261201000012_doma_fit.sql
-- =====================================================================
-- =====================================================================
-- Program DOMA FIT (10 týždňov, tréningy A/B/C) a predávané materiály (PDF)
-- =====================================================================

-- cviky programu (spoločná knižnica, iba chýbajúce)
insert into public.exercises (name, muscle_group, equipment, instructions)
select v.name, v.mg, v.eq, v.instr from (values
  ('Ab crunch standing', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Air squat', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bear hold', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Bicep curl banded', 'biceps', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bird dog', 'stred tela', 'vlastná váha', 'Tempo 2 s dole, 2 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bulgarian split squat', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bulgarian split squat double', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Burpees', 'celé telo', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Butt kicks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Chest press mini-band', 'hrudník', 'minibandy', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Dead bug', 'stred tela', 'vlastná váha', 'Tempo 2 s dole, 2 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Forward lunge', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Front kicks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Front raise banded', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Glute bridge', 'zadok', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Glute bridge banded', 'zadok', 'minibandy', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Glute bridge single leg', 'zadok', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('High plank to toes', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Hollow hold', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Jumping jacks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Lateral raises banded', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Lateral walk', 'zadok', 'minibandy', 'Dýchanie: plynulé a pravidelné.'),
  ('Low plank', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Low plank single leg', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Lunge jumps', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Lying shoulder press', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Mountain climber', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Plank jacks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Pull aparts banded', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Push up incline', 'hrudník', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Push up incline kneeling', 'hrudník', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Push up kneeling', 'hrudník', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Reverse lunge', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Reverse lunge double', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Reverse lunge to kick', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Romanian deadlift banded', 'zadná strana stehien', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Seated row banded', 'chrbát', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Shoulder press banded', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Shoulder taps', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Side plank', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Side plank kneeling', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Sprint', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Squat banded', 'nohy', 'minibandy', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Squat double', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Squat jump variation', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Squat pulses', 'nohy', 'vlastná váha', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Squat to calves', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Squat to jump', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Step ups', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Sumo squat banded', 'nohy', 'minibandy', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Tricep extension banded', 'triceps', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Y raises', 'ramená', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.')
) as v(name, mg, eq, instr)
where not exists (select 1 from public.exercises e where e.trainer_id is null and e.name = v.name);

create table if not exists public.program_doma_fit (
  workout text, week int, weekday int, position int, exercise text, sets int, reps text, rest_sec int, tempo text, notes text
);
truncate public.program_doma_fit;
insert into public.program_doma_fit values
('A',1,0,0,'Air squat',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,1,'Glute bridge',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,2,'Reverse lunge',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,3,'Butt kicks',3,'30 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',1,0,4,'Low plank',3,'25 s',45,null,'Dýchanie: plynulé a pravidelné.'),
('A',1,0,5,'Bird dog',3,'8',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,0,'Air squat',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,1,'Glute bridge',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,2,'Reverse lunge',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,3,'Butt kicks',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',2,0,4,'Low plank',3,'30 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('A',2,0,5,'Bird dog',3,'10',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,0,'Squat double',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,1,'Glute bridge banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,2,'Reverse lunge double',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,3,'Butt kicks',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',3,0,4,'Low plank',3,'35 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('A',3,0,5,'Dead bug',3,'8',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,0,'Squat double',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,1,'Glute bridge banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,2,'Reverse lunge double',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,3,'Mountain climber',3,'30 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',4,0,4,'Low plank',3,'40 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('A',4,0,5,'Dead bug',3,'10',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,0,'Squat double',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,1,'Glute bridge banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,2,'Reverse lunge double',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,3,'Mountain climber',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',5,0,4,'Low plank',3,'45 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('A',5,0,5,'Dead bug',3,'12',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,0,'Bulgarian split squat',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,1,'Squat pulses',3,'25 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,2,'Glute bridge single leg',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,3,'Mountain climber',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',6,0,4,'Low plank single leg',3,'20 s',50,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',6,0,5,'Side plank kneeling',3,'25 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',7,0,0,'Bulgarian split squat',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,1,'Squat pulses',3,'30 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,2,'Glute bridge single leg',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,3,'Burpees',3,'30 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',7,0,4,'Low plank single leg',3,'25 s',50,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',7,0,5,'Side plank kneeling',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',8,0,0,'Bulgarian split squat',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,1,'Squat pulses',3,'35 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,2,'Glute bridge single leg',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,3,'Burpees',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',8,0,4,'Low plank single leg',3,'25 s',45,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',8,0,5,'Side plank',3,'25 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',9,0,0,'Step ups',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,1,'Squat pulses',3,'40 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,2,'Lateral walk',3,'10',60,null,'Dýchanie: plynulé a pravidelné.'),
('A',9,0,3,'Burpees',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',9,0,4,'Shoulder taps',3,'8',50,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',9,0,5,'Side plank',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',10,0,0,'Step ups',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,1,'Squat pulses',4,'30 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,2,'Lateral walk',3,'12',60,null,'Dýchanie: plynulé a pravidelné.'),
('A',10,0,3,'Burpees',4,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',10,0,4,'Shoulder taps',3,'10',50,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',10,0,5,'Side plank',3,'35 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('B',1,2,0,'Seated row banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,1,'Push up incline kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,2,'Pull aparts banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,3,'Lying shoulder press',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,4,'Squat to jump',3,'30 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',1,2,5,'Bear hold',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',2,2,0,'Seated row banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,1,'Push up incline kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,2,'Pull aparts banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,3,'Lying shoulder press',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,4,'Squat to jump',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',2,2,5,'Bear hold',3,'35 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',3,2,0,'Seated row banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,1,'Push up incline kneeling',4,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,2,'Pull aparts banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,3,'Lying shoulder press',3,'15',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,4,'Squat to jump',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',3,2,5,'Bear hold',3,'40 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',4,2,0,'Push up kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,1,'Shoulder press banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,2,'Chest press mini-band',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,3,'Bicep curl banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,4,'Squat to jump',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('B',4,2,5,'Bear hold',3,'40 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('B',5,2,0,'Push up kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,1,'Shoulder press banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,2,'Chest press mini-band',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,3,'Bicep curl banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,4,'Jumping jacks',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',5,2,5,'High plank to toes',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',6,2,0,'Push up kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,1,'Shoulder press banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,2,'Chest press mini-band',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,3,'Bicep curl banded',3,'15',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,4,'Jumping jacks',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',6,2,5,'High plank to toes',3,'35 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',7,2,0,'Push up incline',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,1,'Front raise banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,2,'Y raises',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,3,'Tricep extension banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,4,'Jumping jacks',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('B',7,2,5,'High plank to toes',3,'35 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('B',8,2,0,'Push up incline',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,1,'Front raise banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,2,'Y raises',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,3,'Tricep extension banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,4,'Lunge jumps',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',8,2,5,'Mountain climber',3,'8',50,null,'Dýchanie: plynulé a pravidelné.'),
('B',9,2,0,'Push up incline',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,1,'Front raise banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,2,'Y raises',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,3,'Tricep extension banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,4,'Lunge jumps',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',9,2,5,'Mountain climber',3,'10',50,null,'Dýchanie: plynulé a pravidelné.'),
('B',10,2,0,'Push up incline',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,1,'Front raise banded',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,2,'Y raises',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,3,'Tricep extension banded',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,4,'Lunge jumps',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('B',10,2,5,'Mountain climber',3,'12',50,null,'Dýchanie: plynulé a pravidelné.'),
('C',1,4,0,'Squat banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,1,'Romanian deadlift banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,2,'Forward lunge',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,3,'Seated row banded',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,4,'Sprint',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',1,4,5,'Plank jacks',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',2,4,0,'Squat banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,1,'Romanian deadlift banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,2,'Forward lunge',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,3,'Seated row banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,4,'Sprint',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',2,4,5,'Plank jacks',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',3,4,0,'Squat banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,1,'Romanian deadlift banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,2,'Forward lunge',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,3,'Seated row banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,4,'Sprint',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',3,4,5,'Plank jacks',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',4,4,0,'Squat to calves',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,1,'Sumo squat banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,2,'Reverse lunge to kick',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,3,'Seated row banded',3,'15',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,4,'Lateral raises banded',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,5,'Ab crunch standing',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',5,4,0,'Squat to calves',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,1,'Sumo squat banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,2,'Reverse lunge to kick',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,3,'Seated row banded',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,4,'Lateral raises banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,5,'Ab crunch standing',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',6,4,0,'Squat to calves',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,1,'Sumo squat banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,2,'Reverse lunge to kick',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,3,'Seated row banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,4,'Lateral raises banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,5,'Ab crunch standing',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',7,4,0,'Bulgarian split squat double',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,1,'Sumo squat banded',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,2,'Reverse lunge to kick',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,3,'Seated row banded',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,4,'Squat jump variation',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',7,4,5,'Plank jacks',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',8,4,0,'Bulgarian split squat double',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,1,'Front raise banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,2,'Squat jump variation',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',8,4,3,'Front kicks',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',8,4,4,'Plank jacks',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',8,4,5,'Hollow hold',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('C',9,4,0,'Bulgarian split squat double',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,1,'Front raise banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,2,'Squat jump variation',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',9,4,3,'Front kicks',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',9,4,4,'Plank jacks',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',9,4,5,'Hollow hold',3,'35 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('C',10,4,0,'Bulgarian split squat double',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,1,'Front raise banded',3,'15',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,2,'Squat jump variation',4,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',10,4,3,'Front kicks',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',10,4,4,'Plank jacks',4,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',10,4,5,'Hollow hold',3,'35 s',50,null,'Dýchanie: plynulé a pravidelné.');
revoke all on public.program_doma_fit from anon, authenticated;

-- vytvorí šablónu DOMA FIT pre prihláseného trénera
create or replace function public.add_doma_fit_template() returns uuid
language plpgsql security definer set search_path = public as $$
declare v_plan uuid; v_w uuid; r record; w record;
  v_names constant jsonb := '{"A": "Tréning A – spodná časť + core", "B": "Tréning B – horná časť + core", "C": "Tréning C – full body"}';
  v_note constant text := 'Rozcvička 3–5 min (mobilita, aktivácia). Cviky pomaly a kontrolovane, dýchaj nosom do brucha. Prechod medzi cvikmi 60–90 s. Na záver strečing 45–60 s a dýchacie cvičenie v ľahu 3 min (4 s nádych nosom, 4 s výdych ústami).';
begin
  if not public.is_trainer() then raise exception 'Iba pre trénera.'; end if;
  if exists (select 1 from public.training_plans where trainer_id = auth.uid() and is_template and name like 'DOMA FIT%') then
    raise exception 'Šablóna DOMA FIT už existuje v knižnici.';
  end if;
  insert into public.training_plans (trainer_id, is_template, name, description, weeks, training_days)
  values (auth.uid(), true, 'DOMA FIT – domáci program (10 týždňov)',
    E'Domáci program s minibandom a odporovou gumou, 3× týždenne, 30–45 min.\n1. Stabilita a technika (týždeň 1–3)\n2. Sila a kontrola (týždeň 4–7)\n3. Výkon a kondícia (týždeň 8–10)\nPomôcky: odporová guma, mini-band, podložka.',
    10, '{0,2,4}')
  returning id into v_plan;
  for w in select distinct workout, week, weekday from public.program_doma_fit order by week, weekday loop
    insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, notes)
    values (auth.uid(), v_plan, w.week, w.weekday, 0, (v_names ->> w.workout) || ' · týždeň ' || w.week, v_note)
    returning id into v_w;
    for r in select p.*, e.id as ex_id from public.program_doma_fit p
             join public.exercises e on e.trainer_id is null and e.name = p.exercise
             where p.workout = w.workout and p.week = w.week order by p.position loop
      insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, sets, reps, rest_sec, tempo, notes)
      values (auth.uid(), v_w, r.ex_id, r.position, r.sets, r.reps, r.rest_sec, r.tempo, r.notes);
    end loop;
  end loop;
  return v_plan;
end $$;
grant execute on function public.add_doma_fit_template() to authenticated;

-- =====================================================================
-- Materiály na predaj (PDF programy): tréner nahrá, sprístupní kupujúcim klientom
-- =====================================================================
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  path text not null,
  price_eur numeric(10,2),
  template_plan_id uuid references public.training_plans(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.document_access (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  granted_at timestamptz not null default now(),
  unique (document_id, client_id)
);

create or replace function public.owns_document(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.documents where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.client_has_document(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.document_access where document_id = p_id and client_id = public.my_client_id())
$$;
create or replace function public.client_can_read_doc_path(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.documents d join public.document_access a on a.document_id = d.id
                 where d.path = p_path and a.client_id = public.my_client_id())
$$;

alter table public.documents enable row level security;
alter table public.document_access enable row level security;
drop policy if exists documents_trainer on public.documents;
create policy documents_trainer on public.documents for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.is_trainer());
drop policy if exists documents_client on public.documents;
create policy documents_client on public.documents for select using (public.client_has_document(id));
drop policy if exists document_access_trainer on public.document_access;
create policy document_access_trainer on public.document_access for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_client(client_id) and public.owns_document(document_id));
drop policy if exists document_access_client on public.document_access;
create policy document_access_client on public.document_access for select using (client_id = public.my_client_id());

revoke all on public.documents, public.document_access from anon;
grant select, insert, update, delete on public.documents, public.document_access to authenticated;
grant all on public.documents, public.document_access to service_role;

drop policy if exists media_client_docs on storage.objects;
create policy media_client_docs on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.client_can_read_doc_path(name));

-- =====================================================================
-- 20261201000013_pay_qr.sql
-- =====================================================================
-- =====================================================================
-- Platba cez QR (PAY by square): IBAN trénera, variabilný symbol,
-- program sa klientovi odomkne až po potvrdení platby trénerom.
-- =====================================================================
alter table public.trainer_settings
  add column if not exists iban text,
  add column if not exists account_name text;

alter table public.payments add column if not exists variable_symbol varchar(10);

alter table public.document_access
  add column if not exists payment_id uuid references public.payments(id) on delete set null,
  add column if not exists plan_id uuid references public.training_plans(id) on delete set null;

-- klient vidí svoje platby (na zaplatenie cez QR), meniť ich nemôže
drop policy if exists payments_client on public.payments;
create policy payments_client on public.payments for select using (client_id = public.my_client_id());

-- údaje na platbu pre klienta (iba IBAN a meno príjemcu jeho trénera)
create or replace function public.my_payment_account() returns table (iban text, account_name text)
language sql stable security definer set search_path = public as $$
  select s.iban, coalesce(s.account_name, s.business_name, p.full_name)
  from public.trainer_settings s join public.profiles p on p.id = s.trainer_id
  where s.trainer_id = public.my_trainer_id()
$$;
grant execute on function public.my_payment_account() to authenticated;

-- PDF sa dá otvoriť iba po zaplatení (alebo ak platba nie je naviazaná)
create or replace function public.client_can_read_doc_path(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.documents d
    join public.document_access a on a.document_id = d.id
    left join public.payments pay on pay.id = a.payment_id
    where d.path = p_path and a.client_id = public.my_client_id()
      and (a.payment_id is null or pay.status = 'paid'))
$$;

-- po zmene stavu platby zverejniť / skryť naviazaný tréningový plán
create or replace function public.payment_unlocks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    update public.training_plans set status = 'published', published_at = now()
     where id in (select plan_id from public.document_access where payment_id = new.id and plan_id is not null)
       and status = 'draft';
  elsif old.status = 'paid' and new.status <> 'paid' then
    update public.training_plans set status = 'draft', published_at = null
     where id in (select plan_id from public.document_access where payment_id = new.id and plan_id is not null)
       and status = 'published';
  end if;
  return new;
end $$;
drop trigger if exists payments_unlock on public.payments;
create trigger payments_unlock after update of status on public.payments
  for each row execute function public.payment_unlocks();

-- =====================================================================
-- 20261201000014_photos_habits.sql
-- =====================================================================
-- =====================================================================
-- Fotky pred/po (porovnanie s posuvníkom) a denné návyky so sériou dní
-- =====================================================================

-- súhlas klienta s použitím fotiek ako referencie (zapína si ho klient sám)
alter table public.clients add column if not exists photo_consent boolean not null default false;

create table if not exists public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  taken_on date not null default current_date,
  pose text not null default 'front' check (pose in ('front', 'side', 'back', 'other')),
  path text not null,
  uploaded_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists progress_photos_client_idx on public.progress_photos (client_id, taken_on);
alter table public.progress_photos enable row level security;

drop policy if exists progress_photos_trainer on public.progress_photos;
create policy progress_photos_trainer on public.progress_photos for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
drop policy if exists progress_photos_client on public.progress_photos;
create policy progress_photos_client on public.progress_photos for select using (client_id = public.my_client_id());
drop policy if exists progress_photos_client_insert on public.progress_photos;
create policy progress_photos_client_insert on public.progress_photos for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and path like (public.my_trainer_id()::text || '/' || public.my_client_id()::text || '/%'));
drop policy if exists progress_photos_client_delete on public.progress_photos;
create policy progress_photos_client_delete on public.progress_photos for delete
  using (client_id = public.my_client_id() and uploaded_by = auth.uid());

-- klient smie meniť iba svoj súhlas s fotkami (ostatné údaje klienta mení tréner)
create or replace function public.set_photo_consent(p_value boolean) returns void
language sql security definer set search_path = public as $$
  update public.clients set photo_consent = p_value where id = public.my_client_id()
$$;
grant execute on function public.set_photo_consent(boolean) to authenticated;

-- návyky (nastavuje tréner, odškrtáva klient)
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null,
  icon text not null default '✅',
  target text,
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists habits_client_idx on public.habits (client_id, position);
alter table public.habits enable row level security;
drop policy if exists habits_trainer on public.habits;
create policy habits_trainer on public.habits for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
drop policy if exists habits_client on public.habits;
create policy habits_client on public.habits for select using (client_id = public.my_client_id());

create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  unique (habit_id, day)
);
create index if not exists habit_logs_client_idx on public.habit_logs (client_id, day);
alter table public.habit_logs enable row level security;
drop policy if exists habit_logs_trainer on public.habit_logs;
create policy habit_logs_trainer on public.habit_logs for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
drop policy if exists habit_logs_client on public.habit_logs;
create policy habit_logs_client on public.habit_logs for select using (client_id = public.my_client_id());
drop policy if exists habit_logs_client_insert on public.habit_logs;
create policy habit_logs_client_insert on public.habit_logs for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and exists (select 1 from public.habits h where h.id = habit_id and h.client_id = public.my_client_id())
              and day between current_date - 7 and current_date + 1);
drop policy if exists habit_logs_client_delete on public.habit_logs;
create policy habit_logs_client_delete on public.habit_logs for delete
  using (client_id = public.my_client_id() and day >= current_date - 7);

-- základné návyky jedným klikom
create or replace function public.add_default_habits(p_client uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from public.clients where id = p_client and trainer_id = auth.uid()) then
    raise exception 'Nemáte prístup k tomuto klientovi';
  end if;
  insert into public.habits (trainer_id, client_id, name, icon, target, position)
  select auth.uid(), p_client, v.name, v.icon, v.target, v.pos
  from (values ('Voda', '💧', '2,5 l', 0), ('Kroky', '👟', '8 000', 1), ('Spánok', '😴', '7+ hodín', 2)) as v(name, icon, target, pos)
  where not exists (select 1 from public.habits h where h.client_id = p_client and h.name = v.name);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.add_default_habits(uuid) to authenticated;

grant select, insert, update, delete on public.progress_photos, public.habits, public.habit_logs to authenticated;
grant all on public.progress_photos, public.habits, public.habit_logs to service_role;

-- =====================================================================
-- 20261201000015_photo_weight.sql
-- =====================================================================
-- =====================================================================
-- Váha pri fotke pred/po (napr. 65,4 kg) – zobrazí sa pri porovnaní
-- =====================================================================
alter table public.progress_photos add column if not exists weight_kg numeric(5,1);

-- =====================================================================
-- 20261201000016_intake_mario.sql
-- =====================================================================
-- =====================================================================
-- Dotazník trénera: výška, váha a vek z dotazníka sa uložia ku klientovi
-- (výška do profilu, váha ako prvé meranie, vek ako približný dátum narodenia
--  – iba ak ich tréner ešte nemá vyplnené). Kalkulačka kalórií tak hneď funguje.
-- =====================================================================
create or replace function public.intake_num(p text) returns numeric
language sql immutable as $$
  select case when p ~ '^\s*\d+([.,]\d+)?\s*$' then replace(trim(p), ',', '.')::numeric end
$$;

create or replace function public.submit_intake(p_answers jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_client uuid := public.my_client_id();
  v_trainer uuid := public.my_trainer_id();
  v_h numeric := public.intake_num(p_answers->>'height');
  v_w numeric := public.intake_num(p_answers->>'weight');
  v_a numeric := public.intake_num(p_answers->>'age');
begin
  if v_client is null then raise exception 'Nie ste klient'; end if;
  update public.intake_forms set answers = p_answers, status = 'submitted', submitted_at = now()
   where client_id = v_client and status = 'sent';
  if not found then raise exception 'Dotazník nie je k dispozícii'; end if;

  if v_h between 100 and 250 then
    update public.clients set height_cm = round(v_h) where id = v_client and height_cm is null;
  end if;
  if v_a between 10 and 110 then
    update public.clients set birth_date = (current_date - (round(v_a)::int * interval '1 year') - interval '6 months')::date
     where id = v_client and birth_date is null;
  end if;
  if v_w between 25 and 400 and not exists (select 1 from public.body_measurements where client_id = v_client and weight_kg is not null) then
    insert into public.body_measurements (trainer_id, client_id, measured_on, weight_kg, note)
    values (v_trainer, v_client, current_date, round(v_w, 1), 'z dotazníka');
  end if;
end $$;
grant execute on function public.submit_intake(jsonb) to authenticated;

-- =====================================================================
-- 20261201000017_strong_body.sql
-- =====================================================================
-- =====================================================================
-- Program STRONG BODY (10 týždňov, 3 fázy, tréningy A/B/C full body s jednoručkami)
-- Váhy: v pláne je Level 1 (začiatočník), pri cviku poznámka s Level 1 / 2 / 3.
-- =====================================================================
insert into public.exercises (name, muscle_group, equipment, instructions)
select v.name, v.mg, v.eq, v.instr from (values
  ('Bicep curl – jednoručky', 'biceps', 'jednoručky', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bulgarian split squat – jednoručky', 'nohy', 'jednoručky', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Dumbbell flyes', 'hrudník', 'jednoručky', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Dumbbell row', 'chrbát', 'jednoručky', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Dumbbell row unilateral', 'chrbát', 'jednoručka', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Floor chest press', 'hrudník', 'jednoručky', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Glute bridge – jednoručka', 'zadok', 'jednoručka', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Goblet squat', 'nohy', 'jednoručka', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Hammer curl', 'biceps', 'jednoručky', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Lateral raises', 'ramená', 'jednoručky', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Mountain climber', 'kardio', 'vlastná váha', 'Tempo: pomaléakoncentrované. Dýchanie: k telu nádych, od tela výdych.'),
  ('Plank', 'stred tela', 'vlastná váha', 'Dýchanie: pravidelné a plynulé.'),
  ('Plank jacks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Plank single leg', 'stred tela', 'vlastná váha', 'Dýchanie: pravidelné a plynulé.'),
  ('Reverse lunge – jednoručky', 'nohy', 'jednoručky', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Romanian deadlift – jednoručky', 'zadná strana stehien', 'jednoručky', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Seated shoulder press', 'ramená', 'jednoručky', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Shoulder taps', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Side plank', 'stred tela', 'vlastná váha', 'Dýchanie: pravidelné a plynulé.'),
  ('Sumo squat – jednoručka', 'nohy', 'jednoručka', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Triceps extension unilateral', 'triceps', 'jednoručka', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Triceps extensions', 'triceps', 'jednoručka', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.')
) as v(name, mg, eq, instr)
where not exists (select 1 from public.exercises e where e.trainer_id is null and e.name = v.name);

create table if not exists public.program_strong_body (
  workout text, week int, weekday int, position int, exercise text, sets int, reps text, load_kg numeric, load_note text, rest_sec int, tempo text, notes text
);
truncate public.program_strong_body;
insert into public.program_strong_body values
('A',1,0,0,'Goblet squat',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,1,'Reverse lunge – jednoručky',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,2,'Floor chest press',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,3,'Dumbbell row',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,4,'Hammer curl',3,'10',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,5,'Plank',3,'30 s',null,null,60,null,'Dýchanie: pravidelné a plynulé.'),
('A',2,0,0,'Goblet squat',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,1,'Reverse lunge – jednoručky',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,2,'Floor chest press',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,3,'Dumbbell row',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,4,'Hammer curl',3,'12',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,5,'Plank',3,'35 s',null,null,60,null,'Dýchanie: pravidelné a plynulé.'),
('A',3,0,0,'Goblet squat',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,1,'Reverse lunge – jednoručky',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,2,'Floor chest press',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,3,'Dumbbell row',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,4,'Hammer curl',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,5,'Plank',3,'35 s',null,null,50,null,'Dýchanie: pravidelné a plynulé.'),
('A',4,0,0,'Goblet squat',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,1,'Reverse lunge – jednoručky',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,2,'Floor chest press',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,3,'Dumbbell row',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,4,'Hammer curl',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,5,'Plank single leg',3,'20 s',null,null,60,null,'Dýchanie: pravidelné a plynulé.'),
('A',5,0,0,'Goblet squat',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,1,'Reverse lunge – jednoručky',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,2,'Floor chest press',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,3,'Dumbbell row',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,4,'Hammer curl',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,5,'Plank single leg',3,'25 s',null,null,60,null,'Dýchanie: pravidelné a plynulé.'),
('A',6,0,0,'Goblet squat',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,1,'Reverse lunge – jednoručky',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,2,'Floor chest press',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,3,'Dumbbell row',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,4,'Hammer curl',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,5,'Side plank',3,'25 s',null,null,60,null,'Dýchanie: pravidelné a plynulé.'),
('A',7,0,0,'Goblet squat',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,1,'Reverse lunge – jednoručky',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,2,'Floor chest press',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,3,'Dumbbell row',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,4,'Hammer curl',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,5,'Side plank',3,'30 s',null,null,60,null,'Dýchanie: pravidelné a plynulé.'),
('A',8,0,0,'Goblet squat',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,1,'Reverse lunge – jednoručky',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,2,'Floor chest press',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,3,'Dumbbell row',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,4,'Hammer curl',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,5,'Side plank',3,'30 s',null,null,50,null,'Dýchanie: pravidelné a plynulé.'),
('A',9,0,0,'Goblet squat',4,'8',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,1,'Reverse lunge – jednoručky',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,2,'Floor chest press',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,3,'Dumbbell row',4,'8',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,4,'Hammer curl',4,'8',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,5,'Side plank',3,'35 s',null,null,60,null,'Dýchanie: pravidelné a plynulé.'),
('A',10,0,0,'Goblet squat',4,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,1,'Reverse lunge – jednoručky',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,2,'Floor chest press',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,3,'Dumbbell row',4,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,4,'Hammer curl',4,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,5,'Side plank',3,'35 s',null,null,50,null,'Dýchanie: pravidelné a plynulé.'),
('B',1,2,0,'Bulgarian split squat – jednoručky',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,1,'Romanian deadlift – jednoručky',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,2,'Seated shoulder press',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,3,'Dumbbell row unilateral',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,4,'Triceps extensions',3,'10',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,5,'Shoulder taps',3,'10',null,null,60,null,'Dýchanie: plynulé a pravidelné.'),
('B',2,2,0,'Bulgarian split squat – jednoručky',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,1,'Romanian deadlift – jednoručky',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,2,'Seated shoulder press',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,3,'Dumbbell row unilateral',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,4,'Triceps extensions',3,'12',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,5,'Shoulder taps',3,'12',null,null,60,null,'Dýchanie: plynulé a pravidelné.'),
('B',3,2,0,'Bulgarian split squat – jednoručky',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,1,'Romanian deadlift – jednoručky',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,2,'Seated shoulder press',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,3,'Dumbbell row unilateral',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,4,'Triceps extensions',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,5,'Shoulder taps',4,'10',null,null,60,null,'Dýchanie: plynulé a pravidelné.'),
('B',4,2,0,'Bulgarian split squat – jednoručky',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,1,'Romanian deadlift – jednoručky',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,2,'Seated shoulder press',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,3,'Dumbbell row unilateral',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,4,'Triceps extensions',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,5,'Plank jacks',3,'30 s',null,null,30,null,'Dýchanie: plynulé a pravidelné.'),
('B',5,2,0,'Bulgarian split squat – jednoručky',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,1,'Romanian deadlift – jednoručky',4,'8',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,2,'Seated shoulder press',3,'8',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,3,'Dumbbell row unilateral',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,4,'Triceps extensions',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,5,'Plank jacks',3,'35 s',null,null,35,null,'Dýchanie: plynulé a pravidelné.'),
('B',6,2,0,'Bulgarian split squat – jednoručky',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,1,'Romanian deadlift – jednoručky',4,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,2,'Seated shoulder press',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,3,'Dumbbell row unilateral',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,4,'Triceps extensions',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,5,'Plank jacks',4,'30 s',null,null,30,null,'Dýchanie: plynulé a pravidelné.'),
('B',7,2,0,'Bulgarian split squat – jednoručky',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,1,'Romanian deadlift – jednoručky',4,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,2,'Seated shoulder press',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,3,'Dumbbell row unilateral',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,4,'Triceps extensions',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,5,'Mountain climber',3,'8',null,null,60,null,'Tempo: pomaléakoncentrované. Dýchanie: k telu nádych, od tela výdych.'),
('B',8,2,0,'Bulgarian split squat – jednoručky',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,1,'Romanian deadlift – jednoručky',4,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,2,'Seated shoulder press',4,'8',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,3,'Dumbbell row unilateral',4,'8',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,4,'Triceps extensions',4,'8',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,5,'Mountain climber',3,'8',null,null,60,null,'Tempo: pomaléakoncentrované. Dýchanie: k telu nádych, od tela výdych.'),
('B',9,2,0,'Bulgarian split squat – jednoručky',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,1,'Romanian deadlift – jednoručky',4,'12',9.0,'Level 1 / 2 / 3: 9 / 10 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,2,'Seated shoulder press',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,3,'Dumbbell row unilateral',3,'10',9.0,'Level 1 / 2 / 3: 9 / 10 / 10 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,4,'Triceps extensions',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,5,'Mountain climber',3,'10',null,null,60,null,'Tempo: pomaléakoncentrované. Dýchanie: k telu nádych, od tela výdych.'),
('B',10,2,0,'Bulgarian split squat – jednoručky',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,1,'Romanian deadlift – jednoručky',4,'12',9.0,'Level 1 / 2 / 3: 9 / 10 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,2,'Seated shoulder press',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,3,'Dumbbell row unilateral',3,'12',9.0,'Level 1 / 2 / 3: 9 / 10 / 10 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,4,'Triceps extensions',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,5,'Mountain climber',3,'12',null,null,60,null,'Tempo: pomaléakoncentrované. Dýchanie: k telu nádych, od tela výdych.'),
('C',1,4,0,'Sumo squat – jednoručka',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,1,'Glute bridge – jednoručka',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,2,'Dumbbell flyes',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,3,'Bicep curl – jednoručky',3,'10',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,4,'Triceps extension unilateral',3,'10',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,5,'Lateral raises',3,'10',2.0,'Level 1 / 2 / 3: 2 / 3 / 4 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,0,'Sumo squat – jednoručka',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,1,'Glute bridge – jednoručka',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,2,'Dumbbell flyes',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,3,'Bicep curl – jednoručky',3,'12',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,4,'Triceps extension unilateral',3,'12',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,5,'Lateral raises',3,'12',2.0,'Level 1 / 2 / 3: 2 / 3 / 4 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,0,'Sumo squat – jednoručka',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,1,'Glute bridge – jednoručka',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,2,'Dumbbell flyes',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,3,'Bicep curl – jednoručky',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,4,'Triceps extension unilateral',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,5,'Lateral raises',3,'10',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,0,'Sumo squat – jednoručka',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,1,'Glute bridge – jednoručka',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,2,'Dumbbell flyes',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,3,'Bicep curl – jednoručky',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,4,'Triceps extension unilateral',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,5,'Lateral raises',3,'12',3.0,'Level 1 / 2 / 3: 3 / 4 / 5 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,0,'Sumo squat – jednoručka',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,1,'Glute bridge – jednoručka',3,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,2,'Dumbbell flyes',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,3,'Bicep curl – jednoručky',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,4,'Triceps extension unilateral',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,5,'Lateral raises',3,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,0,'Sumo squat – jednoručka',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,1,'Glute bridge – jednoručka',3,'12',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,2,'Dumbbell flyes',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,3,'Bicep curl – jednoručky',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,4,'Triceps extension unilateral',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,5,'Lateral raises',3,'12',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,0,'Sumo squat – jednoručka',4,'8',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,1,'Glute bridge – jednoručka',4,'8',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,2,'Dumbbell flyes',4,'8',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,3,'Bicep curl – jednoručky',4,'8',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,4,'Triceps extension unilateral',4,'8',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,5,'Lateral raises',4,'8',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,0,'Sumo squat – jednoručka',4,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,1,'Glute bridge – jednoručka',4,'10',8.0,'Level 1 / 2 / 3: 8 / 9 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,2,'Dumbbell flyes',4,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,3,'Bicep curl – jednoručky',4,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,4,'Triceps extension unilateral',4,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,5,'Lateral raises',4,'10',4.0,'Level 1 / 2 / 3: 4 / 5 / 6 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,0,'Sumo squat – jednoručka',3,'10',9.0,'Level 1 / 2 / 3: 9 / 10 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,1,'Glute bridge – jednoručka',3,'10',9.0,'Level 1 / 2 / 3: 9 / 10 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,2,'Dumbbell flyes',3,'10',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,3,'Bicep curl – jednoručky',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,4,'Triceps extension unilateral',3,'10',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,5,'Lateral raises',3,'10',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,0,'Sumo squat – jednoručka',3,'12',9.0,'Level 1 / 2 / 3: 9 / 10 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,1,'Glute bridge – jednoručka',3,'12',9.0,'Level 1 / 2 / 3: 9 / 10 / 10 kg',75,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,2,'Dumbbell flyes',3,'12',7.0,'Level 1 / 2 / 3: 7 / 8 / 9 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,3,'Bicep curl – jednoručky',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,4,'Triceps extension unilateral',3,'12',6.0,'Level 1 / 2 / 3: 6 / 7 / 8 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,5,'Lateral raises',3,'12',5.0,'Level 1 / 2 / 3: 5 / 6 / 7 kg',75,'2-1','Dýchanie: nádych dole / výdych hore.');
revoke all on public.program_strong_body from anon, authenticated;

create or replace function public.add_strong_body_template() returns uuid
language plpgsql security definer set search_path = public as $$
declare v_plan uuid; v_w uuid; r record; w record;
  v_note constant text := 'Warm-up 3–5 min: mobilita, aktivácia, prepojenie pohybov. Cviky pomaly a kontrolovane, dýchaj nosom do brucha. Prechod medzi cvikmi 60–90 s. Váhy: Level 1 / 2 / 3 – ak si nie si istý/á, začni Level 1. Ak váhy nezvládneš v poradí, budúci týždeň nepridávaj a zopakuj tento. Na záver strečing 45–60 s a dýchacie cvičenie v ľahu 3 min (4 s nádych nosom, 4 s výdych ústami).';
begin
  if not public.is_trainer() then raise exception 'Iba pre trénera.'; end if;
  if exists (select 1 from public.training_plans where trainer_id = auth.uid() and is_template and name like 'STRONG BODY%') then
    raise exception 'Šablóna STRONG BODY už existuje v knižnici.';
  end if;
  insert into public.training_plans (trainer_id, is_template, name, description, weeks, training_days)
  values (auth.uid(), true, 'STRONG BODY – domáci program s jednoručkami (10 týždňov)',
    E'Domáci full body tréning len s dvoma jednoručkami, 3× týždenne (aj 4×), 40–45 min.\n1. Silové základy a technika (týždeň 1–3)\n2. Budovanie progresu, intenzity a objemu (týždeň 4–7)\n3. Výkon a vrchol programu (týždeň 8–10)\nPomôcky: skladacie jednoručky 2× 10 kg.',
    10, '{0,2,4}')
  returning id into v_plan;
  for w in select distinct workout, week, weekday from public.program_strong_body order by week, weekday loop
    insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, notes)
    values (auth.uid(), v_plan, w.week, w.weekday, 0, 'Tréning ' || w.workout || w.week || ' – full body', v_note)
    returning id into v_w;
    for r in select p.*, e.id as ex_id from public.program_strong_body p
             join public.exercises e on e.trainer_id is null and e.name = p.exercise
             where p.workout = w.workout and p.week = w.week order by p.position loop
      insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, sets, reps, load_kg, load_note, rest_sec, tempo, notes)
      values (auth.uid(), v_w, r.ex_id, r.position, r.sets, r.reps, r.load_kg, r.load_note, r.rest_sec, r.tempo, r.notes);
    end loop;
  end loop;
  return v_plan;
end $$;
grant execute on function public.add_strong_body_template() to authenticated;
