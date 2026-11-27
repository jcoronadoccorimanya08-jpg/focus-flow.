/**
 * El reloj Pomodoro: corre con la hora real (no con un contador), así no se atrasa aunque la pantalla se
 * apague o el navegador frene la página. Su estado se guarda cifrado en este dispositivo.
 */
import { useSyncExternalStore } from 'react';
import { cancelAlarm, keepAlive, planAlarm, ringNow, setAmbient, stopAmbient, unlockAudio } from './audio';
import { MODE_LABEL } from './config';
import { appDay } from './dates';
import { keepScreenOn, systemNotify, vibrate } from './device';
import { afterFinish, AUTO_CHAIN_LIMIT, elapsedMs, freshTimer, modeMinutes, remainingMs, STRICT_AWAY_MS, treeOf, minutesOn, hm } from './engine';
import { toast } from './feedback';
import { actions, getState, loadTimer, saveTimer } from './store';
import type { Mode, Settings, TimerState } from './types';

export interface Finished {
  kind: 'work' | 'break' | 'withered';
  mode: Mode;
  nextMode: Mode;
  sessionId?: string;
  minutes?: number;
  topic?: string;
  /** Minutos que estuviste fuera (modo estricto). */
  awaySec?: number;
}

interface View {
  t: TimerState | null;
  now: number;
  finished: Finished | null;
  /** «¿Sigues ahí?»: la siguiente sesión no empieza sola hasta que respondas. */
  ask: boolean;
}

let view: View = { t: null, now: Date.now(), finished: null, ask: false };
const listeners = new Set<() => void>();
let ticker: number | undefined;

function emit(patch: Partial<View>) {
  view = { ...view, ...patch, now: Date.now() };
  for (const l of listeners) l();
}

export function useTimer(): View {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => view,
    () => view,
  );
}

const settings = (): Settings | null => getState()?.settings ?? null;

function setT(t: TimerState, patch: Partial<View> = {}) {
  saveTimer(t);
  emit({ t, ...patch });
  title();
}

function title() {
  const t = view.t;
  if (!t || (t.runningSince === null && t.elapsedMs === 0)) {
    document.title = 'Focus Flow';
    return;
  }
  const r = Math.ceil(remainingMs(t, Date.now()) / 1000);
  const mm = String(Math.floor(r / 60)).padStart(2, '0');
  const ss = String(r % 60).padStart(2, '0');
  document.title = `${t.runningSince === null ? '⏸ ' : ''}${mm}:${ss} · ${MODE_LABEL[t.mode]} — Focus Flow`;
}

const isAutoNext = (mode: Mode, s: Settings) => (mode === 'work' ? s.autoBreaks : s.autoWork);

/** Lo que pasa mientras el reloj corre: alarma programada, sonido de fondo, pantalla encendida. */
function engage(t: TimerState) {
  const s = settings();
  if (!s || t.runningSince === null) return;
  const end = t.runningSince + (t.durationMs - t.elapsedMs);
  planAlarm(end, s.alarm, s.volume, s.repeatAlarm && !isAutoNext(t.mode, s));
  keepAlive(true);
  if (t.mode === 'work' || s.ambientInBreaks) setAmbient(s.ambient, s.ambientVolume);
  else stopAmbient();
  if (s.keepAwake) void keepScreenOn(true);
  clearInterval(ticker);
  ticker = window.setInterval(tick, 250);
}

function disengage(keepRinging = false) {
  if (!keepRinging) cancelAlarm();
  keepAlive(false);
  stopAmbient();
  void keepScreenOn(false);
  clearInterval(ticker);
  ticker = undefined;
}

function tick() {
  const t = view.t;
  if (!t || t.runningSince === null) return;
  if (remainingMs(t, Date.now()) <= 0) complete();
  else {
    emit({});
    title();
  }
}

// ---------------------------------------------------------------- Al abrir la app

export async function initTimer(): Promise<void> {
  const s = settings();
  if (!s) return;
  let t = (await loadTimer(s)) ?? freshTimer(s, 'work', 0, { subjectId: s.lastSubjectId });
  if (t.subjectId && !getState()?.subjects.some((x) => x.id === t.subjectId && !x.archived)) t = { ...t, subjectId: undefined };
  emit({ t });
  if (t.runningSince !== null) {
    // Volviste (o se recargó la página) con el reloj corriendo.
    if (t.mode === 'work' && t.strict && t.awaySince && Date.now() - t.awaySince > STRICT_AWAY_MS) wither();
    else if (remainingMs(t, Date.now()) <= 0) complete(true);
    else engage(t);
  }
  title();
}

