/** Práca s dátumami v lokálnom čase. ISO dátum = 'YYYY-MM-DD'. Dni v týždni: 0 = pondelok. */
export const DAY_SHORT = ['Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];
export const DAY_LONG = ['pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota', 'nedeľa'];
export const MONTHS = ['január', 'február', 'marec', 'apríl', 'máj', 'jún', 'júl', 'august', 'september', 'október', 'november', 'december'];

export function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function parseISO(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function today(): string { return toISO(new Date()); }
export function addDays(iso: string, n: number): string {
  const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d);
}
export function weekdayOf(iso: string): number { return (parseISO(iso).getDay() + 6) % 7; }
export function mondayOf(iso: string): string { return addDays(iso, -weekdayOf(iso)); }
export function diffDays(a: string, b: string): number {
  return Math.round((parseISO(a).getTime() - parseISO(b).getTime()) / 86400000);
}
export function monthStart(iso: string): string { return iso.slice(0, 8) + '01'; }
export function addMonths(iso: string, n: number): string {
  const d = parseISO(monthStart(iso)); d.setMonth(d.getMonth() + n); return toISO(d);
}
export function monthEnd(iso: string): string { return addDays(addMonths(iso, 1), -1); }
export function monthLabel(iso: string): string {
  const d = parseISO(iso); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
/** 'po 2. 12.' */
export function fmtDate(iso: string | null | undefined, withYear = false): string {
  if (!iso) return '–';
  const d = parseISO(iso);
  return `${DAY_SHORT[(d.getDay() + 6) % 7].toLowerCase()} ${d.getDate()}. ${d.getMonth() + 1}.${withYear ? ' ' + d.getFullYear() : ''}`;
}
export function fmtTime(ts: string): string {
  return new Date(ts).toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' });
}
export function fmtDateTime(ts: string | null | undefined): string {
  if (!ts) return '–';
  const d = new Date(ts);
  return `${fmtDate(toISO(d))} ${fmtTime(ts)}`;
}
/** lokálny dátum z časovej pečiatky */
export function isoOfTs(ts: string): string { return toISO(new Date(ts)); }
/** 'dnes', 'zajtra', 'včera', alebo dátum */
export function relDay(iso: string): string {
  const d = diffDays(iso, today());
  if (d === 0) return 'dnes';
  if (d === 1) return 'zajtra';
  if (d === -1) return 'včera';
  return fmtDate(iso);
}
export function timeAgo(ts: string): string {
  const mins = Math.round((Date.now() - new Date(ts).getTime()) / 60000);
  if (mins < 1) return 'práve teraz';
  if (mins < 60) return `pred ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return `pred ${h} h`;
  return fmtDate(isoOfTs(ts));
}
/** z lokálneho dátumu a času 'HH:MM' vytvorí ISO časovú pečiatku */
export function combineLocal(dateIso: string, time: string): string {
  const [h, m] = time.split(':').map(Number);
  const d = parseISO(dateIso); d.setHours(h, m, 0, 0); return d.toISOString();
}
