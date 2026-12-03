import { describe, expect, it } from 'vitest';
import { checkinState, currentDue, firstDue, nextDue } from './checkins';
import { currentPlanWeek, groupExercises, missedInRow, planEndsWithin, prescriptionText } from './training';
import { addDays, mondayOf, weekdayOf } from './dates';

describe('dátumy', () => {
  it('pondelok = 0', () => {
    expect(weekdayOf('2026-11-30')).toBe(0);
    expect(weekdayOf('2026-12-06')).toBe(6);
    expect(mondayOf('2026-12-03')).toBe('2026-11-30');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
});

describe('check-iny', () => {
  const s = { checkin_weekday: 6, checkin_every_weeks: 1, checkin_start: '2026-11-10' }; // nedeľa, týždenne
  it('vypočíta termíny', () => {
    expect(firstDue(s)).toBe('2026-11-15');
    expect(currentDue(s, '2026-11-14')).toBeNull();
    expect(currentDue(s, '2026-11-22')).toBe('2026-11-22');
    expect(currentDue(s, '2026-11-25')).toBe('2026-11-22');
    expect(nextDue(s, '2026-11-25')).toBe('2026-11-29');
    expect(currentDue({ ...s, checkin_every_weeks: 2 }, '2026-11-25')).toBe('2026-11-15');
  });
  it('nepravidelný check-in nikdy nie je oneskorený', () => {
    const st = checkinState({ ...s, checkin_every_weeks: 0 }, [], '2026-11-24');
    expect(st).toEqual({ due: null, submitted: null, daysLate: 0, next: null });
  });
  it('oneskorený a odoslaný check-in', () => {
    expect(checkinState(s, [], '2026-11-24').daysLate).toBe(2);
    const st = checkinState(s, [{ period_date: '2026-11-22' }], '2026-11-24');
    expect(st.daysLate).toBe(0);
    expect(st.submitted).not.toBeNull();
  });
});

describe('tréningy a upozornenia', () => {
  it('počíta vynechané tréningy za sebou', () => {
    const w = [
      { id: 'a', scheduled_date: '2026-11-23' }, { id: 'b', scheduled_date: '2026-11-25' },
      { id: 'c', scheduled_date: '2026-11-27' }, { id: 'd', scheduled_date: '2026-12-02' },
    ];
    expect(missedInRow(w, new Set(['a']), '2026-12-01')).toBe(2);
    expect(missedInRow(w, new Set(['c']), '2026-12-01')).toBe(0);
    expect(missedInRow(w, new Set(), '2026-12-01')).toBe(3);
  });
  it('koniec plánu a aktuálny týždeň', () => {
    const p = { start_date: '2026-11-09', weeks: 4 }; // koniec 2026-12-06
    expect(planEndsWithin(p, '2026-12-01', 7)).toBe(5);
    expect(planEndsWithin(p, '2026-11-20', 7)).toBeNull();
    expect(currentPlanWeek(p, '2026-12-01')).toBe(4);
    expect(currentPlanWeek(p, '2026-12-07')).toBeNull();
  });
  it('zoskupí supersérie a okruhy', () => {
    const b = groupExercises([
      { position: 0, group_key: null, group_type: 'single' as const },
      { position: 1, group_key: 'A', group_type: 'superset' as const },
      { position: 2, group_key: 'A', group_type: 'superset' as const },
      { position: 3, group_key: 'B', group_type: 'circuit' as const },
    ]);
    expect(b.map((x) => x.items.length)).toEqual([1, 2, 1]);
  });
  it('text zadania', () => {
    expect(prescriptionText({ sets: 4, reps: '5', load_kg: 80, load_note: null, rest_sec: 180, tempo: '3-1-1-0', rpe: null, rir: 2 }))
      .toBe('4 × 5 · 80 kg · RIR 2 · tempo 3-1-1-0 · pauza 3:00 min');
    expect(prescriptionText({ sets: 3, reps: '10', load_kg: 20, load_note: null, rest_sec: 90, tempo: null, rpe: null, rir: null,
      set_details: [{ reps: '10', load: 20 }, { reps: '10', load: 20 }, { reps: '8', load: 22.5 }] }))
      .toBe('3 série: 20 kg × 10 · 20 kg × 10 · 22,5 kg × 8 · pauza 1:30 min');
  });
});
