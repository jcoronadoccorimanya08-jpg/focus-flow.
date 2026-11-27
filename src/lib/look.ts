/** El tema también se guarda sin cifrar (solo eso) para que la app abra ya con su color. */
import type { ThemeName } from './types';

const KEY = 'focusflow.theme';
const COLORS: Record<ThemeName, string> = { oscuro: '#0B0C0E', luz: '#F4F5F7', medianoche: '#0A1020', arena: '#F3EDE1' };

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLORS[theme]);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* sin preferencias */
  }
}

export function savedTheme(): ThemeName {
  try {
    const t = localStorage.getItem(KEY);
    if (t === 'oscuro' || t === 'luz' || t === 'medianoche' || t === 'arena') return t;
  } catch {
    /* nada */
  }
  return 'oscuro';
}
