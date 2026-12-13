export const CHRISTMAS_THEME_STORAGE_KEY = 'capy-christmas-theme';
export const CHRISTMAS_THEME_EVENT = 'capy-christmas-theme-changed';
export const CHRISTMAS_RED = '#dc2626';
export const CHRISTMAS_GREEN = '#16a34a';

export function readChristmasTheme() {
  try {
    return localStorage.getItem(CHRISTMAS_THEME_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function applyChristmasThemeDom(enabled) {
  if (typeof document === 'undefined') return;
  const active = Boolean(enabled);
  document.documentElement.classList.toggle('christmas-theme', active);
  if (active) {
    document.documentElement.style.setProperty('--theme', CHRISTMAS_RED);
    document.documentElement.style.setProperty('--theme-secondary', CHRISTMAS_GREEN);
  }
}

export function setChristmasTheme(enabled, fallbackThemeColor) {
  const next = Boolean(enabled);
  try {
    localStorage.setItem(CHRISTMAS_THEME_STORAGE_KEY, String(next));
  } catch {}

  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('christmas-theme', next);
    if (next) {
      document.documentElement.style.setProperty('--theme', CHRISTMAS_RED);
      document.documentElement.style.setProperty('--theme-secondary', CHRISTMAS_GREEN);
    } else if (fallbackThemeColor) {
      document.documentElement.style.setProperty('--theme', fallbackThemeColor);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(CHRISTMAS_THEME_EVENT, { detail: { enabled: next } })
    );
  }
}
