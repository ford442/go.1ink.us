import type { Project } from '../../src/types'

/**
 * "Fluid Experiment 2" -> "fluid-experiment-2", "noahcohn.com" -> "noahcohn-com".
 * Lower-case ASCII letters and digits only, runs of anything else collapse to
 * one hyphen. Returns '' for a title with nothing sluggable in it.
 */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** The permalink segment of a project's share page: its explicit `slug`, else the slugified title. */
export function projectSlug(project: Pick<Project, 'title' | 'slug'>): string {
  return project.slug ?? slugify(project.title)
}
