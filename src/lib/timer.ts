/**
 * El reloj Pomodoro: corre con la hora real (no con un contador), así no se atrasa aunque la pantalla se
 * apague o el navegador frene la página. Su estado se guarda cifrado en este dispositivo.
 */
import { useSyncExternalStore } from 'react';
import { cancelAlarm, keepAlive, planAlarm, ringNow, setAmbient, stopAmbient, unlockAudio } from './audio';
import { activityDef, EXTRA_CAP_MIN, MODE_LABEL } from './config';
import { appDay } from './dates';
import { keepScreenOn, systemNotify, vibrate } from './device';
import { actTarget, afterFinish, clockText, AUTO_CHAIN_LIMIT, elapsedMs, extraCapped, hasExtra, FLOW_ANSWER_MS, FLOW_CHECK_MS, flowCheckDue, freshTimer, hm, isActivityTimer, isBadDay, isFocus, minutesOn, modeMinutes, remainingMs, STRICT_AWAY_MS, treeOf } from './engine';
import { toast } from './feedback';
import { actions, getState, loadTimer, saveTimer } from './store';
import type { ActivityId, AlarmSound, Mode, Settings, TimerState } from './types';
import { hasNativeAlarm, sendTimer } from './widget';

const EXTRA_CAP_MS = EXTRA_CAP_MIN * 60_000;

export interface Finished {
  /** «activity»: terminó una actividad que no es estudio (lectura, ejercicio, meditar, Anki o siesta). */
  kind: 'work' | 'break' | 'withered' | 'activity';
  act?: ActivityId;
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

/** Modo Flow: el reloj espera tu «sigo» (cada 50 min). */
export const flowAsking = (t: TimerState | null): boolean => Boolean(t?.flowAskSince);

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

/** Lo que dice el reloj: la actividad o el modo del Pomodoro. */
export function timerLabel(t: TimerState): string {
  return isActivityTimer(t) ? activityDef(t.act).label : MODE_LABEL[t.mode];
}

/** Un reloj nuevo y quieto. Una actividad dura su meta de hoy (la de día malo si lo marcaste). */
function fresh(s: Settings, mode: Mode, cycle: number, keep?: Partial<TimerState>): TimerState {
  if (keep?.act && keep.act !== 'estudio') return freshTimer(s, mode, cycle, keep, actTarget(s, keep.act, isBadDay(s, appDay())));
  return freshTimer(s, mode, cycle, keep);
}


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
  const now = Date.now();
  const shown = t.mode === 'flow' ? elapsedMs(t, now) : Math.ceil(remainingMs(t, now) / 1000) * 1000;
  document.title = `${t.runningSince === null ? '⏸ ' : ''}${clockText(shown)} · ${timerLabel(t)} — Focus Flow`;
}

const isAutoNext = (t: TimerState, s: Settings) => (isActivityTimer(t) || t.mode === 'flow' ? false : t.mode === 'work' ? s.autoBreaks : s.autoWork);
/** Meditar termina con el cuenco (suave); lo demás, con tu alarma. */
const alarmOf = (t: TimerState, s: Settings): AlarmSound => (t.act === 'meditar' ? 'cuenco' : isFocus(t.mode) ? s.alarm : s.alarmBreak);
/** La siesta es para dormir: la pantalla puede apagarse (la alarma la da el teléfono o la página). */
const wantsAwake = (t: TimerState, s: Settings) => s.keepAwake && t.act !== 'siesta';