/** Si cambias los minutos en Ajustes y el reloj está quieto, se actualiza. */
export function syncIdle(s: Settings) {
  const t = view.t;
  if (!t || t.runningSince !== null || t.elapsedMs > 0) return;
  const d = modeMinutes(s, t.mode) * 60_000;
  if (d !== t.durationMs) setT({ ...t, durationMs: d });
}

// ---------------------------------------------------------------- Botones

function start(auto = false, chain = 0) {
  const s = settings();
  const t = view.t;
  if (!s || !t || t.runningSince !== null) return;
  if (!auto) unlockAudio();
  const now = Date.now();
  const next: TimerState = {
    ...t,
    runningSince: now,
    autoChain: auto ? chain : 0,
    ...(t.mode === 'work' && !t.startedAt ? { startedAt: new Date(now).toISOString() } : {}),
  };
  delete next.awaySince;
  setT(next, { ask: false, ...(auto ? {} : { finished: null }) });
  engage(next);
}

function pause() {
  const t = view.t;
  if (!t || t.runningSince === null) return;
  const next: TimerState = { ...t, elapsedMs: elapsedMs(t, Date.now()), runningSince: null, autoChain: 0 };
  delete next.awaySince;
  disengage();
  setT(next);
}

/** Lo que sigue con lo de esta sesión (materia, tema, modo). */
function carry(t: TimerState, done: boolean): Partial<TimerState> {
  return { strict: t.strict, subjectId: t.subjectId, topic: done ? undefined : t.topic };
}

function record(t: TimerState, minutes: number, extra: { withered?: boolean } = {}): string | undefined {
  const s = settings();
  if (!s || minutes <= 0) return undefined;
  const startIso = t.startedAt ?? new Date(Date.now() - minutes * 60_000).toISOString();
  const done = Boolean(s.autoCheck && t.topic && !extra.withered);
  return actions.addSession({
    date: appDay(new Date(startIso)),
    start: startIso,
    minutes: Math.round(minutes * 10) / 10,
    planned: Math.round((t.durationMs / 60_000) * 10) / 10,
    ...(t.subjectId ? { subjectId: t.subjectId } : {}),
    ...(t.topic ? { topic: t.topic } : {}),
    ...(done ? { done: true } : {}),
    ...(t.strict ? { strict: true } : {}),
    ...(extra.withered ? { withered: true } : {}),
  });
}

function complete(silentBecauseLate = false) {
  const s = settings();
  const t = view.t;
  if (!s || !t) return;
  if (t.mode === 'work' && t.strict && t.awaySince && Date.now() - t.awaySince > STRICT_AWAY_MS) {
    wither();
    return;
  }
  const end = t.runningSince !== null ? t.runningSince + (t.durationMs - t.elapsedMs) : Date.now();
  const nx = afterFinish(t, s);
  const auto = isAutoNext(t.mode, s);
  let sessionId: string | undefined;
  let minutes: number | undefined;
  if (t.mode === 'work') {
    minutes = t.durationMs / 60_000;
    sessionId = record(t, minutes);
  }
  const done = Boolean(t.mode === 'work' && s.autoCheck);
  disengage(true);
  // La alarma ya estaba programada para este segundo; si no (página dormida), suena ahora.
  if (!silentBecauseLate || Date.now() - end < 5 * 60_000) ringNow(s.alarm, s.volume, s.repeatAlarm && !auto, end);
  if (s.vibrate) vibrate([500, 200, 500, 200, 500]);
  const today = appDay();
  const st = getState();
  if (s.notify) {
    if (t.mode === 'work') {
      const tree = st ? treeOf(minutesOn(st, today)) : null;
      void systemNotify('¡Terminó tu sesión! 🌱', `+${hm(minutes ?? 0)}${tree ? ` · Tu arbolito: ${tree.label}` : ''}. Ahora: ${MODE_LABEL[nx.mode]} (${modeMinutes(s, nx.mode)} min).`);
    } else void systemNotify('¡Se acabó la pausa! 📚', `A estudiar: ${s.work} min.`);
  }
  const fresh = freshTimer(s, nx.mode, nx.cycle, carry(t, done));
  const finished: Finished = { kind: t.mode === 'work' ? 'work' : 'break', mode: t.mode, nextMode: nx.mode, ...(sessionId ? { sessionId } : {}), ...(minutes ? { minutes } : {}), ...(t.topic ? { topic: t.topic } : {}) };
  const chain = t.autoChain + 1;
  if (auto && !(nx.mode === 'work' && chain > AUTO_CHAIN_LIMIT)) {
    setT(fresh, { finished: null });
    start(true, chain);
    toast(t.mode === 'work' ? `🌱 +${hm(minutes ?? 0)}. Empieza tu pausa.` : '📚 Empieza tu sesión.', 'reward');
    return;
  }
  setT(fresh, { finished, ask: auto && nx.mode === 'work' && chain > AUTO_CHAIN_LIMIT });
}

