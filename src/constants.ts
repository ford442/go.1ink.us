import type { Category, CategoryButtonStyle } from './types';

// High-level categories. Every project declares exactly one via its explicit
// `category` field in projects.json; the tag lists here only group tags for
// the sidebar's sub-filters and validation — they no longer decide a
// project's category (that made a catch-all bucket out of generic tags).
export const CATEGORIES: Record<Category, string[]> = {
  'Games': ['Game', 'Fun', 'Candy', 'Puzzle', 'Arcade', 'Toy', 'Adventure', 'Interactive'],
  'Music & Audio': ['Audio', 'DAW', 'Music', 'Sound', 'Ambient', 'Relaxation'],
  'Visual/Shaders': ['Graphics', 'Shaders', 'Video', 'Art', 'Visualization', 'Fluid', 'Experiment'],
  'Tools': ['Utility', 'Weather', 'Clock', 'UI', 'Components', 'Design', 'Data', 'Science'],
  'Maps/Exploration': ['Maps', '360', 'Exploration'],
  'External': ['External', 'Portfolio', 'Web', 'Project']
};

export const CATEGORY_ICONS: Record<Category, string> = {
  'Games': '🎮',
  'Music & Audio': '🎧',
  'Visual/Shaders': '🌈',
  'Tools': '🛠️',
  'Maps/Exploration': '🗺️',
  'External': '🔗'
};

export const CATEGORY_THEMES: Record<Category | 'default', string[]> = {
  'Games': ['bg-orange-600/30', 'bg-red-600/30', 'bg-amber-600/20', 'bg-yellow-600/20'],
  'Music & Audio': ['bg-fuchsia-600/30', 'bg-violet-600/30', 'bg-purple-600/20', 'bg-pink-600/20'],
  'Visual/Shaders': ['bg-pink-600/30', 'bg-rose-600/30', 'bg-violet-600/20', 'bg-fuchsia-600/20'],
  'Tools': ['bg-blue-600/30', 'bg-sky-600/30', 'bg-accent-600/20', 'bg-slate-600/20'],
  'Maps/Exploration': ['bg-emerald-600/30', 'bg-lime-600/30', 'bg-green-600/20', 'bg-teal-600/20'],
  'External': ['bg-slate-600/30', 'bg-zinc-600/30', 'bg-gray-600/20', 'bg-stone-600/20'],
  'default': ['bg-blue-600/30', 'bg-purple-600/30', 'bg-pink-600/20', 'bg-accent-600/20']
};

/** Flat set of every tag declared in CATEGORIES — used for project-data validation. */
export const ALL_TAGS = new Set(Object.values(CATEGORIES).flat());

// Pre-calculate tag-to-category mapping for O(1) lookup
export const TAG_TO_CATEGORIES: Record<string, Category[]> = {};
(Object.entries(CATEGORIES) as [Category, string[]][]).forEach(([category, tags]) => {
  tags.forEach(tag => {
    if (!TAG_TO_CATEGORIES[tag]) TAG_TO_CATEGORIES[tag] = [];
    TAG_TO_CATEGORIES[tag].push(category);
  });
});

// Pre-calculate Sets for each category for O(1) tag membership checks
export const CATEGORY_SETS: Record<Category, Set<string>> = {} as Record<Category, Set<string>>;
(Object.entries(CATEGORIES) as [Category, string[]][]).forEach(([category, tags]) => {
  CATEGORY_SETS[category] = new Set(tags);
});

// Styles for active category and tag buttons. Every category shares the
// accent style (one object, so the class strings ship once).
const ACCENT_BUTTON_STYLE: CategoryButtonStyle = {
  activeClass: 'bg-accent-500/80 text-white border-accent-400 shadow-[0_0_15px_rgba(var(--rgb-accent-400),0.5)] scale-105 animate-pulse-glow',
  tagClass: 'bg-accent-500/20 text-accent-200 border-accent-500/50 shadow-[0_0_10px_rgba(var(--rgb-accent-400),0.3)] animate-pulse-glow'
};

export const CATEGORY_BUTTON_STYLES: Record<Category | 'All' | 'Favorites' | 'default', CategoryButtonStyle> = {
  'Games': ACCENT_BUTTON_STYLE,
  'Music & Audio': ACCENT_BUTTON_STYLE,
  'Visual/Shaders': ACCENT_BUTTON_STYLE,
  'Tools': ACCENT_BUTTON_STYLE,
  'Maps/Exploration': ACCENT_BUTTON_STYLE,
  'External': ACCENT_BUTTON_STYLE,
  'All': ACCENT_BUTTON_STYLE,
  'Favorites': {
    activeClass: 'bg-pink-500/80 text-white border-pink-400 shadow-[0_0_15px_rgba(236,72,153,0.5)] scale-105 animate-pulse-glow',
    tagClass: 'bg-pink-500/20 text-pink-200 border-pink-500/50 shadow-[0_0_10px_rgba(236,72,153,0.3)] animate-pulse-glow'
  },
  'default': ACCENT_BUTTON_STYLE
};
