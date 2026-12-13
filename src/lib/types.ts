import type { ISODate } from './dates';

/** Temas del reloj (como un reloj de mesa): oscuro, luz, medianoche y arena. */
export type ThemeName = 'oscuro' | 'luz' | 'medianoche' | 'arena';
/** Cómo voltean los números: simple (sin animación), estándar o profesional (con sombra y bisagra). */
export type FlipStyle = 'simple' | 'estandar' | 'pro';
/** «flow»: cronómetro sin límite (para cuando estás inspirado). */
export type Mode = 'work' | 'short' | 'long' | 'flow';
export type Layout = 'auto' | 'horizontal' | 'vertical';
/**
 * Qué haces con el reloj (desde la 1.3). «estudio» es el Pomodoro de siempre (con pausas y Flow); las demás son
 * una cuenta regresiva con su meta de día bueno y de día malo.
 */
export type ActivityId = 'estudio' | 'lectura' | 'ejercicio' | 'meditar' | 'anki' | 'siesta';
/** Sonidos de la alarma (todos generados dentro de la app, sin internet). */
export type AlarmSound = 'despertador' | 'marimba' | 'campanas' | 'cristal' | 'cuenco' | 'pajaros' | 'digital';
/** Sonidos de fondo para estudiar (también generados dentro de la app). */
export type Ambient = 'off' | 'rio' | 'lluvia' | 'tormenta' | 'fogata' | 'olas' | 'viento' | 'bosque' | 'noche' | 'marron';

export interface Subject {
  id: string;
  name: string;
  /** Color 1 a 6 (tokens --s1 … --s6). */
  color: number;
  archived?: boolean;
}

/** Una sesión de trabajo terminada (las pausas no se guardan). */
export interface Session {
  id: string;
  /** Día en que empezó (La Paz, cambia a las 00:00). */
  date: ISODate;
  /** Cuándo empezó (ISO). */
  start: string;
  /** Minutos que cuentan (puedes corregirlos si dejaste el reloj corriendo). */
  minutes: number;
  /** Minutos que tenía la sesión al empezar. */
  planned: number;
  subjectId?: string;
  /** «¿Qué voy a estudiar?» */
  topic?: string;
  /** Marcaste el tema como hecho. */
  done?: boolean;
  /** Modo estricto: si saliste más de 10 s, el arbolito se secó. */
  strict?: boolean;
  withered?: boolean;
  /** La corregiste a mano. */
  edited?: boolean;
  /** La agregaste a mano (estudiaste sin el reloj). */
  manual?: boolean;
  /**
   * Qué hiciste. Desde la 1.3 siempre se guarda (las de antes no lo tienen: eran estudio). Lectura con materia es
   * de la U; sin materia, «Libre» (tu libro).
   */
  act?: ActivityId;
}

/** Meta de una actividad: minutos en un día bueno y en un día malo. */
export interface ActivityGoal {
  good: number;
  bad: number;
}

export interface Settings {
  /** Minutos. */
  work: number;
  short: number;
  long: number;
  /** Sesiones de trabajo hasta la pausa larga. */
  untilLong: number;
  /** Meta diaria en sesiones de trabajo. */
  dailyGoal: number;
  autoBreaks: boolean;
  autoWork: boolean;
  /** Al completar una sesión, el tema queda marcado como hecho. */
  autoCheck: boolean;
  /** Modo con el que empieza cada sesión (lo puedes cambiar antes de empezar). */
  strict: boolean;
  theme: ThemeName;
  flip: FlipStyle;
  layout: Layout;
  /** Tamaño del reloj en %, de 70 a 150. */
  size: number;
  /** Alarma al terminar una sesión de trabajo. */
  alarm: AlarmSound;
  /** Alarma al terminar una pausa. */
  alarmBreak: AlarmSound;
  /** 0 a 1. */
  volume: number;
  /** La alarma se repite hasta que toques «Listo» (máximo 2 minutos). */
  repeatAlarm: boolean;
  vibrate: boolean;
  notify: boolean;
  ambient: Ambient;
  ambientVolume: number;
  ambientInBreaks: boolean;
  keepAwake: boolean;
  /** Cada tema que terminas (✓) se agenda para repasar a los 1, 3, 7 y 15 días. */
  autoReviews: boolean;
  /** Última materia usada. */
  lastSubjectId?: string;
  /** «Hoy es día malo»: esos días las metas bajan (se guardan los últimos 120). */
  badDays?: ISODate[];
  /** Tus metas por actividad (si no, las de config.ts). */
  actGoals?: Partial<Record<ActivityId, ActivityGoal>>;
  /** Ejercicio: segundos de descanso entre series. */
  restSec?: number;
  /** 1.4: ya se pusieron las metas del plan (lectura 15, ejercicio 30). */
  goals14?: boolean;
  startDate: ISODate;
  syncCode?: string;
  createdAt: string;
}

/** Un examen: cuenta regresiva y cuántas horas quieres estudiar para él. */
export interface Exam {
  id: string;
  name: string;
  date: ISODate;
  /** Si tiene materia, solo cuentan las sesiones de esa materia. */
  subjectId?: string;
  goalHours: number;
  /** Desde cuándo cuentan las horas. */
  since: ISODate;
}

/** Un tema para repasar a los 1, 3, 7 y 15 días de aprenderlo. */
export interface Review {
  id: string;
  topic: string;
  subjectId?: string;
  learnedOn: ISODate;
  /** Repasos hechos (0 a 4). */
  done: number;
  lastDoneOn?: ISODate;
}

export interface AppState {
  schema: 1;
  settings: Settings;
  subjects: Subject[];
  sessions: Session[];
  /** Desde la 1.1. */
  exams?: Exam[];
  reviews?: Review[];
}

/** El reloj que corre ahora (solo en este dispositivo; no se sincroniza). */
export interface TimerState {
  mode: Mode;
  /** Duración total de esta vuelta, en ms. */
  durationMs: number;
  /** Cuándo arrancó (ms) si está corriendo; null si está en pausa o sin empezar. */
  runningSince: number | null;
  /** Lo que ya corrió antes de la última pausa, en ms. */
  elapsedMs: number;
  /** Sesiones de trabajo completadas desde la última pausa larga. */
  cycle: number;
  strict: boolean;
  subjectId?: string;
  topic?: string;
  /** Cuándo empezó esta sesión de trabajo (ISO), para guardarla. */
  startedAt?: string;
  /** Modo estricto: desde cuándo estás fuera de la app (ms). */
  awaySince?: number;
  /** Vueltas que empezaron solas seguidas, sin que toques nada (para «¿Sigues ahí?»). */
  autoChain: number;
  /** Modo Flow: cuántas veces ya respondiste «sigo» (cada 50 min). */
  flowChecks?: number;
  /** Modo Flow: desde cuándo espera tu respuesta (ms). */
  flowAskSince?: number;
  /** Actividad de esta vuelta (sin dato = estudio). */
  act?: ActivityId;
  /** 1.4: cuándo llegaste a la meta (ms) en una actividad con tiempo extra; desde ahí el reloj cuenta el extra. */
  overAt?: number;
}
