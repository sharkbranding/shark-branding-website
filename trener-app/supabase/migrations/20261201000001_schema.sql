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
