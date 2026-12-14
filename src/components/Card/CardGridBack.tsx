import soundSystem from '../../lib/SoundSystem';
import type { CSSProperties } from 'react';
import type { Project } from '../../types';

const backShellClass =
  'absolute inset-0 h-full w-full flex flex-col rounded-xl border border-accent-500/50 overflow-hidden backdrop-blur-xl bg-black/95 z-20 shadow-[inset_0_0_30px_rgba(var(--rgb-accent-400),0.15),0_0_20px_rgba(var(--rgb-accent-400),0.3)]';

const backFaceStyle: CSSProperties = {
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
  transform: 'rotateY(180deg)',
};

interface CardGridBackProps {
  project: Project;
  isFlipped: boolean;
  onClose: () => void;
}

// Back face of the grid card (flipped via CardGrid's isFlipped state):
// raw JSON payload + simulated diagnostics readout.
export default function CardGridBack({ project, isFlipped, onClose }: CardGridBackProps) {
  if (!isFlipped) {
    return (
      <div
        className={`${backShellClass} pointer-events-none`}
        style={backFaceStyle}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      className={`${backShellClass} pointer-events-auto`}
      style={backFaceStyle}
      role="group"
      aria-label={`Diagnostics for ${project.title}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between p-3 border-b border-accent-500/30 bg-accent-900/30">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-accent-400 animate-pulse shadow-[0_0_8px_rgba(var(--rgb-accent-400),0.8)]" />
          <span className="text-xs font-mono text-accent-300 font-bold tracking-widest uppercase">SYS_DIAGNOSTICS</span>
        </div>
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); soundSystem.playClick(); }}
          className="p-1.5 rounded-md hover:bg-white/10 text-gray-300 hover:text-white transition-colors"
          title="Return to Interface"
          aria-label="Return to card front"
          data-testid="close-diagnostics"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
          </svg>
        </button>
      </div>

      {/*
        The raw JSON dump and the simulated readout are visual flavor: read aloud
        they are a wall of noise (and the metrics are not real measurements), so
        they are aria-hidden. Only the real changelog line stays exposed. The
        scroller is still focusable so keyboard users can scroll the payload.
      */}
      <div
        className="p-4 flex-1 overflow-y-auto scrollbar-hide"
        tabIndex={0}
        role="region"
        aria-label="Raw record and simulated diagnostics (visual only)"
      >
        <pre aria-hidden="true" className="text-[10px] sm:text-xs font-mono text-accent-100/80 whitespace-pre-wrap break-all">
          <span className="text-pink-400">const</span> <span className="text-blue-300">target_payload</span> = {JSON.stringify(project, null, 2)}
        </pre>

        <div className="mt-6 pt-4 border-t border-white/10 text-[10px] font-mono text-gray-400">
          <div aria-hidden="true">&gt; ALLOCATION: {Math.floor((project.id * 17.3) % 500) + 100} MB</div>
          <div aria-hidden="true">&gt; CPU_LOAD: {((project.id * 3.14) % 5).toFixed(2)}%</div>
          <div aria-hidden="true">&gt; ENCRYPTION: SHA-256 (VALID)</div>
          {project.changelog && (
            <div className="mt-2 text-accent-300">
              <span className="text-accent-400 font-bold">&gt; LATEST_PATCH:</span> {project.changelog}
            </div>
          )}
          <div aria-hidden="true" className="mt-2 text-accent-400/70 animate-pulse">AWAITING FURTHER COMMANDS_</div>
        </div>
      </div>

      <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-30 z-[6]" aria-hidden="true">
        <div className="scanline" style={{ animationDuration: '3s' }} />
      </div>
    </div>
  );
}
