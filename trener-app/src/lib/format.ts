export function eur(n: number | null | undefined): string {
  if (n == null) return '–';
  return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' }).format(Number(n));
}
export function num(n: number | null | undefined, digits = 0): string {
  if (n == null || Number.isNaN(n)) return '–';
  return new Intl.NumberFormat('sk-SK', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
}
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return `${n} ${one}`;
  if (n >= 2 && n <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
}
export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
}
/** nahradí {meno} krstným menom klienta */
export function fillTemplate(body: string, clientName: string): string {
  return body.replace(/\{meno\}/g, clientName.split(' ')[0] ?? clientName);
}
export function parseNum(v: string): number | null {
  const t = v.replace(',', '.').trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
