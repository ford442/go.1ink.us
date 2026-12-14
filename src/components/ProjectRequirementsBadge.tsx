import { CAPABILITY_LABELS, useMissingCapabilities } from '../lib/capabilities';
import { badgeStyles } from './projectBadgeStyles';
import type { BadgeProps } from './projectBadgeStyles';

/** Lazy body of `ProjectRequirementsBadge` (ProjectMetaBadges.tsx): renders only when something required is missing. */
export default function ProjectRequirementsBadgeBody({ project, variant = 'card', className = '' }: BadgeProps) {
  const missing = useMissingCapabilities(project.requires);
  if (missing.length === 0) return null;
  const styles = badgeStyles[variant] ?? badgeStyles.card;
  const names = missing.map((capability) => CAPABILITY_LABELS[capability] ?? capability).join(' + ');

  return (
    <div
      className={`${styles.status} border-amber-500/40 ${className}`}
      data-testid="project-requirements-badge"
      title={`${project.title} needs ${names}, which this browser doesn't appear to support. It may not run here.`}
    >
      <span aria-hidden="true" className="text-[10px] leading-none text-amber-400">⚠</span>
      <span className={`${styles.label} text-amber-300`}>Requires {names}</span>
    </div>
  );
}
