import { ProjectImage } from '../ProjectImage';
import type { Project } from '../../types';

interface CardMediaProps {
  variant?: 'matrix' | 'compact' | 'dense' | 'grid' | string;
  project: Project;
  imageLoaded: boolean;
  setImageLoaded: (loaded: boolean) => void;
  // Only the 'matrix' and 'compact'/'dense' variants render an error state.
  imageError?: boolean;
  setImageError?: (error: boolean) => void;
  isVisible?: boolean;
  isHoverDelayed?: boolean;
  isSelected?: boolean;
}

// Project image area with skeleton loader and RGB-glitch hover overlay.
// `variant="grid"` renders the full-height hero image (with hover-delayed
// zoom); `variant="matrix"` renders the small thumbnail (gated on
// `isVisible` from the intersection observer, and tolerant of load errors).
export default function CardMedia({
  variant,
  project,
  imageLoaded,
  setImageLoaded,
  imageError,
  setImageError,
  isVisible,
  isHoverDelayed,
  isSelected
}: CardMediaProps) {
  if (variant === 'matrix') {
    return (
      <div className="w-20 h-14 rounded border border-white/10 tinted-glass shifting-glass overflow-hidden shrink-0 relative z-10 pointer-events-none group-hover:gold-glow transition-colors duration-300">
        {(!imageLoaded || !isVisible) && project.image && !imageError && (
          <div className="absolute inset-0 flex items-center justify-center tinted-glass animate-shimmer z-10 overflow-hidden">
            <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'linear-gradient(to right, rgba(var(--rgb-accent-400), 0.3) 1px, transparent 1px), linear-gradient(to bottom, rgba(var(--rgb-accent-400), 0.3) 1px, transparent 1px)', backgroundSize: '10px 10px' }}></div>
            <div className="w-1.5 h-1.5 bg-accent-400 animate-pulse shadow-[0_0_10px_rgba(var(--rgb-accent-400),0.8)] relative z-10"></div>
          </div>
        )}
        {project.image && !imageError ? (
          isVisible && (
            <>
              <ProjectImage
                imagePath={project.image}
                profile="thumb"
                alt={project.title}
                loading="lazy"
                onLoad={() => setImageLoaded(true)}
                onError={() => {
                  setImageError?.(true);
                  setImageLoaded(true);
                }}
                className={`w-full h-full object-cover transition-all duration-700 ${imageLoaded ? 'opacity-90 brightness-125 blur-0 scale-100' : 'opacity-0 blur-sm scale-105'} group-hover:opacity-100`}
                pictureClassName="block w-full h-full"
                style={{ viewTransitionName: isSelected ? 'none' : `project-image-${project.id}` }}
              />
              <ProjectImage
                imagePath={project.image}
                profile="thumb"
                alt=""
                loading="lazy"
                className={`w-full h-full object-cover mix-blend-screen transition-all duration-700 group-hover:animate-image-glitch ${imageLoaded ? 'opacity-0 group-hover:opacity-60' : 'opacity-0'}`}
                pictureClassName="absolute inset-0"
                style={{ filter: 'drop-shadow(2px 0 0 rgba(255,0,0,1)) drop-shadow(-2px 0 0 rgba(0,255,255,1))' }}
              />
            </>
          )
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xl bg-gradient-to-br from-indigo-900/50 to-purple-900/50 transform transition-transform duration-300 group-hover:scale-110">
            {project.icon}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'compact' || variant === 'dense') {
    if (!project.image || imageError) {
      return (
        <div className="h-28 sm:h-32 bg-gradient-to-br from-indigo-900/50 to-purple-900/50 flex items-center justify-center relative overflow-hidden rounded-t-xl border-b border-white/5 shrink-0">
          <span className="text-4xl transform transition-transform duration-300 group-hover:scale-110 drop-shadow">{project.icon}</span>
        </div>
      );
    }
    return (
      <div className="h-28 sm:h-32 overflow-hidden rounded-t-xl relative border-b border-white/15 shrink-0 bg-slate-800/60">
        {!imageLoaded && !imageError && (
          <div className="absolute inset-0 flex items-center justify-center tinted-glass z-10 overflow-hidden">
            <div className="w-1.5 h-1.5 bg-accent-400 animate-pulse shadow-[0_0_8px_rgba(var(--rgb-accent-400),0.8)]"></div>
          </div>
        )}
        <ProjectImage
          imagePath={project.image}
          profile="thumb"
          alt={project.title}
          loading="lazy"
          onLoad={() => setImageLoaded?.(true)}
          onError={() => {
            setImageError?.(true);
            setImageLoaded?.(true);
          }}
          className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${imageLoaded ? 'opacity-100 brightness-125 contrast-105 blur-0' : 'opacity-0 blur-sm'} group-hover:opacity-100`}
          pictureClassName="block w-full h-full"
          style={{ viewTransitionName: isSelected ? 'none' : `project-image-${project.id}` }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-60 group-hover:opacity-30 transition-opacity pointer-events-none"></div>
        {/* Title chip so dark thumbnails stay distinguishable at a glance. */}
      <span aria-hidden="true" className="absolute left-2 bottom-2 z-20 max-w-[calc(100%-1rem)] truncate rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-mono text-gray-100 ring-1 ring-white/15 pointer-events-none">{project.icon} {project.title}</span>
      </div>
    );
  }

  // grid variant
  if (!project.image) {
    return (
      <div className="h-48 bg-gradient-to-br from-indigo-900/50 to-purple-900/50 flex items-center justify-center relative overflow-hidden rounded-t-xl border-b border-white/5 shrink-0" style={{ transform: 'translateZ(30px)' }}>
        <span className="text-6xl transform transition-transform duration-500 group-hover:scale-125 group-hover:rotate-12 drop-shadow-lg">{project.icon}</span>
      </div>
    );
  }

  return (
    <div className="h-48 overflow-hidden rounded-t-xl relative border-b border-white/15 shrink-0 bg-slate-800/60" style={{ transform: 'translateZ(30px)' }}>
      {!imageLoaded && (
        <div className="absolute inset-0 flex flex-col items-center justify-center tinted-glass shifting-glass z-10 overflow-hidden">
          <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'linear-gradient(to right, rgba(var(--rgb-accent-400), 0.3) 1px, transparent 1px), linear-gradient(to bottom, rgba(var(--rgb-accent-400), 0.3) 1px, transparent 1px)', backgroundSize: '20px 20px' }}></div>
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-accent-500/20 to-transparent -translate-x-full animate-[skeleton-sweep_1.5s_infinite_linear]"></div>
          <div className="relative z-10 flex flex-col items-center">
            <div className="w-10 h-10 border border-accent-500/30 bg-black/40 mb-3 flex items-center justify-center shadow-[0_0_15px_rgba(var(--rgb-accent-400),0.2)]">
              <div className="w-2 h-2 bg-accent-400 animate-pulse"></div>
            </div>
            <div className="font-mono text-accent-400 text-[10px] tracking-[0.2em] uppercase animate-pulse mb-2">
              CONSTRUCTING_GEOMETRY...
            </div>
            <div className="w-32 h-0.5 bg-black/50 overflow-hidden border border-accent-500/20">
              <div className="h-full bg-accent-500/50 w-full animate-[skeleton-sweep_1.5s_infinite_linear]"></div>
            </div>
          </div>
        </div>
      )}
      <ProjectImage
        imagePath={project.image}
        profile="card"
        alt={project.title}
        loading="lazy"
        onLoad={() => setImageLoaded(true)}
        className={`w-full h-full object-cover transition-all duration-[1500ms] ease-[cubic-bezier(0.19,1,0.22,1)] group-hover:animate-image-glitch ${imageLoaded ? 'opacity-100' : 'opacity-0'} ${isHoverDelayed ? 'scale-125' : 'scale-100'}`}
        pictureClassName="block w-full h-full"
        style={{ viewTransitionName: isSelected ? 'none' : `project-image-${project.id}` }}
      />
      {/* Title chip so dark thumbnails stay distinguishable at a glance. */}
      <span aria-hidden="true" className="absolute left-2 bottom-2 z-20 max-w-[calc(100%-1rem)] truncate rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-mono text-gray-100 ring-1 ring-white/15 pointer-events-none">{project.icon} {project.title}</span>
      {/* 🌌 CURATOR FEATURE: RGB Glitch Split Hover Effect */}
      <ProjectImage
        imagePath={project.image}
        profile="card"
        alt=""
        loading="lazy"
        className={`w-full h-full object-cover mix-blend-screen transition-all duration-[1500ms] ease-[cubic-bezier(0.19,1,0.22,1)] group-hover:animate-image-glitch ${imageLoaded ? 'opacity-0 group-hover:opacity-70' : 'opacity-0'} ${isHoverDelayed ? 'scale-[1.26] -translate-x-1 translate-y-0.5' : 'scale-100 translate-x-0'}`}
        pictureClassName="absolute inset-0"
        style={{ filter: 'drop-shadow(3px 0 0 rgba(255,0,0,1)) drop-shadow(-3px 0 0 rgba(0,255,255,1))' }}
      />
      {/* Inner Holographic Reflection (ramp up on hover) */}
      <div className={`absolute inset-0 bg-gradient-to-tr from-accent-500/0 via-white/5 to-white/20 mix-blend-overlay transition-all duration-1000 ${isHoverDelayed ? 'opacity-100 shadow-[inset_0_0_30px_rgba(255,255,255,0.4)]' : 'opacity-0'}`}></div>
      <div className="absolute inset-0 bg-gradient-to-t from-gray-900/80 to-transparent opacity-60 group-hover:opacity-40 transition-opacity duration-300"></div>
    </div>
  );
}
