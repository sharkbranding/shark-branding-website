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
