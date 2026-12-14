import type { Project } from '../types';

export type BadgeVariant = 'card' | 'modal';

interface BadgeSizeStyles {
  wrap: string;
  status: string;
  dot: string;
  label: string;
  year: string;
  featured: string;
}

export interface BadgeProps {
  project: Project;
  variant?: BadgeVariant;
  className?: string;
}

export const badgeStyles: Record<BadgeVariant, BadgeSizeStyles> = {
  card: {
    wrap: 'flex flex-col gap-1',
    status: 'flex items-center gap-1.5 bg-black/60 backdrop-blur-md px-2 py-1 rounded border',
    dot: 'w-1.5 h-1.5 rounded-full',
    label: 'text-[9px] font-mono font-bold tracking-wider',
    year: 'text-[9px] font-mono text-gray-400 bg-black/40 backdrop-blur-md px-1.5 py-0.5 rounded border border-white/5 w-fit',
    featured: 'text-[9px] font-mono font-bold text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30 w-fit tracking-wider',
  },
  modal: {
    wrap: 'flex flex-wrap items-center gap-2',
    status: 'flex items-center gap-1.5 px-2 py-0.5 rounded border',
    dot: 'w-2 h-2 rounded-full',
    label: 'text-xs font-mono tracking-wider',
    year: 'text-xs font-mono text-gray-400 bg-white/5 px-2 py-0.5 rounded border border-white/10',
    featured: 'text-xs font-mono font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30 tracking-wider',
  },
};
