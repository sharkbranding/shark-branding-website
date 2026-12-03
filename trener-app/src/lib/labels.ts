export const STATUS_LABEL = { active: 'Aktívny', paused: 'Pozastavený', archived: 'Archivovaný' } as const;
export const COOP_LABEL = { personal: 'Osobné tréningy', online: 'Online koučing', hybrid: 'Kombinovaná' } as const;
export const PLAN_STATUS_LABEL = { draft: 'Koncept', published: 'Zverejnený', archived: 'Archivovaný' } as const;
export const APPT_KIND_LABEL = { personal: 'Osobný tréning', online: 'Online konzultácia', progress: 'Kontrola pokroku' } as const;
export const APPT_STATUS_LABEL = {
  scheduled: 'Naplánovaný', completed: 'Absolvovaný', cancelled: 'Zrušený', rescheduled: 'Presunutý', no_show: 'Neúčasť',
} as const;
export const PAY_STATUS_LABEL = { unpaid: 'Neuhradená', paid: 'Uhradená', cancelled: 'Stornovaná' } as const;
export const GROUP_LABEL = { single: 'Samostatne', superset: 'Superséria', circuit: 'Okruh' } as const;
export const STATE_LABEL = { raw: 'surové', cooked: 'pripravené' } as const;
export const DAY_TYPE_LABEL = { training: 'Tréningový deň', rest: 'Voľný deň' } as const;
export const REMINDER_LABEL = { appointment: 'Pripomienka termínu', checkin: 'Pripomienka check-inu', renewal: 'Obnova spolupráce' } as const;

export const MODULES = [
  { key: 'mod_training', label: 'Tréningy' },
  { key: 'mod_nutrition', label: 'Jedálniček' },
  { key: 'mod_checkins', label: 'Check-iny' },
  { key: 'mod_calendar', label: 'Termíny' },
  { key: 'mod_messages', label: 'Správy' },
  { key: 'mod_progress', label: 'Pokrok' },
] as const;

export const CHECKIN_METRICS = [
  { key: 'weight', label: 'Hmotnosť' },
  { key: 'measurements', label: 'Obvody' },
  { key: 'photos', label: 'Fotografie' },
  { key: 'workouts', label: 'Splnené tréningy' },
  { key: 'diet', label: 'Dodržiavanie jedálnička' },
  { key: 'energy', label: 'Energia' },
  { key: 'hunger', label: 'Hlad' },
  { key: 'sleep', label: 'Spánok' },
  { key: 'stress', label: 'Stres' },
  { key: 'recovery', label: 'Regenerácia' },
] as const;

export const MEASUREMENTS = [
  { key: 'waist_cm', label: 'Pás' },
  { key: 'hips_cm', label: 'Boky' },
  { key: 'chest_cm', label: 'Hrudník' },
  { key: 'arm_cm', label: 'Paža' },
  { key: 'thigh_cm', label: 'Stehno' },
] as const;

export const SCALES = [
  { key: 'diet_adherence', metric: 'diet', label: 'Dodržiavanie jedálnička', hint: '1 = vôbec, 10 = úplne' },
  { key: 'energy', metric: 'energy', label: 'Energia', hint: '1 = žiadna, 10 = výborná' },
  { key: 'hunger', metric: 'hunger', label: 'Hlad', hint: '1 = žiadny, 10 = stále hladný/á' },
  { key: 'sleep', metric: 'sleep', label: 'Spánok', hint: '1 = zlý, 10 = výborný' },
  { key: 'stress', metric: 'stress', label: 'Stres', hint: '1 = žiadny, 10 = veľmi vysoký' },
  { key: 'recovery', metric: 'recovery', label: 'Regenerácia', hint: '1 = zlá, 10 = výborná' },
] as const;

/** Otázky vstupného dotazníka (dotazník trénera Maria) */
export interface IntakeQuestion { key: string; label: string; section: string; hint?: string; rows?: number; number?: { unit: string; min: number; max: number } }
export const INTAKE_QUESTIONS: IntakeQuestion[] = [
  { key: 'height', section: 'Telesné parametre', label: 'Výška', number: { unit: 'cm', min: 120, max: 230 } },
  { key: 'weight', section: 'Telesné parametre', label: 'Váha', number: { unit: 'kg', min: 30, max: 300 } },
  { key: 'age', section: 'Telesné parametre', label: 'Vek', number: { unit: 'rokov', min: 12, max: 100 } },
  { key: 'meal_prep', section: 'Strava', label: '1. Vieš si pripravovať každé jedlo sám/a a dopredu?', rows: 2 },
  { key: 'typical_day', section: 'Strava', label: '2. Načrtni mi tvoj bežný deň, čo sa týka stravy (konkrétne jedlá, približná gramáž, čas..)', rows: 6,
    hint: 'napr. 7:00 – 2 vajcia, 60 g chleba · 12:00 – 150 g kuracieho, 80 g ryže · 16:00 – jogurt · 19:00 – …' },
  { key: 'goal', section: 'Strava', label: '3. Konkrétny cieľ? (schudnúť x kg za x týždňov, alebo pribrať x kg za x týždňov..)', rows: 2 },
  { key: 'supplements', section: 'Strava', label: '4. Doterajšie skúsenosti s doplnkami výživy?', rows: 2 },
  { key: 'meat_dairy_bread', section: 'Strava', label: '5. Zaradenie mäsa, mliečnych výrobkov a pečiva do jedálnička - ako často preferuješ?', rows: 3 },
  { key: 'avoid_foods', section: 'Strava', label: '6. Všetky jedlá a potraviny, ktoré nevyhovujú (alergie, intolerancie, z dôvodu nechuti, iné dôvody)', rows: 3 },
  { key: 'work_recovery', section: 'Strava', label: '7. Práca, zázemie, regenerácia - informácie o pracovnom čase, spánku, vstávaní, príprave jedál', rows: 4 },
  { key: 'favorite_foods', section: 'Strava', label: '8. Obľúbené jedlá - všetko čo máš rád/a, a chceš aby sa nachádzalo v jedálničku (rozpíš čo konkrétne, ako často, aká veľká porcia..)', rows: 5 },
];
/** staršie otázky (odpovede klientov, ktorí vyplnili pôvodný dotazník) */
export const INTAKE_LEGACY: Record<string, string> = {
  goal: 'Aký je tvoj hlavný cieľ?', experience: 'Aké máš skúsenosti s cvičením?', availability: 'Koľkokrát týždenne a kedy môžeš cvičiť?',
  equipment: 'Aké vybavenie máš k dispozícii?', limitations: 'Máš zranenia, bolesti alebo pohybové obmedzenia?',
  food_preferences: 'Stravovacie preferencie', allergies: 'Alergie', intolerances: 'Intolerancie', sleep: 'Koľko priemerne spíš?', job: 'Zamestnanie / denná aktivita',
};

export const MUSCLE_GROUPS = ['nohy', 'zadok', 'zadná strana stehien', 'lýtka', 'hrudník', 'chrbát', 'ramená', 'biceps', 'triceps', 'stred tela', 'celé telo', 'kardio', 'iné'];
export const EQUIPMENT = ['veľká činka', 'jednoručka', 'jednoručky', 'EZ činka', 'kettlebell', 'kladka', 'stroj', 'hrazda', 'gumový expander', 'trenažér', 'bežecký pás', 'vlastná váha'];
export const ALLERGENS = ['lepok', 'mlieko', 'vajcia', 'orechy', 'arašidy', 'sója', 'ryby', 'kôrovce', 'mäkkýše', 'zeler', 'horčica', 'sezam', 'siričitany', 'vlčí bôb'];
