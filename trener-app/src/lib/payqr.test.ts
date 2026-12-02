import { describe, expect, it } from 'vitest';
import { decode } from 'bysquare/pay';
import { formatIban, newVariableSymbol, payBySquare, validIban } from './payqr';

describe('PAY by square', () => {
  it('kontrola IBAN', () => {
    expect(validIban('SK31 1200 0000 1987 4263 7541')).toBe(true);
    expect(validIban('SK31 1200 0000 1987 4263 7542')).toBe(false);
    expect(formatIban('sk3112000000198742637541')).toBe('SK31 1200 0000 1987 4263 7541');
  });
  it('variabilný symbol má 10 číslic', () => {
    expect(newVariableSymbol(new Date(2026, 11, 2))).toMatch(/^261202\d{4}$/);
  });
  it('QR reťazec sa dá spätne prečítať s IBAN, sumou a VS', () => {
    const s = payBySquare({ iban: 'SK31 1200 0000 1987 4263 7541', name: 'Mario Tréner', amount: 39.99, vs: '2612020001', note: 'DOMA FIT' });
    const d = decode(s);
    const p = d.payments[0];
    expect(p.amount).toBe(39.99);
    expect(p.variableSymbol).toBe('2612020001');
    expect(p.bankAccounts[0].iban).toBe('SK3112000000198742637541');
    expect(p.currencyCode).toBe('EUR');
  });
});
