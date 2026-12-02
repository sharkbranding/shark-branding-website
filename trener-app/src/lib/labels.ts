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

/** Otázky vstupného dotazníka */
export const INTAKE_QUESTIONS = [
  { key: 'goal', label: 'Aký je tvoj hlavný cieľ?' },
  { key: 'experience', label: 'Aké máš skúsenosti s cvičením?' },
  { key: 'availability', label: 'Koľkokrát týždenne a kedy môžeš cvičiť?' },
  { key: 'equipment', label: 'Aké vybavenie máš k dispozícii?' },
  { key: 'limitations', label: 'Máš zranenia, bolesti alebo pohybové obmedzenia?' },
  { key: 'food_preferences', label: 'Stravovacie preferencie (čo ješ rád/rada, čo nejete)' },
  { key: 'allergies', label: 'Alergie (oddeľ čiarkou)' },
  { key: 'intolerances', label: 'Intolerancie (oddeľ čiarkou)' },
  { key: 'sleep', label: 'Koľko priemerne spíš?' },
  { key: 'job', label: 'Aké je tvoje zamestnanie / denná aktivita?' },
] as const;

export const MUSCLE_GROUPS = ['nohy', 'zadok', 'zadná strana stehien', 'lýtka', 'hrudník', 'chrbát', 'ramená', 'biceps', 'triceps', 'stred tela', 'celé telo', 'kardio', 'iné'];
export const EQUIPMENT = ['veľká činka', 'jednoručka', 'jednoručky', 'EZ činka', 'kettlebell', 'kladka', 'stroj', 'hrazda', 'gumový expander', 'trenažér', 'bežecký pás', 'vlastná váha'];
export const ALLERGENS = ['lepok', 'mlieko', 'vajcia', 'orechy', 'arašidy', 'sója', 'ryby', 'kôrovce', 'mäkkýše', 'zeler', 'horčica', 'sezam', 'siričitany', 'vlčí bôb'];
