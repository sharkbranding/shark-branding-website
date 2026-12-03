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
