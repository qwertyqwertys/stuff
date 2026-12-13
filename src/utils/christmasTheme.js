export const CHRISTMAS_THEME_STORAGE_KEY = 'capy-christmas-theme';
export const CHRISTMAS_THEME_EVENT = 'capy-christmas-theme-updated';
export const CHRISTMAS_RED = '#dc2626';
export const CHRISTMAS_GREEN = '#22c55e';
const DEFAULT_ACCENT = '#38bdf8';

export function isPastChristmasCutoff(date = new Date()) {
  // JS months are 0-indexed: 11 = December
  return date.getMonth() === 11 && date.getDate() >= 26;
}

export function readChristmasTheme(date = new Date()) {
  if (isPastChristmasCutoff(date)) {
    try {
      localStorage.setItem(CHRISTMAS_THEME_STORAGE_KEY, 'false');
    } catch {}
    return false;
  }

  try {
    const saved = localStorage.getItem(CHRISTMAS_THEME_STORAGE_KEY);
    if (saved === null) return true; // ON by default before Dec 26
    return saved === 'true';
  } catch {
    return true;
  }
}

export function applyChristmasThemeDom(enabled, fallbackColor) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const active = Boolean(enabled) && !isPastChristmasCutoff();

  root.classList.toggle('christmas-theme', active);
  root.classList.toggle('christmas-theme-active', active);

  if (active) {
    root.style.setProperty('--theme', CHRISTMAS_RED);
  } else {
    let savedColor = fallbackColor;
    if (!savedColor) {
      try {
        savedColor =
          localStorage.getItem('capy-custom-theme-color') ||
          localStorage.getItem('capy-theme') ||
          DEFAULT_ACCENT;
      } catch {
        savedColor = DEFAULT_ACCENT;
      }
    }
    root.style.setProperty('--theme', savedColor || DEFAULT_ACCENT);
  }
}

export function setChristmasTheme(enabled, fallbackColor) {
  const shouldEnable = Boolean(enabled) && !isPastChristmasCutoff();
  try {
    localStorage.setItem(CHRISTMAS_THEME_STORAGE_KEY, String(shouldEnable));
  } catch {}

  applyChristmasThemeDom(shouldEnable, fallbackColor);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(CHRISTMAS_THEME_EVENT, {
        detail: { enabled: shouldEnable },
      })
    );
  }

  return shouldEnable;
}
