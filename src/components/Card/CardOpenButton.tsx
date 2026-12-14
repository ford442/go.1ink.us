import soundSystem from '../../lib/SoundSystem';
import { trackProjectLaunch } from '../../lib/trackEvent';
import type { Project } from '../../types';

type OpenButtonVariant = 'grid' | 'compact' | 'inline';

// 'grid' / 'compact' are full-width buttons under the tags; 'inline' is the
// small link that sits in the list/matrix rows' action column.
const VARIANTS: Record<OpenButtonVariant, string> = {
  grid: 'mt-3 w-full px-4 py-2.5 rounded-lg text-sm tracking-widest',
  compact: 'mt-2 w-full px-3 py-1.5 rounded-lg text-[11px] tracking-wider',
  inline: 'px-2.5 py-1 rounded-md text-[11px] tracking-wider',
};

interface CardOpenButtonProps {
  variant?: OpenButtonVariant;
  project: Project;
}

// Direct "Open" link: goes straight to the app (new tab) without the Quick View
// modal. A real anchor, so middle-click / copy-link / "open in new tab" work.
// Sits above the card's full-size details overlay (z-20, pointer-events-auto).
export default function CardOpenButton({ variant = 'grid', project }: CardOpenButtonProps) {
  return (
    <a
      href={project.url}
      target="_blank"
      rel="noopener noreferrer"
      draggable={false}
      aria-label={`Open ${project.title} (opens in a new tab)`}
      onClick={(e) => {
        // The card itself opens the Quick View; this link must not.
        e.stopPropagation();
        soundSystem.playClick();
        trackProjectLaunch(project.id, 'card');
      }}
      className={`${VARIANTS[variant]} relative z-20 pointer-events-auto overflow-hidden inline-flex items-center justify-center gap-2 shrink-0 font-mono font-bold uppercase bg-accent-500/20 text-accent-200 border border-accent-400/50 hover:bg-accent-500/40 hover:text-white hover:border-accent-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-300 transition-colors duration-200`}
    >
      Open
      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
      </svg>
    </a>
  );
}