/** Modo estricto: saliste más de 10 s. Lo que estudiaste queda anotado, pero el arbolito se seca. */
function wither() {
  const s = settings();
  const t = view.t;
  if (!s || !t) return;
  const away = t.awaySince ? Math.round((Date.now() - t.awaySince) / 1000) : 0;
  const ran = Math.min(t.durationMs, elapsedMs(t, t.awaySince ?? Date.now()));
  const sessionId = record(t, Math.max(1, Math.floor(ran / 60_000)), { withered: true });
  disengage();
  if (s.vibrate) vibrate([200, 100, 200]);
  setT(freshTimer(s, 'work', t.cycle, carry(t, false)), { finished: { kind: 'withered', mode: 'work', nextMode: 'work', ...(sessionId ? { sessionId } : {}), awaySec: away, ...(t.topic ? { topic: t.topic } : {}) } });
}

export const timer = {
  start: () => start(),
  pause,
  toggle() {
    if (view.t?.runningSince !== null) pause();
    else start();
  },
  /** Reiniciar: con `save`, lo que llevabas de trabajo queda guardado. */
  reset(save = false) {
    const s = settings();
    const t = view.t;
    if (!s || !t) return;
    if (save && t.mode === 'work') record(t, Math.floor(elapsedMs(t, Date.now()) / 60_000));
    disengage();
    setT(freshTimer(s, t.mode, t.cycle, carry(t, false)), { finished: null, ask: false });
  },
  /** Saltar a lo siguiente. En trabajo, lo que llevabas (1 min o más) se guarda. */
  skip() {
    const s = settings();
    const t = view.t;
    if (!s || !t) return;
    let next = afterFinish(t, s);
    if (t.mode === 'work') {
      const m = Math.floor(elapsedMs(t, Date.now()) / 60_000);
      if (m >= 1) record(t, m);
      else next = { mode: 'short', cycle: t.cycle };
    }
    disengage();
    setT(freshTimer(s, next.mode, next.cycle, carry(t, false)), { finished: null, ask: false });
  },
  setMode(mode: Mode) {
    const s = settings();
    const t = view.t;
    if (!s || !t || t.runningSince !== null) return;
    disengage();
    setT(freshTimer(s, mode, mode === 'long' ? t.cycle : t.cycle, carry(t, false)));
  },
  setStrict(strict: boolean) {
    const t = view.t;
    if (t && t.runningSince === null) setT({ ...t, strict });
  },
  setSubject(subjectId: string | undefined) {
    const t = view.t;
    if (!t) return;
    const next: TimerState = { ...t, subjectId };
    if (!subjectId) delete next.subjectId;
    setT(next);
    actions.updateSettings({ lastSubjectId: subjectId });
  },
  setTopic(topic: string) {
    const t = view.t;
    if (!t) return;
    const next: TimerState = { ...t, topic: topic.slice(0, 120) };
    if (!next.topic) delete next.topic;
    setT(next);
  },
  /** «Listo»: calla la alarma y cierra el aviso. */
  dismiss() {
    cancelAlarm();
    const t = view.t;
    emit({ finished: null });
    if (t && t.autoChain) setT({ ...t, autoChain: 0 });
  },
  /** Responde «¿Sigues ahí?»: sí → empieza la siguiente. */
  stillHere(yes: boolean) {
    cancelAlarm();
    emit({ ask: false, finished: null });
    if (yes) start();
  },
  /** Modo estricto: al salir y volver a la app. */
  visibility(visible: boolean) {
    const t = view.t;
    const s = settings();
    if (!t || !s) return;
    if (!visible) {
      if (t.runningSince !== null && t.mode === 'work' && t.strict && !t.awaySince) setT({ ...t, awaySince: Date.now() });
      return;
    }
    if (t.runningSince === null) return;
    if (t.awaySince) {
      if (Date.now() - t.awaySince > STRICT_AWAY_MS && t.mode === 'work' && t.strict) {
        wither();
        return;
      }
      const next: TimerState = { ...t };
      delete next.awaySince;
      setT(next);
    }
    if (remainingMs(t, Date.now()) <= 0) complete();
    else if (s.keepAwake) void keepScreenOn(true);
  },
  /** Cambiaste el sonido de fondo en Ajustes mientras corre. */
  refreshSound() {
    const t = view.t;
    const s = settings();
    if (!t || !s || t.runningSince === null) return;
    if (t.mode === 'work' || s.ambientInBreaks) setAmbient(s.ambient, s.ambientVolume);
    else stopAmbient();
  },
};
