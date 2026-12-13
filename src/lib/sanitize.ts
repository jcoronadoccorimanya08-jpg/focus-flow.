/**
 * Valida lo que entra (lo guardado, un respaldo o lo que llega de tu otro dispositivo).
 * Lo que no sirve se descarta sin romper lo demás. Nunca se pierde una sesión válida.
 */
import { defaultSettings, GOALS_14 } from './config';
import { isValidISODate, todayISO } from './dates';
import type { ActivityGoal, ActivityId, AlarmSound, Ambient, AppState, Exam, Review, FlipStyle, Layout, Mode, Session, Settings, Subject, ThemeName, TimerState } from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const int = (v: unknown, min: number, max: number, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def);
const num = (v: unknown, min: number, max: number, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const bool = (v: unknown, def: boolean): boolean => (typeof v === 'boolean' ? v : def);
const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (list.includes(v as T) ? (v as T) : def);
const stamp = (v: unknown): string | undefined => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : undefined);

export const newId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const THEMES: ThemeName[] = ['oscuro', 'luz', 'medianoche', 'arena'];
const FLIPS: FlipStyle[] = ['simple', 'estandar', 'pro'];
const LAYOUTS: Layout[] = ['auto', 'horizontal', 'vertical'];
const ALARMS: AlarmSound[] = ['despertador', 'marimba', 'campanas', 'cristal', 'cuenco', 'pajaros', 'digital'];
/** Nombres de la 1.0. */
const OLD_ALARM: Record<string, AlarmSound> = { alarma: 'despertador', campana: 'campanas', suave: 'marimba' };
const AMBIENTS: Ambient[] = ['off', 'rio', 'lluvia', 'tormenta', 'fogata', 'olas', 'viento', 'bosque', 'noche', 'marron'];
const MODES: Mode[] = ['work', 'short', 'long', 'flow'];
export const ACTS: ActivityId[] = ['estudio', 'lectura', 'ejercicio', 'meditar', 'anki', 'siesta'];

function sanitizeGoals(v: unknown): Partial<Record<ActivityId, ActivityGoal>> | undefined {
  if (!isObj(v)) return undefined;
  const out: Partial<Record<ActivityId, ActivityGoal>> = {};
  for (const a of ACTS) {
    const g = v[a];
    if (a === 'estudio' || !isObj(g)) continue;
    const good = int(g.good, 1, 240, 0);
    const bad = int(g.bad, 1, 240, 0);
    if (good && bad) out[a] = { good, bad: Math.min(bad, good) };
  }
  return out;
}

export function sanitizeSettings(v: unknown): Settings {
  const o = isObj(v) ? v : {};
  const d = defaultSettings(isValidISODate(o.startDate) ? o.startDate : todayISO(), stamp(o.createdAt) ?? new Date().toISOString());
  const s: Settings = {
    ...d,
    work: int(o.work, 1, 180, d.work),
    short: int(o.short, 1, 60, d.short),
    long: int(o.long, 1, 90, d.long),
    untilLong: int(o.untilLong, 1, 12, d.untilLong),
    dailyGoal: int(o.dailyGoal, 1, 30, d.dailyGoal),
    autoBreaks: bool(o.autoBreaks, d.autoBreaks),
    autoWork: bool(o.autoWork, d.autoWork),
    autoCheck: bool(o.autoCheck, d.autoCheck),
    strict: bool(o.strict, d.strict),
    theme: oneOf(o.theme, THEMES, d.theme),
    flip: oneOf(o.flip, FLIPS, d.flip),
    layout: oneOf(o.layout, LAYOUTS, d.layout),
    size: int(o.size, 70, 150, d.size),
    alarm: oneOf(OLD_ALARM[String(o.alarm)] ?? o.alarm, ALARMS, d.alarm),
    alarmBreak: oneOf(o.alarmBreak, ALARMS, d.alarmBreak),
    volume: num(o.volume, 0, 1, d.volume),
    repeatAlarm: bool(o.repeatAlarm, d.repeatAlarm),
    vibrate: bool(o.vibrate, d.vibrate),
    notify: bool(o.notify, d.notify),
    ambient: oneOf(o.ambient, AMBIENTS, d.ambient),
    ambientVolume: num(o.ambientVolume, 0, 1, d.ambientVolume),
    ambientInBreaks: bool(o.ambientInBreaks, d.ambientInBreaks),
    keepAwake: bool(o.keepAwake, d.keepAwake),
    autoReviews: bool(o.autoReviews, d.autoReviews),
  };
  if (str(o.lastSubjectId, 40)) s.lastSubjectId = str(o.lastSubjectId, 40);
  const bad = [...new Set(arr(o.badDays).filter(isValidISODate))].sort().slice(-120);
  // Una lista vacía también se guarda (así se nota si una versión vieja la borró al sincronizar).
  if (Array.isArray(o.badDays)) s.badDays = bad;
  const goals = sanitizeGoals(o.actGoals);
  if (goals) s.actGoals = goals;
  // 1.4 (plan de vacaciones): lectura 15 min y ejercicio 30 min, una sola vez. Después manda lo que elijas.
  if (o.goals14 !== true) s.actGoals = { ...s.actGoals, lectura: { ...GOALS_14.lectura }, ejercicio: { ...GOALS_14.ejercicio } };
  s.goals14 = true;
  if (typeof o.restSec === 'number') s.restSec = int(o.restSec, 15, 600, 90);
  if (typeof o.syncCode === 'string' && /^[a-z0-9-]{16,120}$/.test(o.syncCode)) s.syncCode = o.syncCode;
  return s;
}