/** La alarma del teléfono (Rachas) para cuando termina esta vuelta o, en Flow, para el próximo «¿Sigues?». */
function planNative(t: TimerState, s: Settings) {
  if (t.runningSince === null || t.overAt) return;
  const done = t.runningSince - t.elapsedMs;
  if (t.mode === 'flow') {
    const at = done + ((t.flowChecks ?? 0) + 1) * FLOW_CHECK_MS;
    sendTimer(at + 1500, '🌊 ¿Sigues en Flow?', `Llevas ${hm(Math.round((at - done) / 60_000))}. Abre Focus Flow y toca «Sigo» para seguir contando.`);
    return;
  }
  const end = done + t.durationMs;
  if (isActivityTimer(t)) {
    const a = activityDef(t.act);
    sendTimer(end + 1500, a.done, t.act === 'siesta' ? 'El café ya hizo efecto: ¡a darle!' : hasExtra(t) ? `+${hm(Math.round(t.durationMs / 60_000))} de ${a.label.toLowerCase()}. Si sigues, el extra se suma.` : `+${hm(Math.round(t.durationMs / 60_000))} de ${a.label.toLowerCase()}. ¡Bien ahí!`);
    return;
  }
  const nx = afterFinish(t, s);
  if (isFocus(t.mode)) sendTimer(end + 1500, '⏰ ¡Terminó tu sesión de estudio!', `+${hm(Math.round(t.durationMs / 60_000))} para tu arbolito 🌱. Ahora: ${MODE_LABEL[nx.mode]} (${modeMinutes(s, nx.mode)} min).`);
  else sendTimer(end + 1500, '📚 ¡Se acabó la pausa!', `A estudiar: ${s.work} min.`);
}

/** Lo que pasa mientras el reloj corre: alarma programada, sonido de fondo, pantalla encendida. */
function engage(t: TimerState) {
  const s = settings();
  if (!s || t.runningSince === null) return;
  const end = t.runningSince + (t.durationMs - t.elapsedMs);
  if (t.mode === 'flow' || t.overAt) cancelAlarm();
  // Con tiempo extra suena una sola vez (sin repetir): el reloj sigue y no hace falta tocar «Listo».
  else planAlarm(end, alarmOf(t, s), s.volume, hasExtra(t) ? false : s.repeatAlarm && !isAutoNext(t, s));
  keepAlive(true);
  if (isFocus(t.mode) || s.ambientInBreaks) setAmbient(s.ambient, s.ambientVolume);
  else stopAmbient();
  if (wantsAwake(t, s)) void keepScreenOn(true);
  planNative(t, s);
  clearInterval(ticker);
  ticker = window.setInterval(tick, 250);
}

function disengage(keepRinging = false) {
  // La página está despierta y se encarga: la alarma del teléfono ya no hace falta (y si sonaba, se calla).
  sendTimer(null);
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
  const now = Date.now();
  if (t.mode === 'flow') {
    if (t.flowAskSince && now - t.flowAskSince > FLOW_ANSWER_MS) {
      flowTimeout();
      return;
    }
    if (!t.flowAskSince && flowCheckDue(t, now)) {
      const s = settings();
      if (s) ringNow('cristal', s.volume * 0.8, false);
      if (s?.vibrate) vibrate([200, 100, 200]);
      sendTimer(null);
      if (s?.notify) void systemNotify('¿Sigues en Flow? 🌊', `Llevas ${hm(Math.floor(elapsedMs(t, now) / 60_000))}. Toca «Sigo» para seguir contando.`);
      setT({ ...t, flowAskSince: now });
      return;
    }
  }
  if (hasExtra(t)) {
    if (extraCapped(t, now)) complete();
    else if (!t.overAt && remainingMs(t, now) <= 0) reachGoal(t);
    else {
      emit({});
      title();
    }
    return;
  }
  if (remainingMs(t, now) <= 0) complete();
  else {
    emit({});
    title();
  }
}

// ---------------------------------------------------------------- Al abrir la app

export async function initTimer(): Promise<void> {
  const s = settings();
  if (!s) return;
  let t = (await loadTimer(s)) ?? fresh(s, 'work', 0, { subjectId: s.lastSubjectId });
  if (t.subjectId && !getState()?.subjects.some((x) => x.id === t.subjectId && !x.archived)) t = { ...t, subjectId: undefined };
  emit({ t });
  if (t.runningSince !== null) {
    // Volviste (o se recargó la página) con el reloj corriendo.
    if (isFocus(t.mode) && t.strict && t.awaySince && Date.now() - t.awaySince > STRICT_AWAY_MS) wither();
    else if (t.mode === 'flow' && t.flowAskSince && Date.now() - t.flowAskSince > FLOW_ANSWER_MS) flowTimeout();
    else if (hasExtra(t) && !extraCapped(t, Date.now())) {
      // Lectura o ejercicio pasados de la meta: el extra sigue contando (sin volver a sonar).
      if (!t.overAt && remainingMs(t, Date.now()) <= 0) t = { ...t, overAt: t.runningSince + (t.durationMs - t.elapsedMs) };
      setT(t);
      engage(t);
    } else if (remainingMs(t, Date.now()) <= 0) complete(true);
    else engage(t);
  }
  title();
}

