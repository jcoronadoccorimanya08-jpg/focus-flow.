import { describe, expect, it } from 'vitest';
import { keepNewFields } from '../src/lib/compat';
import { defaultSettings } from '../src/lib/config';
import { actGoal, actMinutesOn, actTarget, afterFinish, clockText, counted, doneSessionsOn, freshTimer, goalOn, isStudy, minutesOn, napsOn, streak } from '../src/lib/engine';
import { sanitizeSessions, sanitizeSettings, sanitizeState, sanitizeTimer } from '../src/lib/sanitize';
import type { AppState, Session } from '../src/lib/types';
import { daysShare } from '../src/lib/widget';

const lp = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00-04:00`).toISOString();
let n = 0;
const ses = (date: string, minutes: number, extra: Partial<Session> = {}): Session => ({ id: `a${++n}`, date, start: lp(date, '10:00'), minutes, planned: minutes, ...extra });

function st(sessions: Session[] = [], extra: Partial<AppState['settings']> = {}): AppState {
  return { schema: 1, settings: { ...defaultSettings('2026-11-01', '2026-11-01T12:00:00Z'), work: 25, dailyGoal: 4, ...extra }, subjects: [{ id: 'ana', name: 'Anatomía', color: 1 }], sessions };
}

describe('el reloj con horas', () => {
  it('desde la hora muestra segundos (1:22:05), así no parece congelado', () => {
    expect(clockText(25 * 60_000)).toBe('25:00');
    expect(clockText(59 * 60_000 + 59_000)).toBe('59:59');
    expect(clockText(3_600_000)).toBe('1:00:00');
    expect(clockText((60 + 22) * 60_000 + 5_000)).toBe('1:22:05');
  });
});

describe('actividades', () => {
  it('solo el estudio de la U hace crecer el arbolito: estudio, Anki y lectura con materia', () => {
    const s = st([
      ses('2026-11-10', 25, { act: 'estudio' }),
      ses('2026-11-10', 20, { act: 'anki' }),
      ses('2026-11-10', 15, { act: 'lectura', subjectId: 'ana' }),
      ses('2026-11-10', 30, { act: 'lectura' }),
      ses('2026-11-10', 60, { act: 'ejercicio' }),
      ses('2026-11-10', 15, { act: 'meditar' }),
      ses('2026-11-10', 20, { act: 'siesta', start: lp('2026-11-10', '14:10') }),
      ses('2026-11-10', 25),
    ]);
    expect(minutesOn(s, '2026-11-10')).toBe(85);
    expect(doneSessionsOn(s, '2026-11-10')).toBe(4);
    expect(isStudy(ses('2026-11-10', 1, { act: 'lectura' }))).toBe(false);
    expect(counted(ses('2026-11-10', 60, { act: 'ejercicio' }))).toBe(0);
    expect(actMinutesOn(s, '2026-11-10', 'lectura', 'libre')).toBe(30);
    expect(actMinutesOn(s, '2026-11-10', 'lectura', 'u')).toBe(15);
    expect(actMinutesOn(s, '2026-11-10', 'estudio')).toBe(50);
    expect(napsOn(s, '2026-11-10')).toEqual([{ at: '14:10', min: 20 }]);
  });

  it('metas de día bueno y de día malo (y las tuyas si las cambias)', () => {
    const s = st();
    // 1.4 (plan de vacaciones): lectura 15 min y ejercicio 30 min.
    expect(actTarget(s.settings, 'lectura', false)).toBe(15);
    expect(actTarget(s.settings, 'lectura', true)).toBe(10);
    expect(actTarget(s.settings, 'ejercicio', false)).toBe(30);
    expect(actTarget(s.settings, 'ejercicio', true)).toBe(15);
    expect(actTarget(s.settings, 'estudio', false)).toBe(100);
    expect(actTarget(s.settings, 'estudio', true)).toBe(25);
    const mine = st([], { actGoals: { ejercicio: { good: 45, bad: 20 } } });
    expect(actGoal(mine.settings, 'ejercicio')).toEqual({ good: 45, bad: 20 });
    expect(actTarget(mine.settings, 'ejercicio', false)).toBe(45);
  });

  it('un día malo baja la meta de estudio a un bloque y la racha sigue', () => {
    const s = st([ses('2026-11-08', 100), ses('2026-11-09', 25), ses('2026-11-10', 100)], { badDays: ['2026-11-09'] });
    expect(goalOn(s, '2026-11-09')).toBe(25);
    expect(goalOn(s, '2026-11-10')).toBe(100);
    expect(streak(s, '2026-11-10')).toBe(3);
    expect(streak(st(s.sessions), '2026-11-10')).toBe(1);
  });

  it('una actividad es una cuenta regresiva con su meta, sin pausas ni modo estricto', () => {
    const s = { ...st().settings, strict: true };
    const t = freshTimer(s, 'work', 2, { act: 'lectura', subjectId: 'ana' }, 15);
    expect(t).toMatchObject({ mode: 'work', durationMs: 15 * 60_000, strict: false, act: 'lectura', subjectId: 'ana', cycle: 2 });
    expect(freshTimer(s, 'work', 0, { act: 'ejercicio', subjectId: 'ana' }, 60).subjectId).toBeUndefined();
    expect(afterFinish(t, s)).toEqual({ mode: 'work', cycle: 2 });
    expect(afterFinish(freshTimer(s, 'work', 0), s)).toEqual({ mode: 'short', cycle: 1 });
  });
});

describe('para Val Q (solo números)', () => {
  it('manda los minutos de estudio aparte de cada actividad y las siestas', () => {
    const s = st([
      ses('2026-11-10', 50, { act: 'estudio' }),
      ses('2026-11-10', 20, { act: 'anki' }),
      ses('2026-11-10', 30, { act: 'lectura' }),
      ses('2026-11-10', 20, { act: 'lectura', subjectId: 'ana' }),
      ses('2026-11-10', 45, { act: 'ejercicio' }),
      ses('2026-11-10', 10, { act: 'meditar' }),
      ses('2026-11-10', 20, { act: 'siesta', start: lp('2026-11-10', '14:05') }),
      ses('2026-11-09', 25, { act: 'estudio', withered: true }),
    ]);
    const share = daysShare(s, '2026-11-10');
    expect(share.days['2026-11-10']).toEqual({ m: 50, meta: false, a: { lec: 30, lecU: 20, gym: 45, med: 10, anki: 20 }, nap: [{ at: '14:05', min: 20 }] });
    expect(share.days['2026-11-09']).toBeUndefined();
    const json = JSON.stringify(share);
    expect(json).not.toContain('Anatomía');
    expect(json).not.toContain('ana');
  });
  it('la meta del día malo también cuenta para «meta»', () => {
    const s = st([ses('2026-11-10', 25, { act: 'estudio' })], { badDays: ['2026-11-10'] });
    expect(daysShare(s, '2026-11-10').days['2026-11-10']).toEqual({ m: 25, meta: true });
  });
});

describe('guardar y sincronizar', () => {
  it('valida la actividad, los días malos y las metas', () => {
    const [a, b] = sanitizeSessions([
      { id: 'x', date: '2026-11-10', start: lp('2026-11-10', '10:00'), minutes: 30, planned: 30, act: 'lectura' },
      { id: 'y', date: '2026-11-10', start: lp('2026-11-10', '11:00'), minutes: 30, planned: 30, act: 'fiesta' },
    ]);
    expect(a!.act).toBe('lectura');
    expect(b!.act).toBeUndefined();
    const set = sanitizeSettings({ goals14: true, badDays: ['2026-11-10', 'mal', '2026-11-10'], actGoals: { lectura: { good: 30, bad: 50 }, estudio: { good: 1, bad: 1 }, nada: 3 }, restSec: 5 });
    expect(set.badDays).toEqual(['2026-11-10']);
    expect(set.actGoals).toEqual({ lectura: { good: 30, bad: 30 } });
    expect(set.restSec).toBe(15);
    expect(sanitizeSettings({ badDays: [] }).badDays).toEqual([]);
    expect(sanitizeSettings({}).badDays).toBeUndefined();
    const t = sanitizeTimer({ mode: 'flow', durationMs: 900_000, elapsedMs: 0, runningSince: null, cycle: 0, strict: true, autoChain: 0, act: 'meditar' }, set);
    expect(t).toMatchObject({ mode: 'work', strict: false, act: 'meditar' });
  });

  it('si llega desde una versión vieja (sin actividad), la recupera de lo que había aquí', () => {
    const local = st([ses('2026-11-10', 45, { id: 'g1', act: 'ejercicio' }), ses('2026-11-10', 25, { id: 'e1', act: 'estudio' })], { badDays: ['2026-11-10'], restSec: 60 });
    // La versión 1.2 no conoce «act», «badDays» ni «restSec»: al pasar por ella se pierden.
    const old = sanitizeState(JSON.parse(JSON.stringify({ ...local, sessions: local.sessions.map(({ act: _a, ...x }) => x), settings: { ...local.settings, badDays: undefined, restSec: undefined } })))!;
    old.sessions.push(ses('2026-11-11', 25, { id: 'n1' }));
    const fixed = keepNewFields(old, local);
    expect(fixed.sessions.find((x) => x.id === 'g1')!.act).toBe('ejercicio');
    expect(fixed.sessions.find((x) => x.id === 'e1')!.act).toBe('estudio');
    expect(fixed.sessions.find((x) => x.id === 'n1')!.act).toBeUndefined();
    expect(fixed.settings.badDays).toEqual(['2026-11-10']);
    expect(fixed.settings.restSec).toBe(60);
    expect(minutesOn(fixed, '2026-11-10')).toBe(25);
    // Si lo que llega ya trae lo nuevo, no se toca.
    const fresh = { ...local, sessions: [ses('2026-11-10', 30, { id: 'g1', act: 'lectura' })] };
    expect(keepNewFields(fresh, local).sessions[0]!.act).toBe('lectura');
    expect(keepNewFields(fresh, local)).toBe(fresh);
  });
});
