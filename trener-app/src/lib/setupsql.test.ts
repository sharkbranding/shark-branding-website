import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
// @ts-expect-error – .mjs skript bez typov
import { content } from '../../scripts/build-setup-sql.mjs';

it('supabase/setup.sql zodpovedá migráciám (spustite npm run build:sql)', () => {
  expect(readFileSync(new URL('../../supabase/setup.sql', import.meta.url), 'utf8')).toBe(content);
});
