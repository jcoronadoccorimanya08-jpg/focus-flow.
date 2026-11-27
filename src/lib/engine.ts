/**
 * Reglas de Focus Flow: funciones puras (sin pantalla), con pruebas en tests/.
 * El día cambia a las 00:00 de La Paz.
 */
import { addDays, diffDays, rangeDates, weekday, type ISODate } from './dates';
import type { AppState, Mode, Session, Settings, Subject, TimerState } from './types';

// ---------------------------------------------------------------- Minutos

export const counted = (s: Session): number => (s.withered ? 0 : Math.max(0, s.minutes));

export function sessionsOn(state: AppState, day: ISODate): Session[] {
  return state.sessions.filter((s) => s.date === day).sort((a, b) => a.start.localeCompare(b.start));
}

export function minutesOn(state: AppState, day: ISODate): number {
  return state.sessions.reduce((sum, s) => (s.date === day ? sum + counted(s) : sum), 0);
}

/** Meta diaria en minutos: sesiones × minutos de trabajo. */
export function goalMinutes(s: Settings): number {
  return Math.max(1, s.dailyGoal) * Math.max(1, s.work);
}

/** Sesiones del día que cuentan (no secas). */
export function doneSessionsOn(state: AppState, day: ISODate): number {
  return state.sessions.filter((s) => s.date === day && !s.withered && s.minutes > 0).length;
}

// ---------------------------------------------------------------- El arbolito del día

export const TREE_STAGES = [
  { min: 0, label: 'Semilla', emoji: '🌰' },
  { min: 25, label: 'Brota el tronco', emoji: '🌱' },
  { min: 50, label: 'Salen las ramas', emoji: '🌿' },
  { min: 60, label: 'Se llena de hojas', emoji: '🌳' },
  { min: 120, label: 'Florece', emoji: '🌸' },
  { min: 180, label: 'Da frutos', emoji: '🍎' },
] as const;

export interface Tree {
  /** 0 = semilla … 5 = frutos. */
  stage: number;
  label: string;
  emoji: string;
  /** De 0 a 1, cuánto creció en total (llega a 1 con 3 horas). */
  growth: number;
  next: { label: string; inMinutes: number } | null;
}

export function treeOf(minutes: number): Tree {
  let stage = 0;
  TREE_STAGES.forEach((t, i) => {
    if (minutes >= t.min) stage = i;
  });
  const t = TREE_STAGES[stage]!;
  const n = TREE_STAGES[stage + 1];
  const last = TREE_STAGES[TREE_STAGES.length - 1]!;
  return { stage, label: t.label, emoji: t.emoji, growth: Math.min(1, minutes / last.min), next: n ? { label: n.label, inMinutes: n.min - minutes } : null };
}

// ---------------------------------------------------------------- Racha y metas

