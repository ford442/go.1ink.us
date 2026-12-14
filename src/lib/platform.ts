interface NavigatorWithUserAgentData extends Navigator {
  userAgentData?: { platform?: string };
}

/**
 * Label for the primary shortcut modifier: `⌘` on Apple platforms, `Ctrl`
 * elsewhere. Prefers `userAgentData.platform` (Chromium) and falls back to the
 * legacy `navigator.platform`, which Safari and Firefox still expose.
 */
export function shortcutModifierLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl';
  const nav = navigator as NavigatorWithUserAgentData;
  return /mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform || nav.platform || '') ? '⌘' : 'Ctrl';
}
