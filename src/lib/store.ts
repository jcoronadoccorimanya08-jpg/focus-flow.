/**
 * Tus datos de Focus Flow. Se guardan SOLO cifrados en este dispositivo (AES-GCM con una llave al azar que
 * vive en el navegador y no se puede sacar). No hay patrón: abre al instante. Al sincronizar, viajan cifrados
 * otra vez con tu código.
 */
import { useSyncExternalStore } from 'react';
import { createStore, get, set as idbSet, type UseStore } from 'idb-keyval';
import { defaultSettings } from './config';
import { decryptJSON, encryptJSON } from './crypto';
import { appDay } from './dates';
import { newId, sanitizeState, sanitizeTimer } from './sanitize';
import type { AppState, Session, Settings, Subject, TimerState } from './types';

export type Phase = 'loading' | 'ready';

interface Snapshot {
  phase: Phase;
  state: AppState | null;
}

let snap: Snapshot = { phase: 'loading', state: null };
const listeners = new Set<() => void>();
const commitListeners = new Set<(s: AppState, remote: boolean) => void>();
let applyingRemote = false;

function emit(next: Partial<Snapshot>) {
  snap = { ...snap, ...next };
  for (const l of listeners) l();
}

export function useStore(): Snapshot {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snap,
    () => snap,
  );
}

export function getState(): AppState | null {
  return snap.state;
}

// ---------------------------------------------------------------- Guardado cifrado

let db: UseStore | null = null;
let key: CryptoKey | null = null;
const memory = new Map<string, unknown>();

function store(): UseStore | null {
  if (db) return db;
  try {
    if (typeof indexedDB === 'undefined') return null;
    db = createStore('focusflow-v1', 'kv');
    return db;
  } catch {
    return null;
  }
}

async function read(k: string): Promise<unknown> {
  const s = store();
  if (!s) return memory.get(k);
  try {
    return await get(k, s);
  } catch {
    return memory.get(k);
  }
}

async function write(k: string, v: unknown): Promise<void> {
  memory.set(k, v);
  const s = store();
  if (!s) return;
  try {
    await idbSet(k, v, s);
  } catch {
    /* sin espacio: queda en memoria y se sincroniza igual */
  }
}

/** La llave de este dispositivo: al azar, no extraíble (ni siquiera la app la puede leer). */
async function deviceKey(): Promise<CryptoKey> {
  if (key) return key;
  const saved = await read('key');
  if (saved instanceof CryptoKey) return (key = saved);
  key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  await write('key', key);
  return key;
}

export async function readSealed<T>(name: string): Promise<T | null> {
  const w = await read(name);
  if (!w) return null;
  try {
    return (await decryptJSON(await deviceKey(), w as { iv: string; ct: string })) as T;
  } catch {
    return null;
  }
}

export async function writeSealed(name: string, data: unknown): Promise<void> {
  await write(name, await encryptJSON(await deviceKey(), data));
}

let persistTimer: ReturnType<typeof setTimeout> | undefined;
let saving: Promise<void> = Promise.resolve();
function persist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    const s = snap.state;
    if (s) saving = saving.then(() => writeSealed('state', s));
  }, 250);
}

export function flush(): Promise<void> {
  clearTimeout(persistTimer);
  const s = snap.state;
  if (s) saving = saving.then(() => writeSealed('state', s));
  return saving;
}

export function initialState(now: Date = new Date()): AppState {
  return { schema: 1, settings: defaultSettings(appDay(now), now.toISOString()), subjects: [], sessions: [] };
}

export async function initStore(): Promise<void> {
  const saved = await readSealed<unknown>('state');
  const state = sanitizeState(saved) ?? initialState();
  emit({ phase: 'ready', state });
  if (!saved) persist();
}

export async function loadTimer(s: Settings): Promise<TimerState | null> {
  return sanitizeTimer(await readSealed<unknown>('timer'), s);
}

export function saveTimer(t: TimerState): void {
  void writeSealed('timer', t);
}

// ---------------------------------------------------------------- Cambios

export function onCommit(cb: (s: AppState, remote: boolean) => void): () => void {
  commitListeners.add(cb);
  return () => commitListeners.delete(cb);
}

function commit(next: AppState) {
  emit({ state: next });
  persist();
  for (const l of commitListeners) l(next, applyingRemote);
}

function update(fn: (s: AppState) => AppState) {
  const s = snap.state;
  if (!s) return;
  const next = fn(s);
  if (next !== s) commit(next);
}

/** Lo que llegó de tu otro dispositivo: se guarda aquí sin volver a subirlo. */
export function applyRemoteState(next: AppState) {
  const clean = sanitizeState(next);
  if (!clean || snap.phase !== 'ready') return;
  applyingRemote = true;
  try {
    commit(clean);
  } finally {
    applyingRemote = false;
  }
}

export function realStateForSync(): AppState | null {
  return snap.phase === 'ready' ? snap.state : null;
}

export function setSyncCode(code: string | undefined) {
  update((s) => {
    const settings = { ...s.settings };
    if (code) settings.syncCode = code;
    else delete settings.syncCode;
    return { ...s, settings };
  });
}

/** Reemplaza tus datos por los de un respaldo (tu código de sincronización se queda). */
export function replaceState(next: AppState) {
  const code = snap.state?.settings.syncCode;
  const settings = { ...next.settings };
  if (code) settings.syncCode = code;
  else delete settings.syncCode;
  commit({ ...next, settings });
}

let lastDeleted: Session | null = null;

export const actions = {
  updateSettings(patch: Partial<Settings>) {
    update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
  },
  resetSettings() {
    update((s) => {
      const d = defaultSettings(s.settings.startDate, s.settings.createdAt);
      return { ...s, settings: { ...d, ...(s.settings.syncCode ? { syncCode: s.settings.syncCode } : {}), ...(s.settings.lastSubjectId ? { lastSubjectId: s.settings.lastSubjectId } : {}) } };
    });
  },

  addSubject(name: string, color: number): string {
    const id = newId();
    update((s) => ({ ...s, subjects: [...s.subjects, { id, name: name.trim().slice(0, 40), color }] }));
    return id;
  },
  updateSubject(id: string, patch: Partial<Omit<Subject, 'id'>>) {
    update((s) => ({ ...s, subjects: s.subjects.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  },

  addSession(x: Omit<Session, 'id'>): string {
    const id = newId();
    update((s) => ({ ...s, sessions: [...s.sessions, { ...x, id }] }));
    return id;
  },
  /** Corregir: los minutos que de verdad estudiaste, el tema, la materia, si lo terminaste. */
  updateSession(id: string, patch: Partial<Pick<Session, 'minutes' | 'topic' | 'subjectId' | 'done' | 'withered'>>) {
    update((s) => ({
      ...s,
      sessions: s.sessions.map((x) => {
        if (x.id !== id) return x;
        const next: Session = { ...x, ...patch };
        if (patch.minutes !== undefined && patch.minutes !== x.minutes) next.edited = true;
        if (!next.topic) delete next.topic;
        if (!next.subjectId) delete next.subjectId;
        if (!next.done) delete next.done;
        if (!next.withered) delete next.withered;
        return next;
      }),
    }));
  },
  deleteSession(id: string) {
    update((s) => {
      lastDeleted = s.sessions.find((x) => x.id === id) ?? null;
      return { ...s, sessions: s.sessions.filter((x) => x.id !== id) };
    });
  },
  undoDelete(): boolean {
    const d = lastDeleted;
    lastDeleted = null;
    if (!d) return false;
    update((s) => ({ ...s, sessions: [...s.sessions, d] }));
    return true;
  },
};
