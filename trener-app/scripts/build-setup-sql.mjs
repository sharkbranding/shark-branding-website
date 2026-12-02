// Spojí migrácie do jedného súboru supabase/setup.sql (na vloženie do SQL Editora v Supabase).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
export const content = '-- Celé nastavenie databázy aplikácie. V Supabase: SQL Editor → New query → vložiť celý súbor → Run.\n-- Vygenerované z supabase/migrations (npm run build:sql). Neupravujte ručne.\n\n'
  + files.map((f) => `-- =====================================================================\n-- ${f}\n-- =====================================================================\n${readFileSync(new URL(f, dir), 'utf8')}`).join('\n');
if (process.argv[1]?.endsWith('build-setup-sql.mjs')) {
  writeFileSync(new URL('../supabase/setup.sql', import.meta.url), content);
  console.log(`supabase/setup.sql (${files.length} migrácií)`);
}
