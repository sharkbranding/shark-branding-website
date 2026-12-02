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
