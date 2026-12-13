/**
 * Versiones viejas en tu otro dispositivo. Si la laptop o la tablet todavía no se actualizaron, al sincronizar
 * mandan tus sesiones sin lo nuevo de la 1.3 (de qué actividad era cada una, tus días malos, tus metas por
 * actividad). Antes de usar lo que llega, se recupera eso de lo que ya había aquí: nada se pierde.
 *
 * Funciona porque la 1.3 nunca borra esos campos: cada sesión nueva guarda su actividad (también «estudio») y
 * los días malos y las metas se guardan aunque queden vacíos.
 */
import type { AppState, Settings } from './types';

const NEW_SETTINGS = ['badDays', 'actGoals', 'restSec', 'goals14'] as const satisfies readonly (keyof Settings)[];

export function keepNewFields(remote: AppState, local: AppState | null | undefined): AppState {
  if (!local) return remote;
  const acts = new Map(local.sessions.filter((x) => x.act).map((x) => [x.id, x.act!]));
  let touched = false;
  const sessions = remote.sessions.map((x) => {
    if (x.act || !acts.has(x.id)) return x;
    touched = true;
    return { ...x, act: acts.get(x.id) };
  });
  const settings: Settings = { ...remote.settings };
  for (const k of NEW_SETTINGS) {
    if (settings[k] === undefined && local.settings[k] !== undefined) {
      (settings as unknown as Record<string, unknown>)[k] = local.settings[k];
      touched = true;
    }
  }
  return touched ? { ...remote, settings, sessions } : remote;
}
