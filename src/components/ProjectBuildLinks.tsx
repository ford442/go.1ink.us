import { trackProjectLaunch } from '../lib/trackEvent';
import type { CSSProperties } from 'react';
import type { Project } from '../types';

export interface ProjectBuildLinksProps {
  project: Project;
  className?: string;
  style?: CSSProperties;
}

const LINK_CLASS = 'underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 rounded-sm';

/**
 * Lazy body of `ProjectBuildLinks` (ProjectMetaBadges.tsx). The links must sit
 * above a card's full-cover click button, so the caller positions them
 * (`relative z-20` in flat layouts, an absolute direct child of the front face in
 * the 3D grid card); they take their own pointer events and stop the click
 * from reaching the card.
 */
export default function ProjectBuildLinksBody({ project, className = '', style }: ProjectBuildLinksProps) {
  if (!project.testUrl) return null;

  return (
    <div
      className={`pointer-events-auto flex items-center gap-1.5 text-[10px] font-mono tracking-wider ${className}`}
      style={style}
      data-testid="project-build-links"
    >
      <a
        href={project.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open stable build of ${project.title}`}
        className={`text-green-400 ${LINK_CLASS}`}
        onClick={(event) => {
          event.stopPropagation();
          trackProjectLaunch(project.id, 'card');
        }}
      >
        Stable
      </a>
      <span aria-hidden="true" className="text-gray-600">·</span>
      <a
        href={project.testUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Open test build of ${project.title}`}
        className={`text-violet-300 ${LINK_CLASS}`}
        onClick={(event) => {
          event.stopPropagation();
          trackProjectLaunch(project.id, 'test_build');
        }}
      >
        Test build
      </a>
    </div>
  );
}
