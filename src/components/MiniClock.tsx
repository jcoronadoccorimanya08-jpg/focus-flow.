/**
 * Mini reloj flotante (laptop): una ventanita que queda encima de tus otras ventanas mientras lees tus PDF o
 * haces tus resúmenes. Usa «Document Picture-in-Picture» de Chrome y Edge; en el celular no existe (ahí suena
 * la alarma de Rachas). Muestra el mismo reloj y deja pausar o seguir.
 */
import { useEffect, useState } from 'react';
import { activityDef } from '../lib/config';
import { elapsedMs, FLOW_CHECK_MS, isActivityTimer, remainingMs } from '../lib/engine';
import { timer, timerLabel, useTimer } from '../lib/timer';
import type { Settings } from '../lib/types';
import { FlipClock } from './FlipClock';

interface DocPip {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  window: Window | null;
}

const api = (): DocPip | null => (typeof window !== 'undefined' && 'documentPictureInPicture' in window ? (window as unknown as { documentPictureInPicture: DocPip }).documentPictureInPicture : null);

export const canMiniClock = (): boolean => Boolean(api());

/** Abre y cierra la ventanita. Le copia los estilos y el tema de la app (son del mismo sitio). */
export function useMiniClock(): { win: Window | null; open: () => Promise<void>; close: () => void } {
  const [win, setWin] = useState<Window | null>(null);
  async function open() {
    const pip = api();
    if (!pip) return;
    if (pip.window) {
      setWin(pip.window);
      return;
    }
    const w = await pip.requestWindow({ width: 320, height: 210 });
    for (const node of document.querySelectorAll('link[rel="stylesheet"], style')) w.document.head.appendChild(node.cloneNode(true));
    for (const a of Array.from(document.documentElement.attributes)) w.document.documentElement.setAttribute(a.name, a.value);
    w.document.body.className = 'mini-body';
    w.document.title = 'Focus Flow';
    w.addEventListener('pagehide', () => setWin(null));
    setWin(w);
  }
  function close() {
    win?.close();
    setWin(null);
  }
  // Si cambias el tema con la ventanita abierta, la ventanita también cambia.
  useEffect(() => {
    if (!win) return;
    const obs = new MutationObserver(() => {
      for (const a of Array.from(document.documentElement.attributes)) win.document.documentElement.setAttribute(a.name, a.value);
    });
    obs.observe(document.documentElement, { attributes: true });
    return () => obs.disconnect();
  }, [win]);
  return { win, open, close };
}

/** Lo que se ve en la ventanita. Su propio reloj (de la ventanita, que sí está a la vista) la mantiene al día. */
export function MiniClock({ win, s }: { win: Window; s: Settings }) {
  const { t } = useTimer();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = win.setInterval(() => setNow(Date.now()), 250);
    return () => win.clearInterval(id);
  }, [win]);
  if (!t) return null;
  const running = t.runningSince !== null;
  const flow = t.mode === 'flow';
  const ran = elapsedMs(t, now);
  const rem = remainingMs(t, now);
  const progress = flow ? (ran % FLOW_CHECK_MS) / FLOW_CHECK_MS : t.durationMs ? Math.min(1, ran / t.durationMs) : 0;
  const emoji = isActivityTimer(t) ? activityDef(t.act).emoji : flow ? '🌊' : t.mode === 'work' ? '📚' : '☕';
  return (
    <div className={`mini ${running ? 'running' : ''}`}>
      <div className="mini-label">
        {emoji} {timerLabel(t)}
        {!running && t.elapsedMs > 0 ? ' · en pausa' : ''}
      </div>
      <FlipClock ms={flow ? ran : rem} up={flow} flip={s.flip} label={timerLabel(t)} />
      <div className="clock-bar" aria-hidden="true">
        <i style={{ width: `${progress * 100}%` }} />
      </div>
      <button type="button" className="btn primary mini-btn" onClick={() => timer.toggle()}>
        {running ? '⏸ Pausa' : t.elapsedMs > 0 ? '▶ Seguir' : '▶ Inicio'}
      </button>
    </div>
  );
}
