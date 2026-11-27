/**
 * Respaldo como texto (.txt): Chrome en Android no comparte .json, pero sí .txt (Drive, WhatsApp, Archivos).
 * Tiene tus sesiones, materias y ajustes (sin tu código de sincronización).
 */
import { todayISO } from './dates';
import { sanitizeState } from './sanitize';
import type { AppState } from './types';

const APP_ID = 'focusflow';

export function backupFileName(): string {
  return `focusflow-${todayISO()}.txt`;
}

export function serializeBackup(state: AppState): string {
  const settings = { ...state.settings };
  delete settings.syncCode;
  return JSON.stringify({ app: APP_ID, kind: 'backup', schema: 1, exportedAt: new Date().toISOString(), state: { ...state, settings } });
}

/**
 * Lee el JSON de un archivo o de un texto pegado, tolerando lo que se cuela al copiar: caracteres invisibles,
 * texto antes o después de las llaves y, si con eso no basta, espacios raros y comillas tipográficas.
 * Si solo se pegó el nombre del archivo, lo dice con claridad.
 */
export function readLooseJSON(text: string, invalid: string): unknown {
  const clean = text.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').trim();
  const a = clean.indexOf('{');
  const b = clean.lastIndexOf('}');
  if (a < 0 || b <= a) {
    if (/\.(txt|json)\s*\.*$/i.test(clean) || /configuraci[oó]n|respaldo/i.test(clean)) throw new Error('Pegaste solo el nombre del archivo. Copia todo su texto (empieza con «{») o elige el archivo con el botón de cargar.');
    throw new Error(invalid);
  }
  const body = clean.slice(a, b + 1);
  const spaces = body.replace(/[\u00a0\u2007\u202f]/g, ' ');
  // Primero tal cual; después con espacios normales; al final, también con comillas rectas.
  for (const candidate of [body, spaces, spaces.replace(/[\u201c-\u201f\u2033]/g, '"')]) {
    try {
      return JSON.parse(candidate);
    } catch {
      /* sigue con el siguiente intento */
    }
  }
  throw new Error(invalid);
}

/** Lee un respaldo de Focus Flow. Lanza un Error claro si no sirve. */
export function parseBackup(text: string): AppState {
  const o = readLooseJSON(text, 'El texto no es válido.') as Record<string, unknown> | null;
  if (!o || o.app !== APP_ID) throw new Error('Este archivo no es de Focus Flow.');
  const st = sanitizeState(o.state);
  if (o.kind !== 'backup' || !st) throw new Error('Este respaldo está dañado.');
  return st;
}

function textFile(text: string, name = backupFileName()): File {
  return new File([text], name, { type: 'text/plain' });
}

export function canShareFiles(): boolean {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [textFile('{}')] });
  } catch {
    return false;
  }
}

export async function shareBackupText(text: string, name?: string): Promise<'shared' | 'cancelled'> {
  try {
    await navigator.share({ files: [textFile(text, name)], title: 'Respaldo de Focus Flow' });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    throw err;
  }
}

export function downloadBackupText(text: string, name?: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name ?? backupFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
