-- =====================================================================
-- Váha pri fotke pred/po (napr. 65,4 kg) – zobrazí sa pri porovnaní
-- =====================================================================
alter table public.progress_photos add column if not exists weight_kg numeric(5,1);
