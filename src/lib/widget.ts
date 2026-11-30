/**
 * Puente con el widget de Android (app «Rachas»). Solo cuando Focus Flow se abre desde esa app: Chrome le
 * entrega a la página un canal (postMessage) y por ahí mandamos tu arbolito de hoy, minutos, meta, racha,
 * la semana, repasos pendientes y tu próximo examen.
 *
 * Además, en este mismo teléfono, se publican SOLO números para Val Q (`focusflow.dias`): por día, los minutos de
 * estudio, si cumpliste tu meta, los minutos de cada actividad (lectura libre o de la U, ejercicio, meditar, Anki)
 * y a qué hora fue tu siesta y cuánto duró. Así Val Q marca solo esos hábitos. Nada de materias ni temas.
 */
import { useSyncExternalStore } from 'react';
import { addDays, appDay, diffDays, rangeDates, type ISODate } from './dates';
import { actMinutesOn, examStatus, goalOn, minutesOn, napsOn, reviewsDue, streak, treeOf, upcomingExams } from './engine';
import type { AppState } from './types';
import { sendToRojo } from './rojo';

export interface WidgetFrame {
  today: ISODate;
  dayNumber: number;
  streak: number;
  /** % de la meta de hoy. */
  todayPct: number;
  days: { d: ISODate; p: number; w: boolean }[];
  focusMin: number;
  focusGoal: number;
  treeStage: number;
  treeLabel: string;
  treeNext: string | null;
  reviewsDue: number;
  examIn: number | null;
  examName: string | null;
}

export interface WidgetPayload extends WidgetFrame {
  v: 1;
  app: 'focusflow';
  accent: 'verde';
  ahead: WidgetFrame[];
}

export function buildWidgetFrame(state: AppState, today: ISODate): WidgetFrame {
  const goal = goalOn(state, today);
  const mins = minutesOn(state, today);
  const tree = treeOf(mins);
  const exam = upcomingExams(state, today)[0];
  return {
    today,
    dayNumber: Math.max(0, diffDays(state.settings.startDate, today) + 1),
    streak: streak(state, today),
    todayPct: Math.min(100, Math.round((mins / goal) * 100)),
    days: rangeDates(addDays(today, -6), today).map((d) => {
      const m = minutesOn(state, d);
      const g = goalOn(state, d);
      return { d, p: Math.min(100, Math.round((m / g) * 100)), w: m >= g };
    }),
    focusMin: Math.round(mins),
    focusGoal: goal,
    treeStage: tree.stage,
    treeLabel: tree.label,
    treeNext: tree.next ? `${Math.ceil(tree.next.inMinutes)} min: ${tree.next.label.toLowerCase()}` : null,
    reviewsDue: reviewsDue(state, today).length,
    examIn: exam ? examStatus(state, exam, today).daysLeft : null,
    examName: exam ? exam.name.slice(0, 28) : null,
  };
}

export const AHEAD_DAYS = 2;

export function buildWidgetPayload(state: AppState, now: Date): WidgetPayload {
  const today = appDay(now);
  return {
    v: 1,
    app: 'focusflow',
    ...buildWidgetFrame(state, today),
    accent: 'verde',
    ahead: Array.from({ length: AHEAD_DAYS }, (_, i) => buildWidgetFrame(state, addDays(today, i + 1))),
  };
}

// ---------- Para Val Q (solo números, en este teléfono) ----------

export const DAYS_KEY = 'focusflow.dias';

/** Minutos por actividad (solo los que tienen algo): lectura libre y de la U, ejercicio, meditar y Anki. */
export type ActShare = Partial<Record<'lec' | 'lecU' | 'gym' | 'med' | 'anki', number>>;

export interface DayShare {
  /** Minutos de estudio (Pomodoro y Flow) que no se secaron: el «Bloque profundo» de Val Q. */
  m: number;
  /** Cumpliste tu meta de estudio (el arbolito). */
  meta: boolean;
  a?: ActShare;
  /** Café-siestas: hora de inicio (La Paz) y minutos. */
  nap?: { at: string; min: number }[];
}

/** Los últimos 30 días, solo números. */
export function daysShare(state: AppState, today: ISODate): { v: 1; at: string; days: Record<ISODate, DayShare> } {
  const days: Record<ISODate, DayShare> = {};
  for (const d of rangeDates(addDays(today, -29), today)) {
    const m = Math.round(actMinutesOn(state, d, 'estudio'));
    const raw: ActShare = {
      lec: actMinutesOn(state, d, 'lectura', 'libre'),
      lecU: actMinutesOn(state, d, 'lectura', 'u'),
      gym: actMinutesOn(state, d, 'ejercicio'),
      med: actMinutesOn(state, d, 'meditar'),
      anki: actMinutesOn(state, d, 'anki'),
    };
    const a: ActShare = {};
    for (const [k, v] of Object.entries(raw) as [keyof ActShare, number][]) if (v > 0) a[k] = Math.round(v);
    const nap = napsOn(state, d);
    const hasA = Object.keys(a).length > 0;
    if (m <= 0 && !hasA && !nap.length) continue;
    days[d] = { m, meta: minutesOn(state, d) >= goalOn(state, d), ...(hasA ? { a } : {}), ...(nap.length ? { nap } : {}) };
  }
  return { v: 1, at: new Date().toISOString(), days };
}

