export const CHRISTMAS_THEME_STORAGE_KEY = 'capy-christmas-theme';
export const CHRISTMAS_THEME_EVENT = 'capy-christmas-theme-changed';

export function readChristmasTheme() {
  try {
    return localStorage.getItem(CHRISTMAS_THEME_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function applyChristmasThemeToDom(enabled) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('christmas-theme', Boolean(enabled));
}

export function setChristmasTheme(enabled) {
  const next = Boolean(enabled);
  try {
    localStorage.setItem(CHRISTMAS_THEME_STORAGE_KEY, String(next));
  } catch {}

  applyChristmasThemeToDom(next);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(CHRISTMAS_THEME_EVENT, { detail: { enabled: next } })
    );
  }
}
