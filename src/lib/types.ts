import type { ISODate } from './dates';

/** Temas del reloj (como un reloj de mesa): oscuro, luz, medianoche y arena. */
export type ThemeName = 'oscuro' | 'luz' | 'medianoche' | 'arena';
/** Cómo voltean los números: simple (sin animación), estándar o profesional (con sombra y bisagra). */
export type FlipStyle = 'simple' | 'estandar' | 'pro';
export type Mode = 'work' | 'short' | 'long';
export type Layout = 'auto' | 'horizontal' | 'vertical';
/** Sonidos de la alarma (todos generados dentro de la app, sin internet). */
export type AlarmSound = 'alarma' | 'campana' | 'digital' | 'suave';
/** Sonidos de fondo para estudiar (también generados dentro de la app). */
export type Ambient = 'off' | 'rio' | 'fogata' | 'lluvia' | 'olas' | 'viento' | 'marron';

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
  alarm: AlarmSound;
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
  /** Última materia usada. */
  lastSubjectId?: string;
  startDate: ISODate;
  syncCode?: string;
  createdAt: string;
}

export interface AppState {
  schema: 1;
  settings: Settings;
  subjects: Subject[];
  sessions: Session[];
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
}
