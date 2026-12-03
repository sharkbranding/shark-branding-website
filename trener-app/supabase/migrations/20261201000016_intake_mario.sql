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
