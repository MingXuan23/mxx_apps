export type ThemeMode = 'light' | 'dark' | 'system';

export interface UserProfile {
  displayName: string;
}

const THEME_KEY = 'mxx:sys:theme';
const PROFILE_KEY = 'mxx:sys:profile';

export function getThemePreference(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'system';
}

export function setThemePreference(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // Ignore storage access errors
  }
  applyTheme(mode);
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
}

export function getUserProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      if (typeof parsed.displayName === 'string' && parsed.displayName.trim()) {
        return { displayName: parsed.displayName.trim() };
      }
    }
  } catch {
    // Fall back to default profile
  }
  return { displayName: 'Player' };
}

export function setUserProfile(profile: UserProfile): void {
  const cleanName = profile.displayName.trim() || 'Player';
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ displayName: cleanName }));
  } catch {
    // Ignore storage access errors
  }
}
