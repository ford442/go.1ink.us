import { CAPABILITY_LABELS, useMissingCapabilities } from '../../lib/capabilities';
import type { Project } from '../../types';

interface ProjectQuickViewRequirementsProps {
  project: Project;
}

/** Every browser feature the project declares, each marked supported or missing in this browser. */
export default function ProjectQuickViewRequirements({ project }: ProjectQuickViewRequirementsProps) {
  const missing = useMissingCapabilities(project.requires);
  if (!project.requires?.length) return null;

  return (
    <div className="mb-8" data-testid="project-requirements">
      <h4 className="text-xs font-mono text-gray-500 uppercase tracking-widest mb-3">Requires</h4>
      <ul className="flex flex-wrap gap-2">
        {project.requires.map((capability) => {
          const isMissing = missing.includes(capability);
          return (
            <li
              key={capability}
              className={`px-3 py-1 text-xs font-medium rounded-full border ${
                isMissing
                  ? 'text-amber-300 bg-amber-500/10 border-amber-500/40'
                  : 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
              }`}
            >
              <span aria-hidden="true">{isMissing ? '⚠ ' : '✓ '}</span>
              {CAPABILITY_LABELS[capability] ?? capability}
              <span className="sr-only">{isMissing ? ' (not supported in this browser)' : ' (supported)'}</span>
            </li>
          );
        })}
      </ul>
      {missing.length > 0 && (
        <p className="mt-2 text-xs text-amber-300/80">
          This browser doesn&apos;t appear to support everything {project.title} needs, so it may not run here.
        </p>
      )}
    </div>
  );
}
