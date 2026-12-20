import { useEffect, useRef, useState } from 'react';
import useVisibilityGate from '../../hooks/useVisibilityGate';
import usePrefersReducedMotion from '../../hooks/usePrefersReducedMotion';
import { getSaveDataEnabled } from '../../lib/performanceMode';
import { getProjectImageSources } from '../../lib/projectImages';
import type { Project, ProjectVideo } from '../../types';

/** Fraction of the clip that must be on screen before it autoplays. */
const MIN_VISIBLE_RATIO = 0.5;

interface ProjectQuickViewVideoProps {
  project: Project;
  video: ProjectVideo;
}

/**
 * A short silent looping clip. Nothing is downloaded until it is needed: the
 * `<video>` has no `src` (so no browser can prefetch it) until the clip is mostly
 * on screen and allowed to autoplay, or the visitor presses play. It then
 * plays only while it is on screen and the tab is visible.
 *
 * It never autoplays under `prefers-reduced-motion` or the Save-Data hint; the
 * visitor gets the poster and a play button instead. The button is always there,
 * so a looping clip can be paused (WCAG 2.2.2).
 */
export default function ProjectQuickViewVideo({ project, video }: ProjectQuickViewVideoProps) {
  const reducedMotion = usePrefersReducedMotion();
  const autoplay = !reducedMotion && !getSaveDataEnabled();

  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // The `src` is attached on first demand, not on mount.
  const [armed, setArmed] = useState(false);
  const [playing, setPlaying] = useState(false);
  // Set when the visitor pauses, so scrolling back into view doesn't restart it.
  const userPausedRef = useRef(false);
  const wantPlayRef = useRef(false);

  const posterPath = video.poster ?? project.image;
  const poster = posterPath ? getProjectImageSources(posterPath, 'modal').fallbackSrc : undefined;

  const play = () => {
    const element = videoRef.current;
    if (!element) return;
    if (!armed) {
      // Attach the source now; the effect below starts playback once it is there.
      wantPlayRef.current = true;
      setArmed(true);
      return;
    }
    element.play().catch(() => {
      // Autoplay refused or the file failed to load; the poster and button remain.
    });
  };

  useEffect(() => {
    if (armed && wantPlayRef.current) {
      wantPlayRef.current = false;
      videoRef.current?.play().catch(() => {});
    }
  }, [armed]);

  // Start once the clip is mostly on screen, not when a sliver of it peeks into view.
  useVisibilityGate(frameRef, autoplay, (visible) => {
    const element = videoRef.current;
    if (!element) return;
    if (visible && !userPausedRef.current) play();
    else element.pause();
  }, MIN_VISIBLE_RATIO);

  // Leaving Quick View (or switching project) must abort a download in flight.
  useEffect(() => {
    const element = videoRef.current;
    return () => {
      if (!element) return;
      element.pause();
      element.removeAttribute('src');
      element.load();
    };
  }, []);

  const handleToggle = () => {
    const element = videoRef.current;
    if (element && !element.paused) {
      userPausedRef.current = true;
      element.pause();
    } else {
      userPausedRef.current = false;
      play();
    }
  };

  const headingId = `project-video-${project.id}`;

  return (
    <section className="mb-8" aria-labelledby={headingId} data-testid="project-video">
      <h4 id={headingId} className="text-xs font-mono text-gray-500 uppercase tracking-widest mb-3">
        Preview
      </h4>
      <div ref={frameRef} className="relative aspect-video overflow-hidden rounded-lg border border-white/10 bg-black">
        <video
          ref={videoRef}
          src={armed ? video.src : undefined}
          poster={poster}
          aria-label={video.label}
          className="h-full w-full object-cover"
          muted
          loop
          playsInline
          preload="none"
          disablePictureInPicture
          disableRemotePlayback
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        <button
          type="button"
          onClick={handleToggle}
          aria-label={playing ? 'Pause preview clip' : 'Play preview clip'}
          className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/70 text-sm text-white backdrop-blur transition-colors hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
        >
          <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
        </button>
      </div>
    </section>
  );
}
