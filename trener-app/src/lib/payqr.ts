/** QR kód na platbu podľa slovenského štandardu PAY by square (načítajú ho všetky SK bankové aplikácie). */
import { CurrencyCode, encode, PaymentOptions } from 'bysquare/pay';

export function normalizeIban(iban: string): string { return iban.replace(/\s+/g, '').toUpperCase(); }

/** kontrola IBAN (mod 97) */
export function validIban(iban: string): boolean {
  const s = normalizeIban(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const re = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let r = 0;
  for (const ch of re) r = (r * 10 + Number(ch)) % 97;
  return r === 1;
}
export function formatIban(iban: string): string { return normalizeIban(iban).replace(/(.{4})/g, '$1 ').trim(); }

/** variabilný symbol: RRMMDD + 4 náhodné číslice (max. 10 číslic) */
export function newVariableSymbol(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`;
}

export function payBySquare(p: { iban: string; name: string; amount: number; vs?: string | null; note?: string | null }): string {
  return encode({
    payments: [{
      type: PaymentOptions.PaymentOrder,
      amount: Math.round(p.amount * 100) / 100,
      currencyCode: CurrencyCode.EUR,
      variableSymbol: p.vs ? p.vs.replace(/\D/g, '').slice(0, 10) : undefined,
      paymentNote: p.note ? p.note.slice(0, 140) : undefined,
      beneficiary: { name: p.name.slice(0, 70) },
      bankAccounts: [{ iban: normalizeIban(p.iban) }],
    }],
  });
}
