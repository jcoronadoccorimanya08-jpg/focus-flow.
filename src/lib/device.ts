/** Lo del dispositivo: avisos del sistema, pantalla siempre encendida y vibración. */

export function notifySupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function askNotify(): Promise<boolean> {
  if (!notifySupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/** Aviso del sistema (aunque estés en otra ventana o app). */
export async function systemNotify(title: string, body: string): Promise<void> {
  if (!notifySupported() || Notification.permission !== 'granted') return;
  const opts: NotificationOptions & { renotify?: boolean; requireInteraction?: boolean; vibrate?: number[] } = {
    body,
    tag: 'focusflow',
    renotify: true,
    requireInteraction: true,
    icon: `${import.meta.env.BASE_URL}icons/icon-192.png`,
    badge: `${import.meta.env.BASE_URL}icons/icon-192.png`,
    vibrate: [400, 200, 400, 200, 400],
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, opts);
    else new Notification(title, opts);
  } catch {
    try {
      new Notification(title, opts);
    } catch {
      /* sin aviso */
    }
  }
}

let lock: WakeLockSentinel | null = null;

/** Mantiene la pantalla encendida mientras corre el reloj (si el navegador lo permite). */
export async function keepScreenOn(on: boolean): Promise<void> {
  try {
    if (on) {
      if (lock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => {
        lock = null;
      });
    } else if (lock) {
      const l = lock;
      lock = null;
      await l.release();
    }
  } catch {
    lock = null;
  }
}

export function vibrate(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* sin vibración */
  }
}

export function isFullscreen(): boolean {
  return Boolean(document.fullscreenElement);
}

export async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    /* sin pantalla completa */
  }
}
