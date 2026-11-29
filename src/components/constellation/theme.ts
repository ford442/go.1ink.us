import type { ThemeId } from '../../types';

const THEME_COLORS: Record<ThemeId, string> = {
  cyan: '#2dd4bf',
  purple: '#c084fc',
  emerald: '#34d399',
  gold: '#fbbf24',
};

export function themeAccent(theme: ThemeId) {
  return THEME_COLORS[theme] ?? THEME_COLORS.cyan;
}
