import { describe, expect, it } from 'vitest';
import { parseInBody } from './inbodyParse';

describe('parseInBody', () => {
  it('anglický výpis InBody 270 (text z PDF)', () => {
    const text = `InBody270  ID 123  Height 168cm  Age 31  Gender Female  Test Date / Time 2026.11.20 09:15
Body Composition Analysis
Total Body Water (L) 33.1 (29.8~36.4)
Protein (kg) 8.9 (8.0~9.8)
Minerals (kg) 3.12 (2.75~3.37)
Body Fat Mass (kg) 21.5 (12.6~20.2)
Weight (kg) 66.6 (49.1~66.5)
Muscle-Fat Analysis
Weight kg 55 70 85 100 115 130 145 160 175 190 205 % 66.6
SMM Skeletal Muscle Mass kg 70 80 90 100 110 120 130 140 150 160 170 % 24.5
Body Fat Mass kg 40 60 80 100 160 220 280 340 400 460 520 % 21.5
Obesity Analysis
PBF Percent Body Fat % 8.0 13.0 18.0 23.0 28.0 33.0 38.0 43.0 48.0 53.0 58.0 32.3
InBody Score 72/100 Points
Visceral Fat Level Level 8
Basal Metabolic Rate 1366 kcal
Waist-Hip Ratio 0.89 (0.75~0.85)
ECW/TBW 0.382`;
    const { values, date } = parseInBody(text);
    expect(values).toEqual({
      weight_kg: 66.6, skeletal_muscle_kg: 24.5, fat_mass_kg: 21.5, body_fat_pct: 32.3, visceral_fat_level: 8,
      bmr_kcal: 1366, inbody_score: 72, total_body_water_l: 33.1, protein_kg: 8.9, minerals_kg: 3.12, whr: 0.89, ecw_tbw: 0.382,
    });
    expect(date).toBe('2026-11-20');
  });

  it('slovenský výpis s čiarkami a bez diakritiky z OCR', () => {
    const text = `Datum merania: 3. 12. 2026
Hmotnost 72,4 kg
Kostrova svalova hmota 31,2 kg
Telesny tuk 15,8 kg
Percento telesneho tuku 21,8 %
Uroven viscerálneho tuku 6
Bazálny metabolizmus 1 6 - 1652 kcal
InBody skóre 78 bodov`;
    const { values, date } = parseInBody(text);
    expect(values.weight_kg).toBe(72.4);
    expect(values.skeletal_muscle_kg).toBe(31.2);
    expect(values.fat_mass_kg).toBe(15.8);
    expect(values.body_fat_pct).toBe(21.8);
    expect(values.visceral_fat_level).toBe(6);
    expect(values.bmr_kcal).toBe(1652);
    expect(values.inbody_score).toBe(78);
    expect(date).toBe('2026-12-03');
  });

  it('nič nevymyslí z cudzieho textu', () => {
    expect(parseInBody('Faktúra č. 2026001, suma 49,90 €').values).toEqual({});
  });
});

describe('parseInBody – chyby OCR z fotky', () => {
  it('stratená desatinná bodka a čísla zlepené so stupnicou', () => {
    const text = `Test Date / Time 2026.11.20 09:15
Total Body Water (L) 331 (29.8~36.4
Protein (kg) 8.9 (8.0~9.8
Minerals (kg) 312 (2.75-3.3
Body Fat Mass (kg) 215 (12.6-20.
Weight (kg) 66.6 (49.166.
eight (kg) E3 o 8s 100 ns 130 us 160 17566.6
ed Skeletal Muscle Mass, " % 100 10 120 130 140 150245
PBF Percent Body Fat (%) © 13 18 23 28 El 38 43 432.3
InBody Score 72/100 Points
Visceral Fat Level Level 8
Basal Metabolic Rate 1366 kcal
Waist-Hip Ratio 0.89 (0.75-0.`;
    const { values, date } = parseInBody(text);
    expect(values).toEqual({
      weight_kg: 66.6, skeletal_muscle_kg: 24.5, fat_mass_kg: 21.5, body_fat_pct: 32.3, visceral_fat_level: 8,
      bmr_kcal: 1366, inbody_score: 72, total_body_water_l: 33.1, protein_kg: 8.9, minerals_kg: 3.12, whr: 0.89,
    });
    expect(date).toBe('2026-11-20');
  });
});

describe('parseInBody – slovenský InBody 370 z fotky (OCR, vymyslené hodnoty)', () => {
  it('dvojriadkové názvy, hodnota o riadok vyššie, skóre rozdelené OCR', () => {
    const text = `ID [Výška | Vek Pohlavie| Datum / Cas Testu 0900 000 000
| 111111-1 170cm 33 Žena 2026.02.10. 08:30
Analýza Zloženia Tela InBody Stav
Celkova 30,8
Voda Tela © (3371~40,5) 30.8 40 1 6 8 /100 Bodov
Proteín (kg) 8,2 (42,6-52,0) 41,5 zloženia tela.
Co 305 nekostný (65,3~74,9) Kontrola Hmotnosti———
Minerálne látky (kg) (3 07~3 75)
’ i Cieľová Hmotnosť 63,0 kg
Množstvo 24,1 i
Telesného Tuku (kg) (13:0~20.8) Kontrola Hmotnosti S42 kg
Kontrola Tukov - 10.5 kg
Hmotnosť (kg) 55 70 85 100 115 130 145 160 175 190 205 %
eet nt 65,6 PBF O Normálna O Lehce cez Wi Nad
Hmotnosť 70 80 9 100 110 120 130 140 150 160 170 % . . A
kostrového Svalstva NI 228 Hladina Viscerálneho Tuku ———
; | Pod 10 Nad
Telesného Tuku 2 kr sms ss on 24,1 Úroveň 11
Beztuková Hmotnosť ~~ 41,5 kg
Analvza Obezity Bazalny Metabolický Pomer 1270 kcal
= > : Pomer Obvodov PasuaBokov 0 88 ( 075~085 )
Tuku v Tele eS ——— 36,7 Obsah Mineralov v Kostiach 2,61 kg ~~ 2.53~3,09
Lean Mass „Fat Mass... Odporúčanýkalorický príjem 1760 kcal`;
    const { values, date } = parseInBody(text);
    expect(values).toEqual({
      weight_kg: 65.6, skeletal_muscle_kg: 22.8, fat_mass_kg: 24.1, body_fat_pct: 36.7, visceral_fat_level: 11,
      bmr_kcal: 1270, inbody_score: 68, total_body_water_l: 30.8, protein_kg: 8.2, minerals_kg: 3.05, whr: 0.88,
    });
    expect(date).toBe('2026-02-10');
  });
});