function sanitizeSubjects(v: unknown): Subject[] {
  const out: Subject[] = [];
  for (const x of arr(v).slice(0, 60)) {
    if (!isObj(x) || !str(x.name, 40)) continue;
    const id = str(x.id, 40) || newId();
    if (out.some((s) => s.id === id)) continue;
    out.push({ id, name: str(x.name, 40), color: int(x.color, 1, 6, 1), ...(x.archived === true ? { archived: true } : {}) });
  }
  return out;
}

export function sanitizeSessions(v: unknown): Session[] {
  const out: Session[] = [];
  const seen = new Set<string>();
  for (const x of arr(v)) {
    if (!isObj(x) || !isValidISODate(x.date) || !stamp(x.start)) continue;
    const id = str(x.id, 40) || newId();
    if (seen.has(id)) continue;
    seen.add(id);
    const s: Session = { id, date: x.date, start: stamp(x.start)!, minutes: num(x.minutes, 0, 24 * 60, 0), planned: num(x.planned, 0, 24 * 60, 0) };
    s.minutes = Math.round(s.minutes * 10) / 10;
    if (str(x.subjectId, 40)) s.subjectId = str(x.subjectId, 40);
    if (str(x.topic, 120)) s.topic = str(x.topic, 120);
    if (x.done === true) s.done = true;
    if (x.strict === true) s.strict = true;
    if (x.withered === true) s.withered = true;
    if (x.edited === true) s.edited = true;
    if (x.manual === true) s.manual = true;
    if (ACTS.includes(x.act as ActivityId)) s.act = x.act as ActivityId;
    out.push(s);
  }
  return out;
}

function sanitizeExams(v: unknown): Exam[] {
  const out: Exam[] = [];
  for (const x of arr(v).slice(0, 50)) {
    if (!isObj(x) || !str(x.name, 60) || !isValidISODate(x.date)) continue;
    out.push({
      id: str(x.id, 40) || newId(),
      name: str(x.name, 60),
      date: x.date,
      ...(str(x.subjectId, 40) ? { subjectId: str(x.subjectId, 40) } : {}),
      goalHours: num(x.goalHours, 1, 500, 10),
      since: isValidISODate(x.since) ? x.since : todayISO(),
    });
  }
  return out;
}

function sanitizeReviews(v: unknown): Review[] {
  const out: Review[] = [];
  for (const x of arr(v).slice(0, 1000)) {
    if (!isObj(x) || !str(x.topic, 120) || !isValidISODate(x.learnedOn)) continue;
    out.push({
      id: str(x.id, 40) || newId(),
      topic: str(x.topic, 120),
      ...(str(x.subjectId, 40) ? { subjectId: str(x.subjectId, 40) } : {}),
      learnedOn: x.learnedOn,
      done: int(x.done, 0, 4, 0),
      ...(isValidISODate(x.lastDoneOn) ? { lastDoneOn: x.lastDoneOn } : {}),
    });
  }
  return out;
}

export function sanitizeState(v: unknown): AppState | null {
  if (!isObj(v) || v.schema !== 1) return null;
  return {
    schema: 1,
    settings: sanitizeSettings(v.settings),
    subjects: sanitizeSubjects(v.subjects),
    sessions: sanitizeSessions(v.sessions),
    exams: sanitizeExams(v.exams),
    reviews: sanitizeReviews(v.reviews),
  };
}

export function sanitizeTimer(v: unknown, s: Settings): TimerState | null {
  if (!isObj(v)) return null;
  const mode = oneOf(v.mode, MODES, 'work');
  const t: TimerState = {
    mode,
    durationMs: num(v.durationMs, 60_000, 24 * 3_600_000, s.work * 60_000),
    runningSince: typeof v.runningSince === 'number' && Number.isFinite(v.runningSince) ? v.runningSince : null,
    elapsedMs: num(v.elapsedMs, 0, 24 * 3_600_000, 0),
    cycle: int(v.cycle, 0, 50, 0),
    strict: bool(v.strict, s.strict),
    autoChain: int(v.autoChain, 0, 50, 0),
  };
  if (str(v.subjectId, 40)) t.subjectId = str(v.subjectId, 40);
  if (str(v.topic, 120)) t.topic = str(v.topic, 120);
  if (stamp(v.startedAt)) t.startedAt = stamp(v.startedAt);
  if (typeof v.awaySince === 'number' && Number.isFinite(v.awaySince)) t.awaySince = v.awaySince;
  if (typeof v.flowChecks === 'number') t.flowChecks = int(v.flowChecks, 0, 50, 0);
  if (typeof v.flowAskSince === 'number' && Number.isFinite(v.flowAskSince)) t.flowAskSince = v.flowAskSince;
  if (typeof v.overAt === 'number' && Number.isFinite(v.overAt)) t.overAt = v.overAt;
  if (ACTS.includes(v.act as ActivityId) && v.act !== 'estudio') {
    t.act = v.act as ActivityId;
    t.mode = 'work';
    t.strict = false;
  }
  return t;
}
