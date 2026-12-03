-- Správy a komentáre v reálnom čase (ak je publikácia dostupná)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.comments;
  end if;
end $$;
