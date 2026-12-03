import { createClient } from '@supabase/supabase-js';

declare const __SUPABASE_URL__: string;
declare const __SUPABASE_ANON_KEY__: string;
const url = __SUPABASE_URL__ || undefined;
const key = __SUPABASE_ANON_KEY__ || undefined;

export const isConfigured = Boolean(url && key);

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export const MEDIA_BUCKET = 'media';

/** Vyhodí chybu zo Supabase odpovede, inak vráti dáta. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(translateError(res.error.message));
  return res.data as T;
}

export function translateError(msg: string): string {
  if (/Invalid login credentials/i.test(msg)) return 'Nesprávny e-mail alebo heslo.';
  if (/row-level security/i.test(msg)) return 'Na túto akciu nemáte oprávnenie.';
  if (/duplicate key/i.test(msg)) return 'Záznam už existuje.';
  if (/Email not confirmed/i.test(msg)) return 'E-mail ešte nie je potvrdený.';
  if (/Failed to fetch/i.test(msg)) return 'Nepodarilo sa spojiť so serverom.';
  return msg;
}

/** Podpísaná (dočasná) adresa súkromného súboru */
export async function signedUrl(path: string, seconds = 3600): Promise<string | null> {
  const { data } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, seconds);
  return data?.signedUrl ?? null;
}

export async function uploadMedia(path: string, file: File): Promise<string> {
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, { upsert: false, contentType: file.type });
  if (error) throw new Error(translateError(error.message));
  return path;
}

export function safeFileName(name: string): string {
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')).toLowerCase() : '';
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext.replace(/[^.a-z0-9]/g, '')}`;
}
