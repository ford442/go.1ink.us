import { CAPABILITY_LABELS } from './capabilities';
import type { Project } from '../types';

/**
 * Checks the optional `requires` / `testUrl` fields; returns a message for the
 * first problem, or null. Used by CI (scripts/validate-projects.mjs) and tests,
 * not the runtime validator, which has no entry-bundle budget for it.
 */
export function projectExtrasError(project: Partial<Pick<Project, 'url' | 'requires' | 'testUrl'>>): string | null {
  const { requires, testUrl } = project;

  if (requires !== undefined) {
    const known = Object.keys(CAPABILITY_LABELS).join(', ');
    if (!Array.isArray(requires)) return `requires must be an array of capabilities from: ${known}`;
    for (const capability of requires) {
      if (!Object.hasOwn(CAPABILITY_LABELS, capability)) return `requires has unknown capability "${String(capability)}" (use one of: ${known})`;
    }
    if (new Set(requires).size !== requires.length) return 'requires lists a capability more than once';
  }

  if (testUrl != null) {
    if (typeof testUrl !== 'string' || !/^https?:\/\/\S+$/.test(testUrl)) return 'testUrl must be an http(s) URL or null';
    if (testUrl === project.url) return 'testUrl must differ from url';
  }

  return null;
}
