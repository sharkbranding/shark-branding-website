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
