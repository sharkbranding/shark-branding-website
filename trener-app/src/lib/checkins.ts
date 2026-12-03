/** Termíny check-inov podľa nastavenia klienta (deň v týždni + frekvencia v týždňoch). */
import { addDays, diffDays, weekdayOf } from './dates';
import type { Checkin, Client } from './types';

type Settings = Pick<Client, 'checkin_weekday' | 'checkin_every_weeks' | 'checkin_start'>;

/** prvý termín: najbližší zvolený deň v týždni od začiatku (vrátane) */
export function firstDue(s: Settings): string {
  const offset = (s.checkin_weekday - weekdayOf(s.checkin_start) + 7) % 7;
  return addDays(s.checkin_start, offset);
}

export const isIrregular = (s: Pick<Settings, 'checkin_every_weeks'>) => !s.checkin_every_weeks;

/** posledný termín, ktorý už nastal (<= dnes), alebo null */
export function currentDue(s: Settings, todayIso: string): string | null {
  if (isIrregular(s)) return null;
  const first = firstDue(s);
  if (todayIso < first) return null;
  const step = 7 * Math.max(1, s.checkin_every_weeks);
  const n = Math.floor(diffDays(todayIso, first) / step);
  return addDays(first, n * step);
}

export function nextDue(s: Settings, todayIso: string): string | null {
  if (isIrregular(s)) return null;
  const first = firstDue(s);
  if (todayIso <= first) return first;
  const cur = currentDue(s, todayIso)!;
  return cur === todayIso ? cur : addDays(cur, 7 * Math.max(1, s.checkin_every_weeks));
}

export interface CheckinState {
  due: string | null;           // aktuálny termín
  submitted: Checkin | null;    // check-in odoslaný k aktuálnemu termínu
  daysLate: number;             // koľko dní po termíne bez odoslania
  next: string | null;          // najbližší termín (null = nepravidelne)
}

/** Stav check-inu k dnešku. Check-in sa páruje s termínom podľa period_date. */
export function checkinState(s: Settings, checkins: Pick<Checkin, 'period_date'>[], todayIso: string): CheckinState {
  const due = currentDue(s, todayIso);
  const submitted = (due ? checkins.find((c) => c.period_date === due) : null) as Checkin | null;
  return {
    due,
    submitted: submitted ?? null,
    daysLate: due && !submitted ? diffDays(todayIso, due) : 0,
    next: nextDue(s, todayIso),
  };
}
