import type { ISODate } from './dates';
import type { ActivityGoal, ActivityId, AlarmSound, Ambient, FlipStyle, Settings, ThemeName } from './types';

export const APP_NAME = 'Focus Flow';

export function defaultSettings(startDate: ISODate, createdAt: string): Settings {
  return {
    work: 25,
    short: 5,
    long: 15,
    untilLong: 4,
    dailyGoal: 6,
    autoBreaks: false,
    autoWork: false,
    autoCheck: false,
    strict: false,
    theme: 'oscuro',
    flip: 'pro',
    layout: 'auto',
    size: 100,
    alarm: 'despertador',
    alarmBreak: 'marimba',
    volume: 0.9,
    repeatAlarm: true,
    vibrate: true,
    notify: true,
    ambient: 'off',
    ambientVolume: 0.5,
    ambientInBreaks: false,
    keepAwake: true,
    autoReviews: true,
    startDate,
    createdAt,
  };
}

export const PRESETS: { id: string; label: string; work: number; short: number; long: number }[] = [
  { id: 'clasico', label: 'Clásico (25-5-15)', work: 25, short: 5, long: 15 },
  { id: 'corto', label: 'Corto (15-3-9)', work: 15, short: 3, long: 9 },
  { id: 'largo', label: 'Largo (50-10-30)', work: 50, short: 10, long: 30 },
];

export const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'oscuro', label: 'Oscuro' },
  { id: 'luz', label: 'Luz' },
  { id: 'medianoche', label: 'Medianoche' },
  { id: 'arena', label: 'Arena' },
];

export const FLIPS: { id: FlipStyle; label: string }[] = [
  { id: 'simple', label: 'Simple' },
  { id: 'estandar', label: 'Estándar' },
  { id: 'pro', label: 'Profesional' },
];

export const ALARMS: { id: AlarmSound; label: string }[] = [
  { id: 'despertador', label: '⏰ Despertador de campanilla (fuerte)' },
  { id: 'campanas', label: '🔔 Campanas de torre' },
  { id: 'marimba', label: '🎶 Marimba alegre' },
  { id: 'cristal', label: '✨ Cristal' },
  { id: 'cuenco', label: '🪷 Cuenco tibetano (suave)' },
  { id: 'pajaros', label: '🐦 Pajaritos' },
  { id: 'digital', label: '📟 Bip digital' },
];

export const AMBIENTS: { id: Ambient; label: string }[] = [
  { id: 'off', label: 'Sin sonido' },
  { id: 'lluvia', label: '🌧️ Lluvia' },
  { id: 'tormenta', label: '⛈️ Tormenta' },
  { id: 'rio', label: '🏞️ Río' },
  { id: 'olas', label: '🌊 Olas' },
  { id: 'fogata', label: '🔥 Fogata' },
  { id: 'bosque', label: '🌳 Bosque con pajaritos' },
  { id: 'noche', label: '🌙 Noche con grillos' },
  { id: 'viento', label: '🍃 Viento' },
  { id: 'marron', label: '🟤 Ruido suave' },
];

export const MODE_LABEL = { work: 'Trabajo', short: 'Breve pausa', long: 'Pausa larga', flow: 'Flow' } as const;

/** Para las pausas: algo corto que de verdad descansa. */
export const PAUSE_TIPS = [
  'Toma un vaso de agua 💧',
  'Párate y estira la espalda y el cuello 🙆',
  'Mira algo lejano 20 segundos: descansa la vista 👀',
  'Respira hondo 4 veces: 4 s adentro, 6 s afuera 🌬️',
  'Camina un poco por tu cuarto 🚶',
  'Abre la ventana y toma aire fresco 🪟',
  'Suelta los hombros y mueve las manos ✋',
  'Repasa en tu mente lo que acabas de estudiar 🧠',
];

export const SUBJECT_COLORS = [1, 2, 3, 4, 5, 6] as const;

// ---------------------------------------------------------------- Actividades (desde la 1.3)

export interface ActivityDef {
  id: ActivityId;
  label: string;
  emoji: string;
  /** Meta por defecto (minutos): día bueno y día malo. En estudio, el día malo es un bloque. */
  goal: ActivityGoal;
  /** Lo que se ve debajo del reloj antes de empezar. */
  hint: string;
  /** El aviso al terminar. */
  done: string;
  /** El hábito de Val Q que marca (si hay). */
  valq?: string;
  /** 1.4: al llegar a la meta suena, pero el reloj sigue y el tiempo extra se suma (lectura y ejercicio). */
  extra?: boolean;
  /** 1.4: ya no se elige (Anki salió del plan). Sus sesiones viejas se siguen viendo. */
  hidden?: boolean;
}

export const ACTIVITIES: ActivityDef[] = [
  { id: 'estudio', label: 'Estudio', emoji: '📚', goal: { good: 0, bad: 25 }, done: '¡Sesión completada! 🌱', hint: 'Tu Pomodoro de siempre: hace crecer tu arbolito.', valq: 'Bloque profundo' },
  { id: 'lectura', label: 'Lectura', emoji: '📖', goal: { good: 15, bad: 10 }, done: '¡Meta de lectura lista! 📖', hint: 'Con materia es lectura de la U (crece tu arbolito); «Libre» es tu libro. Al llegar a tu meta puedes seguir: el extra se suma.', valq: 'Lectura', extra: true },
  { id: 'ejercicio', label: 'Ejercicio', emoji: '🏋️', goal: { good: 30, bad: 15 }, done: '¡Meta de ejercicio lista! 🏋️', hint: 'Al terminar cada serie toca «Serie lista» y te cuento el descanso. Al llegar a tu meta puedes seguir: el extra se suma.', valq: 'Gym', extra: true },
  { id: 'meditar', label: 'Meditar', emoji: '🧘', goal: { good: 15, bad: 10 }, done: '¡Meditación lista! 🧘', hint: 'Suena un cuenco al empezar y al terminar. Solo respira.', valq: 'Meditar' },
  { id: 'anki', label: 'Anki', emoji: '🧠', goal: { good: 20, bad: 10 }, done: '¡Anki listo! 🧠', hint: 'Tus tarjetas de hoy. Cuenta para tu arbolito.', valq: 'Anki', hidden: true },
  { id: 'siesta', label: 'Café-siesta', emoji: '☕', goal: { good: 20, bad: 20 }, done: '¡Arriba! ☕ Terminó tu café-siesta', hint: 'Toma tu café y acuéstate ya: hace efecto justo cuando suena la alarma.', valq: 'Mi sueño (siesta)' },
];

/** Lo que se puede elegir arriba del reloj (sin Anki desde la 1.4). */
export const PICKABLE = ACTIVITIES.filter((a) => !a.hidden);

/** 1.4: metas del plan de vacaciones (se ponen una vez; después las cambias en Ajustes si quieres). */
export const GOALS_14 = { lectura: { good: 15, bad: 10 }, ejercicio: { good: 30, bad: 15 } } as const;

/** Tope del tiempo extra: la vuelta entera no pasa de 4 horas. */
export const EXTRA_CAP_MIN = 240;

export const activityDef = (id: ActivityId | undefined): ActivityDef => ACTIVITIES.find((a) => a.id === (id ?? 'estudio')) ?? ACTIVITIES[0]!;

/** Opciones del descanso entre series (segundos). */
export const REST_OPTIONS = [45, 60, 90, 120, 180] as const;
export const DEFAULT_REST_SEC = 90;
