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
