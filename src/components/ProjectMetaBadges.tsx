import { lazy, Suspense } from 'react';
import { getStatusDisplay } from '../lib/projectStatus';
import { getConnectivityDisplay, resolveProjectConnectivity } from '../lib/projectConnectivity';
import { badgeStyles } from './projectBadgeStyles';
import type { BadgeProps } from './projectBadgeStyles';
import type { ProjectBuildLinksProps } from './ProjectBuildLinks';

const LazyRequirementsBadge = lazy(() => import('./ProjectRequirementsBadge'));
const LazyBuildLinks = lazy(() => import('./ProjectBuildLinks'));

export function ProjectConnectivityBadge({ project, variant = 'card', className = '' }: BadgeProps) {
  const connectivity = resolveProjectConnectivity(project);
  const display = getConnectivityDisplay(connectivity.health);
  const styles = badgeStyles[variant] ?? badgeStyles.card;

  return (
    <div
      className={`${styles.status} ${display.borderClass} ${className}`}
      data-testid="project-connectivity-badge"
      title={
        connectivity.latencyMs != null
          ? `Probe: ${connectivity.latencyMs}ms${connectivity.checkedAt ? ` · checked ${connectivity.checkedAt.slice(0, 10)}` : ''}`
          : 'Reachability from build-time catalog probe'
      }
    >
      <div className={`${styles.dot} ${display.dotClass}`} />
      <span className={`${styles.label} ${display.textClass}`}>{display.label}</span>
    </div>
  );
}

export function ProjectStatusBadge({ project, variant = 'card', className = '' }: BadgeProps) {
  const display = getStatusDisplay(project.status);
  const styles = badgeStyles[variant] ?? badgeStyles.card;

  return (
    <div className={`${styles.status} ${display.borderClass} ${className}`} data-testid="project-status-badge">
      <div className={`${styles.dot} ${display.dotClass}`} />
      <span className={`${styles.label} ${display.textClass}`}>{display.label}</span>
    </div>
  );
}

/**
 * Warns when the browser lacks a feature the project declares in `requires`.
 * The detection + badge code is a lazy chunk, so nothing loads (or renders)
 * for the many projects that declare no requirements.
 */
export function ProjectRequirementsBadge(props: BadgeProps) {
  if (!props.project.requires?.length) return null;
  return (
    <Suspense fallback={null}>
      <LazyRequirementsBadge {...props} />
    </Suspense>
  );
}

/** "Stable · Test build" links; nothing (and no chunk) unless the project has a `testUrl`. */
export function ProjectBuildLinks(props: ProjectBuildLinksProps) {
  if (!props.project.testUrl) return null;
  return (
    <Suspense fallback={null}>
      <LazyBuildLinks {...props} />
    </Suspense>
  );
}

export function ProjectYearBadge({ project, variant = 'card', className = '' }: BadgeProps) {
  const styles = badgeStyles[variant] ?? badgeStyles.card;
  return (
    <span className={`${styles.year} ${className}`}>{project.year}</span>
  );
}

export function ProjectFeaturedBadge({ variant = 'card', className = '' }: Omit<BadgeProps, 'project'>) {
  const styles = badgeStyles[variant] ?? badgeStyles.card;
  return (
    <span className={`${styles.featured} ${className}`} title="Featured project">
      ★ FEATURED
    </span>
  );
}

interface ProjectMetaBadgesProps extends BadgeProps {
  showFeatured?: boolean;
  showYear?: boolean;
  showStatus?: boolean;
  showConnectivity?: boolean;
}

/** Status, year, and optional featured badge — shared by cards and quick view. */
export default function ProjectMetaBadges({
  project,
  variant = 'card',
  showFeatured = true,
  showYear = true,
  showStatus = true,
  showConnectivity = true,
  className = '',
}: ProjectMetaBadgesProps) {
  const styles = badgeStyles[variant] ?? badgeStyles.card;

  return (
    <div className={`${styles.wrap} ${className}`}>
      {showConnectivity && <ProjectConnectivityBadge project={project} variant={variant} />}
      {showStatus && <ProjectStatusBadge project={project} variant={variant} />}
      {showYear && <ProjectYearBadge project={project} variant={variant} />}
      {showFeatured && project.featured && <ProjectFeaturedBadge variant={variant} />}
    </div>
  );
}