export function publishDays(state: AppState, today: ISODate): void {
  try {
    localStorage.setItem(DAYS_KEY, JSON.stringify(daysShare(state, today)));
  } catch {
    /* sin espacio */
  }
}

// ---------- Canal con la app «Rachas» ----------
/** Paquete de la app nativa «Rachas». */
const APP_PACKAGE = 'io.github.jcoronadoccorimanya08.rachas';

/**
 * ¿El origen es el de Chrome hablando en nombre de la app «Rachas»? Chrome actual lo manda como
 * «android-app://<sitio>» (el origen solo guarda el sitio, sin el paquete); versiones anteriores, como
 * «android-app://<sitio>/<paquete>» o «android-app://<paquete>». Chrome solo abre este canal a una app que
 * assetlinks.json verifica para este sitio, y ahí solo está Rachas. Una página web no puede fingir este origen.
 */
export function isRachasOrigin(origin: string, self: string): boolean {
  if (origin === self) return true;
  if (!origin.startsWith('android-app://')) return false;
  const parts = origin.slice('android-app://'.length).split(/[/?#]/);
  let host = '';
  try {
    host = new URL(self).host;
  } catch {
    /* sin sitio propio */
  }
  return parts.includes(APP_PACKAGE) || (host !== '' && parts[0] === host);
}

/** El primer mensaje del canal: lo manda Chrome (sin ventana de origen), con un solo puerto y con el origen de Rachas. */
export function isRachasChannel(e: { origin: string; source: unknown; ports: readonly unknown[] | null }, self: string): boolean {
  return e.source === null && !!e.ports && e.ports.length === 1 && isRachasOrigin(e.origin, self);
}

/** off: no hay app nativa · connecting: llegó el canal · ready: la app respondió · saved: el widget guardó tu resumen. */
export type BridgeStatus = 'off' | 'connecting' | 'ready' | 'saved';

let port: MessagePort | null = null;
let last: string | null = null;
let started = false;
let status: BridgeStatus = 'off';
const listeners = new Set<() => void>();

function setStatus(next: BridgeStatus) {
  if (status === next) return;
  status = next;
  for (const f of listeners) f();
}

/** Estado del canal con el widget, para mostrarlo en Ajustes. */
export function useBridgeStatus(): BridgeStatus {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => status,
    () => 'off',
  );
}

/** Escucha el canal de la app nativa. Se llama al cargar la página, antes de que Chrome entregue el puerto. */
export function initWidgetBridge(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('message', (e: MessageEvent) => {
    if (!isRachasChannel(e, window.location.origin)) return;
    port = e.ports[0]!;
    port.onmessage = (m: MessageEvent) => {
      const text = typeof m.data === 'string' ? m.data : '';
      if (text.startsWith('rachas:alarma')) {
        nativeAlarm = true;
      } else if (text.startsWith('rachas:ok')) {
        setStatus('saved');
      } else if (text.startsWith('rachas:')) {
        // «hola»: la app ya escucha. Lo que se mandó antes pudo perderse, así que se manda otra vez.
        if (status !== 'saved') setStatus('ready');
        if (last) sendRaw(last);
        if (lastTimer) sendRaw(lastTimer);
      }
    };
    setStatus('connecting');
    if (last) sendRaw(last);
  });
}

/** Paquete con el que Chrome abre la app desde «Rachas» (document.referrer). */
const RACHAS_REFERRER = `android-app://${APP_PACKAGE}`;

export type WidgetHintKind = 'outside' | 'failed' | null;

/**
 * ¿Avisar que el widget no se actualiza? Solo en Android, abierta como app, si pasados unos segundos no llegó
 * el canal: «outside» si se abrió sin pasar por Rachas (por ejemplo, con el ícono que instaló Chrome),
 * «failed» si se abrió desde Rachas y aun así no conectó.
 */
export function widgetHint(o: { android: boolean; standalone: boolean; waited: boolean; status: BridgeStatus; referrer: string }): WidgetHintKind {
  if (!o.android || !o.standalone || !o.waited || o.status !== 'off') return null;
  return o.referrer.startsWith(RACHAS_REFERRER) ? 'failed' : 'outside';
}

function sendRaw(msg: string) {
  try {
    port?.postMessage(msg);
  } catch {
    port = null;
  }
}

export function sendWidget(payload: WidgetPayload): void {
  last = JSON.stringify(payload);
  sendRaw(last);
  sendToRojo(last);
}

// ---------- Alarma del teléfono (Rachas) ----------

let lastTimer: string | null = null;
let nativeAlarm = false;

/**
 * Le pide a Rachas que programe una alarma del teléfono para `endsAt` (o que la cancele con null). Así suena
 * aunque estés en otra app y Chrome haya dormido la página.
 */
export function sendTimer(endsAt: number | null, title = '', body = ''): void {
  lastTimer = JSON.stringify({ v: 1, app: 'focusflow', kind: 'timer', endsAt, title, body });
  sendRaw(lastTimer);
}

/** ¿Rachas confirmó que programa la alarma del teléfono? */
export function hasNativeAlarm(): boolean {
  return nativeAlarm;
}
