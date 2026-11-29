/** Sincronización de esta app (ver sync.ts). */
import { applyRemoteState, onCommit, realStateForSync, setSyncCode } from './store';
import { keepNewFields } from './compat';
import { createSync } from './sync';
import type { AppState } from './types';

export const sync = createSync<AppState>({
  app: 'focusflow',
  getState: realStateForSync,
  getCode: (s) => s.settings.syncCode,
  // Tu código se queda (si llegó otro estado, igual sigue usando el mismo código).
  // Lo nuevo de la 1.3 se recupera si llegó desde una versión vieja (compat.ts).
  applyRemote: (remote) => {
    const local = realStateForSync();
    const s = keepNewFields(remote, local);
    applyRemoteState({ ...s, settings: { ...s.settings, syncCode: local?.settings.syncCode ?? s.settings.syncCode } });
  },
  hasData: (s) => s.sessions.length > 0,
  onCommit,
});

/** Primer dispositivo: crea la caja con lo de aquí. */
export function linkSync(code: string) {
  sync.reset();
  setSyncCode(code);
  void sync.syncNow();
}

/** Otro dispositivo: solo se vincula si con ese código ya hay algo (si no, lo escribiste mal). */
export async function joinSync(code: string): Promise<boolean> {
  if (!(await sync.exists(code))) return false;
  linkSync(code);
  return true;
}

export const syncCardProps = {
  onSet: linkSync,
  onJoin: joinSync,
  onOff: () => unlinkSync(),
  onNow: () => void sync.syncNow(),
  onChoose: (pick: 'cloud' | 'mine') => void sync.choose(pick),
  onUndo: () => void sync.undo(),
  onDropUndo: () => sync.dropUndo(),
};

export function unlinkSync() {
  setSyncCode(undefined);
  sync.reset();
}
