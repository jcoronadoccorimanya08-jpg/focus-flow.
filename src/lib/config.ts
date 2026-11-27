import type { ISODate } from './dates';
import type { AlarmSound, Ambient, FlipStyle, Settings, ThemeName } from './types';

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
