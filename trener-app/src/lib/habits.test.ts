import { describe, expect, it } from 'vitest';
import { bestStreak, currentStreak, dayRatio, habitStreak, streakLabel, type Habit, type HabitLog } from './habits';

const h = (id: string, created = '2026-11-01'): Habit => ({ id, trainer_id: 't', client_id: 'c', name: id, icon: '💧', target: null, position: 0, active: true, created_at: created + 'T08:00:00Z' });
const l = (habit_id: string, day: string): HabitLog => ({ id: habit_id + day, habit_id, client_id: 'c', day });
const H = [h('voda'), h('kroky')];

describe('návyky – séria', () => {
  it('deň sa počíta, iba keď sú splnené všetky návyky', () => {
    const logs = [l('voda', '2026-12-01'), l('kroky', '2026-12-01'), l('voda', '2026-12-02')];
    expect(dayRatio(H, logs, '2026-12-01')).toBe(1);
    expect(dayRatio(H, logs, '2026-12-02')).toBe(0.5);
  });
  it('nedokončený dnešok sériu neprerušuje', () => {
    const logs = ['2026-11-29', '2026-11-30', '2026-12-01'].flatMap((d) => [l('voda', d), l('kroky', d)]);
    expect(currentStreak(H, logs, '2026-12-02')).toBe(3);
    expect(currentStreak(H, [...logs, l('voda', '2026-12-02'), l('kroky', '2026-12-02')], '2026-12-02')).toBe(4);
    expect(currentStreak(H, logs, '2026-12-03')).toBe(0);
  });
  it('nový návyk sa nepočíta spätne a najlepšia séria', () => {
    const H2 = [...H, h('spanok', '2026-12-01')];
    const logs = ['2026-11-27', '2026-11-28', '2026-11-30'].flatMap((d) => [l('voda', d), l('kroky', d)]);
    expect(dayRatio(H2, logs, '2026-11-30')).toBe(1);
    expect(bestStreak(H2, logs, '2026-12-02')).toBe(2);
    expect(habitStreak('voda', logs, '2026-12-01')).toBe(1);
  });
  it('slovenské tvary', () => {
    expect(streakLabel(1)).toBe('1 deň po sebe');
    expect(streakLabel(3)).toBe('3 dni po sebe');
    expect(streakLabel(14)).toBe('14 dní po sebe');
  });
});
