/**
 * Vyčítanie hodnôt z textu výpisu InBody (z PDF alebo z fotky cez OCR).
 * Výpis má pri hodnotách aj stupnice grafov (celé čísla) a normálne rozpätia „(33.4~40.8)“ –
 * tie sa vynechajú a prednosť má číslo s desatinnou čiarkou v rozumnom rozsahu.
 */
export type InBodyKey = 'weight_kg' | 'skeletal_muscle_kg' | 'fat_mass_kg' | 'body_fat_pct' | 'visceral_fat_level' | 'bmr_kcal'
  | 'inbody_score' | 'total_body_water_l' | 'protein_kg' | 'minerals_kg' | 'whr' | 'ecw_tbw';

interface Rule { key: InBodyKey; labels: string[]; min: number; max: number; int?: boolean }

// poradie je dôležité: špecifickejšie názvy skôr (napr. „percent body fat“ pred „body fat“)
const RULES: Rule[] = [
  { key: 'ecw_tbw', labels: ['ecw/tbw', 'ecw / tbw', 'ecw ratio', 'pomer ecw'], min: 0.3, max: 0.45 },
  { key: 'whr', labels: ['waist-hip ratio', 'waist hip ratio', 'waist-hip', 'pomer obvodov', 'pomer pas', 'pomer pasu', 'whr'], min: 0.5, max: 1.4 },
  { key: 'body_fat_pct', labels: ['percent body fat', 'percento tuku v tele', 'tuku v tele', 'percento telesneho tuku', 'percento tuku', 'procento telesneho tuku', 'procento tuku', 'pbf', 'body fat %', 'body fat percentage'], min: 2, max: 70 },
  { key: 'visceral_fat_level', labels: ['visceral fat level', 'uroven', 'visceral fat', 'uroven viscer*', 'viscer*'], min: 1, max: 30, int: true },
  { key: 'skeletal_muscle_kg', labels: ['skeletal muscle mass', 'skeletal muscle', 'smm', 'kostrova svalova hmota', 'kosterni svalova hmota', 'kostroveho svalstva', 'kostrova svalovina', 'svalova hmota'], min: 8, max: 80 },
  { key: 'fat_mass_kg', labels: ['body fat mass', 'fat mass', 'mnozstvo telesneho tuku', 'telesny tuk', 'telesneho tuku', 'tukova hmota', 'mnozstvo tuku', 'hmotnost tuku'], min: 1, max: 150 },
  { key: 'total_body_water_l', labels: ['total body water', 'tbw', 'celkova voda', 'celkova telesna voda', 'voda tela', 'voda v tele'], min: 10, max: 90 },
  { key: 'bmr_kcal', labels: ['basal metabolic rate', 'bmr', 'bazalny metabolizmus', 'bazalni metabolismus', 'bazalny'], min: 700, max: 4500, int: true },
  { key: 'inbody_score', labels: ['inbody score', 'inbody skore', 'inbody body score', 'inbody stav', 'skore'], min: 20, max: 110, int: true },
  { key: 'protein_kg', labels: ['protein', 'bielkoviny', 'bilkoviny', 'proteiny'], min: 2, max: 30 },
  { key: 'minerals_kg', labels: ['minerals', 'mineralne latky', 'mineral', 'mineraly'], min: 0.8, max: 8 },
  { key: 'weight_kg', labels: ['weight', 'hmotnost', 'vaha'], min: 25, max: 300 },
];

export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[ \t]+/g, ' ')
    .replace(/(\d),(\d)/g, '$1.$2') // 65,4 → 65.4
    .replace(/\b0 (\d\d)\b/g, '0.$1'); // OCR: „0 92“ → 0.92
}

const cleanNums = (chunk: string) => chunk.replace(/\(\s*\d[^)\n]*\)?/g, ' ') // (33.4~40.8) aj useknuté „(12.6-20.“ z OCR
  .replace(/[\d.]+\s*[~–]\s*[\d.]+/g, ' ') // 33.4 ~ 40.8
  .replace(/(\d+)\s*\/\s*100\b/g, '$1 ') // 72/100 bodov
  .match(/\d+(?:\.\d+)?/g) ?? [];
/** začiatok riadku po prvé dlhšie slovo – hodnota vedľa dvojriadkového názvu býva o riadok vyššie/nižšie */
const head = (line: string) => line.split(/[a-z]{4,}/)[0];
/** predchádzajúci riadok: „Množstvo 26,5“ + „Telesného tuku“ – čísla po druhé dlhšie slovo */
const head2 = (line: string) => { const p = line.split(/([a-z]{4,})/); return p.length > 2 ? p.slice(0, 3).join('') : line; };

/** kandidáti: čísla za názvom v tom istom riadku; potom začiatok nasledujúceho a predchádzajúceho riadku */
function numbersAfter(text: string, idx: number, label: string): string[][] {
  const start = idx + label.length;
  const lineEnd = (i: number) => { const n = text.indexOf('\n', i); return n === -1 ? text.length : n; };
  const e1 = lineEnd(start);
  const next = e1 < text.length ? text.slice(e1 + 1, lineEnd(e1 + 1)) : '';
  const ls = text.lastIndexOf('\n', idx - 1);
  const prev = ls > 0 ? text.slice(text.lastIndexOf('\n', ls - 1) + 1, ls) : '';
  return [cleanNums(text.slice(start, e1)), cleanNums(head(next)), cleanNums(head2(prev))];
}

