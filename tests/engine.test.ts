import { describe, expect, it } from 'vitest';
import { afterFinish, bestStreak, byHour, bySubject, byWeekday, freshTimer, goalMinutes, heatmap, hm, minutesOn, remainingMs, streak, totals, treeOf, weekCompare } from '../src/lib/engine';
import { defaultSettings } from '../src/lib/config';
import type { AppState, Session } from '../src/lib/types';

const lp = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00-04:00`).toISOString();
let n = 0;
const ses = (date: string, minutes: number, extra: Partial<Session> = {}): Session => ({ id: `s${++n}`, date, start: lp(date, '10:00'), minutes, planned: minutes, ...extra });

function st(sessions: Session[] = []): AppState {
  return { schema: 1, settings: { ...defaultSettings('2026-11-01', '2026-11-01T12:00:00Z'), work: 25, dailyGoal: 4 }, subjects: [{ id: 'ana', name: 'Anatomía', color: 1 }], sessions };
}

describe('el arbolito', () => {
  it('crece por etapas: 25 tronco, 50 ramas, 60 hojas, 2 h flores, 3 h frutos', () => {
    expect(treeOf(0).stage).toBe(0);
    expect(treeOf(24).stage).toBe(0);
    expect(treeOf(25).label).toBe('Brota el tronco');
    expect(treeOf(50).stage).toBe(2);
    expect(treeOf(60).stage).toBe(3);
    expect(treeOf(120).label).toBe('Florece');
    expect(treeOf(200)).toMatchObject({ stage: 5, label: 'Da frutos', next: null, growth: 1 });
    expect(treeOf(30).next).toEqual({ label: 'Salen las ramas', inMinutes: 20 });
  });
  it('una sesión seca no hace crecer', () => {
    const s = st([ses('2026-11-10', 25), ses('2026-11-10', 25, { withered: true })]);
    expect(minutesOn(s, '2026-11-10')).toBe(25);
  });
});

describe('racha y estadísticas', () => {
  it('cuenta días seguidos con la meta; hoy sin cumplir no corta', () => {
    const s = st([ses('2026-11-08', 100), ses('2026-11-09', 100), ses('2026-11-10', 30)]);
    expect(goalMinutes(s.settings)).toBe(100);
    expect(streak(s, '2026-11-10')).toBe(2);
    expect(streak(s, '2026-11-11')).toBe(0);
    expect(bestStreak(s, '2026-11-11')).toBe(2);
  });
  it('totales, promedio, mejor día y % de días con meta', () => {
    const s = st([ses('2026-11-09', 100, { done: true, topic: 'Huesos' }), ses('2026-11-10', 50), ses('2026-11-10', 25, { withered: true })]);
    const t = totals(s, '2026-11-09', '2026-11-11');
    expect(t).toMatchObject({ minutes: 150, sessions: 2, days: 3, activeDays: 2, goalDays: 1, goalPct: 33, avgPerDay: 50, avgPerActiveDay: 75, topicsDone: 1, withered: 1 });
    expect(t.best).toEqual({ date: '2026-11-09', minutes: 100 });
  });
  it('compara con la semana pasada al mismo día', () => {
    // 2026-11-11 es miércoles: lunes 9 a miércoles 11 contra lunes 2 a miércoles 4.
    const s = st([ses('2026-11-02', 60), ses('2026-11-05', 500), ses('2026-11-10', 90)]);
    expect(weekCompare(s, '2026-11-11')).toEqual({ now: 90, before: 60, pct: 50 });
  });
  it('calor por semanas completas, nivel 4 = meta', () => {
    const cells = heatmap(st([ses('2026-11-10', 100), ses('2026-11-11', 40)]), '2026-11-11', 2);
    expect(cells).toHaveLength(14);
    expect(cells[0]!.date).toBe('2026-11-02');
    expect(cells.find((c) => c.date === '2026-11-10')!.level).toBe(4);
    expect(cells.find((c) => c.date === '2026-11-11')!.level).toBe(2);
    expect(cells.find((c) => c.date === '2026-11-15')!.future).toBe(true);
  });
  it('por día de la semana, por hora y por materia', () => {
    const s = st([ses('2026-11-09', 60, { start: lp('2026-11-09', '20:30'), subjectId: 'ana' }), ses('2026-11-10', 30)]);
    const wd = byWeekday(s, '2026-11-09', '2026-11-15');
    expect(wd[0]).toBe(60);
    expect(wd[1]).toBe(30);
    const h = byHour(s, '2026-11-09', '2026-11-09');
    expect(h[20]).toBe(30);
    expect(h[21]).toBe(30);
    expect(bySubject(s, '2026-11-01', '2026-11-30')).toEqual([
      { id: 'ana', name: 'Anatomía', color: 1, minutes: 60, pct: 67 },
      { id: null, name: 'Sin materia', color: 0, minutes: 30, pct: 33 },
    ]);
  });
  it('escribe horas cortas', () => {
    expect(hm(45)).toBe('45 min');
    expect(hm(60)).toBe('1 h');
    expect(hm(85)).toBe('1 h 25 min');
  });
});

describe('el reloj', () => {
  it('trabajo → pausa corta; a la cuarta → pausa larga; después vuelve a 0', () => {
    const s = { ...st().settings, untilLong: 4 };
    let t = freshTimer(s, 'work', 0);
    expect(afterFinish(t, s)).toEqual({ mode: 'short', cycle: 1 });
    t = { ...t, cycle: 3 };
    expect(afterFinish(t, s)).toEqual({ mode: 'long', cycle: 4 });
    expect(afterFinish({ ...t, mode: 'long', cycle: 4 }, s)).toEqual({ mode: 'work', cycle: 0 });
    expect(afterFinish({ ...t, mode: 'short', cycle: 2 }, s)).toEqual({ mode: 'work', cycle: 2 });
  });
  it('lo que falta se calcula con la hora, aunque la pantalla se haya dormido', () => {
    const s = st().settings;
    const t = { ...freshTimer(s, 'work', 0), runningSince: 1_000_000, elapsedMs: 60_000 };
    expect(remainingMs(t, 1_000_000 + 4 * 60_000)).toBe(20 * 60_000);
    expect(remainingMs(t, 1_000_000 + 99 * 60_000)).toBe(0);
  });
});

import { examStatus, flowCheckDue, FLOW_CHECK_MS, reviewDue, reviewsDue } from '../src/lib/engine';

describe('modo Flow, repasos y examen', () => {
  it('Flow pregunta cada 50 min', () => {
    const s = st().settings;
    const t = { ...freshTimer(s, 'flow', 0), runningSince: 0, elapsedMs: 0 };
    expect(flowCheckDue(t, FLOW_CHECK_MS - 1)).toBe(false);
    expect(flowCheckDue(t, FLOW_CHECK_MS)).toBe(true);
    expect(flowCheckDue({ ...t, flowChecks: 1 }, FLOW_CHECK_MS + 1000)).toBe(false);
    expect(afterFinish({ ...t }, s)).toEqual({ mode: 'flow', cycle: 0 });
  });
  it('repasos a los 1, 3, 7 y 15 días', () => {
    const r = { id: 'r', topic: 'Krebs', learnedOn: '2026-11-10', done: 0 };
    expect(reviewDue(r)).toBe('2026-11-11');
    expect(reviewDue({ ...r, done: 1 })).toBe('2026-11-13');
    expect(reviewDue({ ...r, done: 2 })).toBe('2026-11-17');
    expect(reviewDue({ ...r, done: 3 })).toBe('2026-11-25');
    expect(reviewDue({ ...r, done: 4 })).toBeNull();
    const s = { ...st(), reviews: [r, { ...r, id: 'b', learnedOn: '2026-11-12' }] };
    expect(reviewsDue(s, '2026-11-12').map((x) => [x.r.id, x.late])).toEqual([['r', 1]]);
  });
  it('examen: cuánto te toca por día', () => {
    const s = st([ses('2026-11-09', 60, { subjectId: 'ana' }), ses('2026-11-10', 30, { subjectId: 'ana' }), ses('2026-11-10', 99)]);
    const e = { id: 'e', name: 'Parcial', date: '2026-11-15', subjectId: 'ana', goalHours: 10, since: '2026-11-09' };
    // 10 h = 600 min; antes de hoy 60; faltan 540 en 5 días (10 al 14) → 108 por día; hoy llevas 30.
    expect(examStatus(s, e, '2026-11-10')).toMatchObject({ daysLeft: 5, goal: 600, studied: 90, perDay: 108, today: 30, todayLeft: 78, pct: 15 });
  });
});