/** Si cambias los minutos en Ajustes y el reloj está quieto, se actualiza. */
export function syncIdle(s: Settings) {
  const t = view.t;
  if (!t || t.runningSince !== null || t.elapsedMs > 0 || isActivityTimer(t)) return;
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
    ...(isFocus(t.mode) && !t.startedAt ? { startedAt: new Date(now).toISOString() } : {}),
  };
  delete next.awaySince;
  setT(next, { ask: false, ...(auto ? {} : { finished: null }) });
  // Meditar: un cuenco al empezar (al terminar suena otro).
  if (t.act === 'meditar' && t.elapsedMs === 0) ringNow('cuenco', s.volume * 0.7, false);
  engage(next);
}

function pause() {
  const t = view.t;
  if (!t || t.runningSince === null) return;
  const next: TimerState = { ...t, elapsedMs: elapsedMs(t, Date.now()), runningSince: null, autoChain: 0 };
  delete next.awaySince;
  if (next.flowAskSince) {
    // Pausar cuenta como «estoy aquí».
    delete next.flowAskSince;
    next.flowChecks = (t.flowChecks ?? 0) + 1;
  }
  disengage();
  setT(next);
}

/** Lo que sigue con lo de esta sesión (materia, tema, modo). */
function carry(t: TimerState, done: boolean): Partial<TimerState> {
  return { strict: t.strict, subjectId: t.subjectId, topic: done ? undefined : t.topic, ...(isActivityTimer(t) ? { act: t.act } : {}) };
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
    // Siempre se guarda qué fue (así una versión vieja en otro dispositivo no lo puede borrar sin que se note).
    act: t.act ?? 'estudio',
  });
}

/**
 * 1.4: lectura o ejercicio llegaron a su meta. Suena una vez, avisa y el reloj sigue: el tiempo extra se suma
 * hasta que toques ✓ (o hasta 4 horas).
 */
function reachGoal(t: TimerState) {
  const s = settings();
  if (!s || t.runningSince === null) return;
  const end = t.runningSince + (t.durationMs - t.elapsedMs);
  const a = activityDef(t.act);
  if (s.vibrate) vibrate([300, 150, 300]);
  if (s.notify) void systemNotify(a.done, 'Si sigues, el tiempo extra se suma. Toca ✓ para guardar.');
  sendTimer(null);
  setT({ ...t, overAt: end });
  toast(`${a.emoji} ¡Meta lista! Si sigues, el extra se suma.`, 'reward');
}