/** Días seguidos cumpliendo tu meta. Hoy, si todavía no la cumples, no corta. */
export function streak(state: AppState, today: ISODate): number {
  const goal = goalMinutes(state.settings);
  let d = today;
  if (minutesOn(state, d) < goal) d = addDays(d, -1);
  let n = 0;
  while (d >= state.settings.startDate && minutesOn(state, d) >= goal) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function bestStreak(state: AppState, today: ISODate): number {
  const goal = goalMinutes(state.settings);
  let best = 0;
  let run = 0;
  for (const d of rangeDates(firstDay(state), today)) {
    if (minutesOn(state, d) >= goal) best = Math.max(best, ++run);
    else run = 0;
  }
  return best;
}

/** El primer día con datos (o el inicio). */
export function firstDay(state: AppState): ISODate {
  return state.sessions.reduce((m, s) => (s.date < m ? s.date : m), state.settings.startDate);
}

// ---------------------------------------------------------------- Estadísticas

/** Lunes de la semana de `d`. */
export function mondayOf(d: ISODate): ISODate {
  return addDays(d, -((weekday(d) + 6) % 7));
}

export interface Totals {
  minutes: number;
  sessions: number;
  /** Días del rango (desde que empezaste). */
  days: number;
  activeDays: number;
  goalDays: number;
  /** % de días que cumpliste la meta. */
  goalPct: number;
  avgPerDay: number;
  avgPerActiveDay: number;
  best: { date: ISODate; minutes: number } | null;
  topicsDone: number;
  withered: number;
}

export function totals(state: AppState, from: ISODate, to: ISODate): Totals {
  const start = from < firstDay(state) ? firstDay(state) : from;
  const days = to >= start ? rangeDates(start, to) : [];
  const goal = goalMinutes(state.settings);
  let minutes = 0;
  let activeDays = 0;
  let goalDays = 0;
  let best: Totals['best'] = null;
  for (const d of days) {
    const m = minutesOn(state, d);
    minutes += m;
    if (m > 0) activeDays++;
    if (m >= goal) goalDays++;
    if (m > 0 && (!best || m > best.minutes)) best = { date: d, minutes: m };
  }
  const inRange = state.sessions.filter((s) => s.date >= start && s.date <= to);
  return {
    minutes,
    sessions: inRange.filter((s) => !s.withered && s.minutes > 0).length,
    days: days.length,
    activeDays,
    goalDays,
    goalPct: days.length ? Math.round((goalDays / days.length) * 100) : 0,
    avgPerDay: days.length ? Math.round(minutes / days.length) : 0,
    avgPerActiveDay: activeDays ? Math.round(minutes / activeDays) : 0,
    best,
    topicsDone: inRange.filter((s) => s.done && !s.withered).length,
    withered: inRange.filter((s) => s.withered).length,
  };
}

/** Esta semana (lunes a hoy) contra la pasada (lunes al mismo día). */
export function weekCompare(state: AppState, today: ISODate): { now: number; before: number; pct: number | null } {
  const mon = mondayOf(today);
  const span = diffDays(mon, today);
  const now = rangeDates(mon, today).reduce((s, d) => s + minutesOn(state, d), 0);
  const prevMon = addDays(mon, -7);
  const before = rangeDates(prevMon, addDays(prevMon, span)).reduce((s, d) => s + minutesOn(state, d), 0);
  return { now, before, pct: before > 0 ? Math.round(((now - before) / before) * 100) : null };
}

export interface HeatCell {
  date: ISODate;
  minutes: number;
  /** 0 nada · 1 poco · 2 la mitad · 3 casi · 4 meta cumplida. */
  level: 0 | 1 | 2 | 3 | 4;
  future: boolean;
}

/** Calendario de calor: semanas completas (lunes a domingo) que terminan en la de hoy. */
export function heatmap(state: AppState, today: ISODate, weeks = 18): HeatCell[] {
  const goal = goalMinutes(state.settings);
  const from = addDays(mondayOf(today), -7 * (weeks - 1));
  return rangeDates(from, addDays(mondayOf(today), 6)).map((date) => {
    const minutes = date > today ? 0 : minutesOn(state, date);
    const f = minutes / goal;
    const level = minutes <= 0 ? 0 : f >= 1 ? 4 : f >= 0.66 ? 3 : f >= 0.33 ? 2 : 1;
    return { date, minutes, level, future: date > today };
  });
}

export const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

/** Promedio de minutos por día de la semana (lunes primero). */
export function byWeekday(state: AppState, from: ISODate, to: ISODate): number[] {
  const sum = [0, 0, 0, 0, 0, 0, 0];
  const n = [0, 0, 0, 0, 0, 0, 0];
  const start = from < firstDay(state) ? firstDay(state) : from;
  if (to < start) return sum;
  for (const d of rangeDates(start, to)) {
    const i = (weekday(d) + 6) % 7;
    sum[i]! += minutesOn(state, d);
    n[i]!++;
  }
  return sum.map((s, i) => (n[i] ? Math.round(s / n[i]!) : 0));
}

/** Minutos por hora del día (0 a 23): reparte cada sesión entre las horas que tocó. */
export function byHour(state: AppState, from: ISODate, to: ISODate): number[] {
  const out = new Array<number>(24).fill(0);
  for (const s of state.sessions) {
    if (s.date < from || s.date > to || !counted(s)) continue;
    const h0 = laPazHour(s.start);
    let left = counted(s);
    let h = h0.hour;
    let room = 60 - h0.minute;
    while (left > 0) {
      const take = Math.min(left, room);
      out[h % 24]! += take;
      left -= take;
      h++;
      room = 60;
    }
  }
  return out.map((m) => Math.round(m));
}

const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function laPazHour(iso: string): { hour: number; minute: number } {
  const [h, m] = hourFmt.format(new Date(iso)).split(':').map(Number);
  return { hour: h ?? 0, minute: m ?? 0 };
}

/** La hora en la que más estudias (o null si todavía no hay datos). */
export function bestHour(hours: number[]): number | null {
  let best = -1;
  let max = 0;
  hours.forEach((m, h) => {
    if (m > max) {
      max = m;
      best = h;
    }
  });
  return best >= 0 ? best : null;
}

export interface SubjectShare {
  id: string | null;
  name: string;
  color: number;
  minutes: number;
  pct: number;
}

export function bySubject(state: AppState, from: ISODate, to: ISODate): SubjectShare[] {
  const map = new Map<string | null, number>();
  for (const s of state.sessions) {
    if (s.date < from || s.date > to || !counted(s)) continue;
    const id = s.subjectId && state.subjects.some((x) => x.id === s.subjectId) ? s.subjectId : null;
    map.set(id, (map.get(id) ?? 0) + counted(s));
  }
  const total = [...map.values()].reduce((a, b) => a + b, 0);
  return [...map.entries()]
    .map(([id, minutes]) => {
      const sub = state.subjects.find((x) => x.id === id);
      return { id, name: sub?.name ?? 'Sin materia', color: sub?.color ?? 0, minutes, pct: total ? Math.round((minutes / total) * 100) : 0 };
    })
    .sort((a, b) => b.minutes - a.minutes);
}

/** Minutos de cada día del rango (para las barras). */
export function dailyBars(state: AppState, from: ISODate, to: ISODate): { date: ISODate; minutes: number }[] {
  return rangeDates(from, to).map((date) => ({ date, minutes: minutesOn(state, date) }));
}

/** «1 h 25 min», «45 min», «0 min». */
export function hm(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** «12,5 h» para totales grandes. */
export function hours(minutes: number): string {
  return `${(Math.round((minutes / 60) * 10) / 10).toLocaleString('es-BO')} h`;
}

export function activeSubjects(state: AppState): Subject[] {
  return state.subjects.filter((s) => !s.archived);
}

// ---------------------------------------------------------------- El reloj (puro)

export function modeMinutes(s: Settings, mode: Mode): number {
  return mode === 'work' ? s.work : mode === 'short' ? s.short : s.long;
}

export function elapsedMs(t: TimerState, now: number): number {
  return t.elapsedMs + (t.runningSince !== null ? Math.max(0, now - t.runningSince) : 0);
}

export function remainingMs(t: TimerState, now: number): number {
  return Math.max(0, t.durationMs - elapsedMs(t, now));
}

/** Después de terminar una vuelta: qué sigue y cómo queda el ciclo. */
export function afterFinish(t: TimerState, s: Settings): { mode: Mode; cycle: number } {
  if (t.mode !== 'work') return { mode: 'work', cycle: t.mode === 'long' ? 0 : t.cycle };
  const cycle = t.cycle + 1;
  return cycle >= Math.max(1, s.untilLong) ? { mode: 'long', cycle } : { mode: 'short', cycle };
}

/** Un reloj nuevo y quieto en ese modo. */
export function freshTimer(s: Settings, mode: Mode, cycle: number, keep?: Partial<TimerState>): TimerState {
  return { mode, durationMs: modeMinutes(s, mode) * 60_000, runningSince: null, elapsedMs: 0, cycle, strict: keep?.strict ?? s.strict, subjectId: keep?.subjectId, topic: keep?.topic, autoChain: keep?.autoChain ?? 0 };
}

/** Modo estricto: más de 10 s fuera de la app y el arbolito se seca. */
export const STRICT_AWAY_MS = 10_000;
/** Después de 2 vueltas seguidas que empezaron solas, pregunta «¿Sigues ahí?». */
export const AUTO_CHAIN_LIMIT = 2;
