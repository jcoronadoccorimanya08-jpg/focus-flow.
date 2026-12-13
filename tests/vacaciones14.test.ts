import { describe, expect, it } from 'vitest';
import { ACTIVITIES, activityDef, PICKABLE } from '../src/lib/config';
import { defaultSettings } from '../src/lib/config';
import { actTarget, extraCapped, extraMs, freshTimer, hasExtra } from '../src/lib/engine';
import { sanitizeSettings, sanitizeTimer } from '../src/lib/sanitize';

const s = defaultSettings('2026-11-01', '2026-11-01T12:00:00Z');

describe('Focus Flow 1.4: plan de vacaciones', () => {
  it('lectura 15 min y ejercicio 30 min, también si ya tenías otras metas (una sola vez)', () => {
    expect(actTarget(s, 'lectura', false)).toBe(15);
    expect(actTarget(s, 'ejercicio', false)).toBe(30);
    const old = sanitizeSettings({ actGoals: { lectura: { good: 30, bad: 15 }, ejercicio: { good: 60, bad: 20 }, meditar: { good: 12, bad: 8 } } });
    expect(old.actGoals).toEqual({ lectura: { good: 15, bad: 10 }, ejercicio: { good: 30, bad: 15 }, meditar: { good: 12, bad: 8 } });
    expect(old.goals14).toBe(true);
    // Después, si las cambias, se respetan.
    const mine = sanitizeSettings({ ...old, actGoals: { ...old.actGoals, lectura: { good: 20, bad: 10 } } });
    expect(actTarget(mine, 'lectura', false)).toBe(20);
  });

  it('sin Anki para elegir (sus sesiones viejas se siguen entendiendo)', () => {
    expect(PICKABLE.map((a) => a.id)).not.toContain('anki');
    expect(ACTIVITIES.map((a) => a.id)).toContain('anki');
    expect(activityDef('anki').label).toBe('Anki');
  });

  it('el tiempo extra se suma en lectura y ejercicio, no en meditar ni en la siesta', () => {
    expect(['lectura', 'ejercicio', 'meditar', 'siesta', 'estudio'].map((a) => hasExtra({ act: a as never }))).toEqual([true, true, false, false, false]);
    const t = { ...freshTimer(s, 'work', 0, { act: 'lectura' }, 15), runningSince: 0 };
    expect(extraMs(t, 10 * 60_000)).toBe(0);
    expect(extraMs(t, 22 * 60_000)).toBe(7 * 60_000);
    expect(extraCapped(t, 239 * 60_000)).toBe(false);
    expect(extraCapped(t, 240 * 60_000)).toBe(true);
  });

  it('el momento en que llegaste a la meta sobrevive a recargar la página', () => {
    const t = sanitizeTimer({ mode: 'work', durationMs: 900_000, elapsedMs: 0, runningSince: 1000, cycle: 0, strict: false, autoChain: 0, act: 'ejercicio', overAt: 901_000 }, s);
    expect(t).toMatchObject({ act: 'ejercicio', overAt: 901_000 });
  });
});