function complete(silentBecauseLate = false) {
  const s = settings();
  const t = view.t;
  if (!s || !t) return;
  if (isFocus(t.mode) && t.strict && t.awaySince && Date.now() - t.awaySince > STRICT_AWAY_MS) {
    wither();
    return;
  }
  const end = t.runningSince !== null ? t.runningSince + (t.durationMs - t.elapsedMs) : Date.now();
  const nx = afterFinish(t, s);
  const auto = isAutoNext(t, s);
  const activity = isActivityTimer(t);
  let sessionId: string | undefined;
  let minutes: number | undefined;
  if (isFocus(t.mode)) {
    // Con tiempo extra (lectura, ejercicio) se guarda todo lo que corrió, hasta el tope.
    minutes = hasExtra(t) ? Math.min(elapsedMs(t, Date.now()), EXTRA_CAP_MS) / 60_000 : t.durationMs / 60_000;
    sessionId = record(t, minutes);
  }
  const done = Boolean(isFocus(t.mode) && s.autoCheck);
  disengage(true);
  // La alarma ya estaba programada para este segundo; si no (página dormida), suena ahora. Si la página estuvo
  // dormida y Rachas ya hizo sonar la alarma del teléfono, no suena dos veces.
  const late = Date.now() - end > 3000;
  if (!(late && hasNativeAlarm()) && (!silentBecauseLate || Date.now() - end < 5 * 60_000)) ringNow(alarmOf(t, s), s.volume, s.repeatAlarm && !auto, end);
  if (s.vibrate) vibrate([500, 200, 500, 200, 500]);
  const today = appDay();
  const st = getState();
  if (s.notify && !(late && hasNativeAlarm())) {
    if (activity) {
      const a = activityDef(t.act);
      void systemNotify(a.done, t.act === 'siesta' ? 'El café ya hizo efecto: ¡a darle!' : `+${hm(minutes ?? 0)} de ${a.label.toLowerCase()}.`);
    } else if (isFocus(t.mode)) {
      const tree = st ? treeOf(minutesOn(st, today)) : null;
      void systemNotify('¡Terminó tu sesión! 🌱', `+${hm(minutes ?? 0)}${tree ? ` · Tu arbolito: ${tree.label}` : ''}. Ahora: ${MODE_LABEL[nx.mode]} (${modeMinutes(s, nx.mode)} min).`);
    } else void systemNotify('¡Se acabó la pausa! 📚', `A estudiar: ${s.work} min.`);
  }
  const next = fresh(s, nx.mode, nx.cycle, carry(t, done));
  const finished: Finished = {
    kind: activity ? 'activity' : isFocus(t.mode) ? 'work' : 'break',
    mode: t.mode,
    nextMode: nx.mode,
    ...(activity ? { act: t.act } : {}),
    ...(sessionId ? { sessionId } : {}),
    ...(minutes ? { minutes } : {}),
    ...(t.topic ? { topic: t.topic } : {}),
  };
  const chain = t.autoChain + 1;
  if (auto && !(nx.mode === 'work' && chain > AUTO_CHAIN_LIMIT)) {
    setT(next, { finished: null });
    start(true, chain);
    toast(t.mode === 'work' ? `🌱 +${hm(minutes ?? 0)}. Empieza tu pausa.` : '📚 Empieza tu sesión.', 'reward');
    return;
  }
  setT(next, { finished, ask: auto && nx.mode === 'work' && chain > AUTO_CHAIN_LIMIT });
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
  setT(fresh(s, 'work', t.cycle, carry(t, false)), { finished: { kind: 'withered', mode: 'work', nextMode: 'work', ...(sessionId ? { sessionId } : {}), awaySec: away, ...(t.topic ? { topic: t.topic } : {}) } });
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
    if (save && isFocus(t.mode)) record(t, Math.floor(elapsedMs(t, Date.now()) / 60_000));
    disengage();
    setT(fresh(s, t.mode, t.cycle, carry(t, false)), { finished: null, ask: false });
  },
  /** Saltar a lo siguiente. En trabajo, lo que llevabas (1 min o más) se guarda. */
  skip() {
    const s = settings();
    const t = view.t;
    if (!s || !t) return;
    let next = afterFinish(t, s);
    if (t.mode === 'flow' || isActivityTimer(t)) {
      // Terminar Flow o una actividad: lo que llevas se guarda y queda listo para otra vuelta.
      const m = Math.floor(elapsedMs(t, Date.now()) / 60_000);
      if (m >= 1) record(t, m);
      disengage();
      setT(fresh(s, t.mode, t.cycle, carry(t, false)), { finished: null, ask: false });
      if (m >= 1) {
        const a = activityDef(t.act);
        toast(isActivityTimer(t) ? `${a.emoji} Guardado: +${hm(m)} de ${a.label.toLowerCase()}` : `🌊 Flow guardado: +${hm(m)} 🌱`, 'reward');
      }
      return;
    }
    if (t.mode === 'work') {
      const m = Math.floor(elapsedMs(t, Date.now()) / 60_000);
      if (m >= 1) record(t, m);
      else next = { mode: 'short', cycle: t.cycle };
    }
    disengage();
    setT(fresh(s, next.mode, next.cycle, carry(t, false)), { finished: null, ask: false });
  },
  /** Pomodoro: trabajo, pausas o Flow (vuelve a «Estudio»). */
  setMode(mode: Mode) {
    const s = settings();
    const t = view.t;
    if (!s || !t || t.runningSince !== null) return;
    disengage();
    const keep = carry(t, false);
    delete keep.act;
    setT(fresh(s, mode, t.cycle, { ...keep, strict: isActivityTimer(t) ? s.strict : t.strict }));
  },
  /** Elegir qué vas a hacer: estudio (Pomodoro), lectura, ejercicio, meditar, Anki o café-siesta. */
  setActivity(act: ActivityId) {
    const s = settings();
    const t = view.t;
    if (!s || !t || t.runningSince !== null || (t.act ?? 'estudio') === act) return;
    disengage();
    if (act === 'estudio') {
      setT(fresh(s, 'work', t.cycle, { strict: s.strict, subjectId: t.subjectId ?? s.lastSubjectId }), { finished: null });
      return;
    }
    // Lectura empieza «Libre» (tu libro): si es de la U, eliges la materia.
    const subjectId = act === 'anki' ? t.subjectId : undefined;
    setT(fresh(s, 'work', t.cycle, { act, ...(subjectId ? { subjectId } : {}) }), { finished: null });
  },
  /** Antes de empezar una actividad: cambiar sus minutos (de 5 en 5). */
  setMinutes(min: number) {
    const t = view.t;
    if (!t || t.runningSince !== null || t.elapsedMs > 0 || !isActivityTimer(t)) return;
    setT({ ...t, durationMs: Math.min(240, Math.max(1, Math.round(min))) * 60_000 });
  },
  /** «Hoy es día malo»: las metas de hoy bajan (y la actividad quieta se ajusta). */
  setBadDay(on: boolean) {
    const s = settings();
    if (!s) return;
    const today = appDay();
    const list = (s.badDays ?? []).filter((d) => d !== today);
    if (on) list.push(today);
    actions.updateSettings({ badDays: list.sort().slice(-120) });
    const t = view.t;
    if (t && t.runningSince === null && t.elapsedMs === 0 && isActivityTimer(t) && t.act) setT({ ...t, durationMs: actTarget(s, t.act, on) * 60_000 });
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
      if (t.runningSince !== null && isFocus(t.mode) && t.strict && !t.awaySince) setT({ ...t, awaySince: Date.now() });
      return;
    }
    if (t.runningSince === null) return;
    if (t.awaySince) {
      if (Date.now() - t.awaySince > STRICT_AWAY_MS && isFocus(t.mode) && t.strict) {
        wither();
        return;
      }
      const next: TimerState = { ...t };
      delete next.awaySince;
      setT(next);
    }
    if (remainingMs(t, Date.now()) <= 0) complete();
    else if (wantsAwake(t, s)) void keepScreenOn(true);
  },
  /** Cambiaste el sonido de fondo en Ajustes mientras corre. */
  refreshSound() {
    const t = view.t;
    const s = settings();
    if (!t || !s || t.runningSince === null) return;
    if (isFocus(t.mode) || s.ambientInBreaks) setAmbient(s.ambient, s.ambientVolume);
    else stopAmbient();
  },
  /** Modo Flow: «Sigo» (cuenta otros 50 min). */
  flowContinue() {
    const t = view.t;
    if (!t) return;
    cancelAlarm();
    const next: TimerState = { ...t, flowChecks: (t.flowChecks ?? 0) + 1 };
    delete next.flowAskSince;
    setT(next);
    const s = settings();
    if (s) planNative(next, s);
  },
};

/** Modo Flow: no respondiste en 2 min → se pausa justo en el aviso (lo de después no cuenta). */
function flowTimeout() {
  const t = view.t;
  if (!t || t.runningSince === null) return;
  const at = ((t.flowChecks ?? 0) + 1) * FLOW_CHECK_MS;
  const next: TimerState = { ...t, runningSince: null, elapsedMs: Math.min(at, elapsedMs(t, Date.now())), flowChecks: (t.flowChecks ?? 0) + 1 };
  delete next.flowAskSince;
  delete next.awaySince;
  disengage();
  setT(next);
  toast('Flow en pausa: no respondiste. El rato sin respuesta no cuenta.', 'neutral');
}