// „Cieľová hmotnosť“, „Beztuková hmotnosť“ a pod. nie sú hmotnosť tela
const NOT_BEFORE = ['cielova', 'beztukova', 'kontrola', 'target', 'lean body', 'fat free', 'idealna', 'odporucana'];

function findLabel(text: string, label: string, from = 0): number {
  // celé slovo – „tbw“ nesmie sedieť v „ecw/tbw“; „*“ na konci = stačí začiatok slova
  const prefix = label.endsWith('*');
  if (prefix) label = label.slice(0, -1);
  let i = text.indexOf(label, from);
  while (i !== -1) {
    const before = text[i - 1] ?? ' ';
    const after = text[i + label.length] ?? ' ';
    if (!/[a-z/]/.test(before) && (prefix || !/[a-z]/.test(after))) return i;
    i = text.indexOf(label, i + 1);
  }
  return -1;
}

const inRange = (n: number, r: Rule) => n >= r.min && n <= r.max;

function pickInt(toks: string[], r: Rule): number | null {
  const n = toks.map(Number).filter((x) => Number.isInteger(x) && inRange(x, r));
  return n.length ? n[0] : null;
}

/** z čísla bez desatinnej bodky (OCR ju niekedy stratí: 331 → 33,1) */
function undropped(tok: string, r: Rule): number | null {
  for (const div of [10, 100]) {
    // zlepené so stupnicou (len dlhé čísla): 150245 → 245 → 24,5
    for (let len = tok.length; len >= (tok.length >= 5 ? 2 : tok.length); len--) {
      const suf = tok.slice(tok.length - len);
      if (suf[0] === '0') continue;
      const v = Number(suf) / div;
      if (inRange(v, r)) return v;
    }
  }
  return null;
}

/** desatinné hodnoty: 1) číslo s bodkou, 2) s bodkou zlepené so stupnicou (17566.6 → 66.6),
 *  3) bez bodky: dlhé (zlepené) alebo 3-ciferné nie násobok 5 (stupnice sú okrúhle), 4) prvé číslo za názvom, ak nie je okrúhle */
function pickDecimal(toks: string[], r: Rule): number | null {
  for (const t of toks) if (t.includes('.') && !Number.isInteger(Number(t)) && inRange(Number(t), r)) return Number(t);
  for (const t of toks) {
    if (!t.includes('.')) continue;
    const [i, d] = t.split('.');
    for (let k = 1; k < i.length; k++) { const v = Number(`${i.slice(k)}.${d}`); if (i[k] !== '0' && inRange(v, r)) return v; }
  }
  for (const t of toks) if (!t.includes('.') && (t.length >= 5 || (t.length === 3 && Number(t) % 5 !== 0))) { const v = undropped(t, r); if (v != null) return v; }
  if (toks[0] && !toks[0].includes('.') && toks[0].length === 3 && Number(toks[0]) % 10 !== 0) return undropped(toks[0], r);
  return null;
}

export function parseInBody(raw: string): { values: Partial<Record<InBodyKey, number>>; date: string | null } {
  const text = normalize(raw);
  const values: Partial<Record<InBodyKey, number>> = {};
  for (const r of RULES) {
    if (values[r.key] != null) continue;
    for (const label of r.labels) {
      let pos = findLabel(text, label);
      let hit: number | null = null;
      while (pos !== -1 && hit == null) {
        const before = text.slice(Math.max(0, pos - 14), pos);
        if (!NOT_BEFORE.some((w) => before.includes(w))) {
          // celé čísla (skóre, úroveň, kcal) len z toho istého alebo nasledujúceho riadku
          for (const toks of numbersAfter(text, pos, label.replace(/\*$/, '')).slice(0, r.int ? 2 : 3)) {
            const pick = r.int ? pickInt(toks, r) : pickDecimal(toks, r);
            if (pick != null) { hit = pick; break; }
          }
        }
        pos = findLabel(text, label, pos + 1);
      }
      if (hit != null) { values[r.key] = hit; break; }
    }
  }
  if (values.inbody_score == null) { // „6 1 /100 bodov“ – OCR rozdelí číslo
    const m = text.match(/(\d \d|\d{2,3})\s*\/\s*100\s*(bod|point)/);
    const n = m ? Number(m[1].replace(' ', '')) : NaN;
    if (n >= 20 && n <= 110) values.inbody_score = n;
  }
  return { values, date: parseDate(text) };
}

function parseDate(text: string): string | null {
  const pad = (n: string) => n.padStart(2, '0');
  const ok = (y: number, m: number, d: number) => y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
  let m = text.match(/\b(20\d\d)[./-](\d{1,2})[./-](\d{1,2})\b/); // 2026.11.20
  if (m && ok(+m[1], +m[2], +m[3])) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = text.match(/\b(\d{1,2})\.\s?(\d{1,2})\.\s?(20\d\d)\b/); // 20.11.2026
  if (m && ok(+m[3], +m[2], +m[1])) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d\d)\b/); // 11/20/2026 alebo 20/11/2026
  if (m) {
    const [a, b, y] = [+m[1], +m[2], +m[3]];
    if (a > 12 && ok(y, b, a)) return `${y}-${pad(String(b))}-${pad(String(a))}`;
    if (ok(y, a, b)) return `${y}-${pad(String(a))}-${pad(String(b))}`;
  }
  return null;
}
