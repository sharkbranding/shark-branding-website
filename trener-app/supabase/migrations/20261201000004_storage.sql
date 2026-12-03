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
