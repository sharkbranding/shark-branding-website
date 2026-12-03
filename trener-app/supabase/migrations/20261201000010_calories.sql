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
