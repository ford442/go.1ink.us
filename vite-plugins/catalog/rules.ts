import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { ALL_TAGS } from '../../src/constants'
import { isEmbeddableUrl } from '../../src/lib/projectEmbed'
import { orbitValidationError } from '../../src/lib/validateOrbit'
import type { Project } from '../../src/types'
import { projectImagePaths, projectOgImagePath } from './imageFiles'
import { projectSlug } from './slug'

/**
 * The catalog rules JSON Schema cannot express: they look at other records,
 * at files on disk, at the embed policy or at orbital physics. Everything that
 * is only the *shape* of one entry lives in src/data/project.schema.json.
 * These run on entries that already passed the schema, so field types are
 * trusted here.
 */

/** A looping clip should be a GIF replacement, not a movie; keep the first paint of Quick View cheap. */
export const MAX_VIDEO_BYTES = 3 * 1024 * 1024

export interface RuleOptions {
  /**
   * The public/ directory. When given, every file a project references (image
   * variants, Open Graph image, gallery, video) must exist there. Left out by
   * unit tests that validate synthetic projects.
   */
  publicDir?: string
}

const label = (project: Project): string => `Project "${project.title}" (id ${project.id})`

function checkFile(publicDir: string, urlPath: string, hint: string): string | null {
  return existsSync(path.join(publicDir, urlPath)) ? null : `${urlPath} is missing (${hint})`
}

function imageFileProblems(publicDir: string, image: string): string[] {
  const hint = 'put the PNG in assets-source/ and run `npm run optimize-images`'
  const paths = [...projectImagePaths(image), projectOgImagePath(image)]
  return paths.flatMap((urlPath) => checkFile(publicDir, urlPath, hint) ?? [])
}

function projectProblems(project: Project, options: RuleOptions): string[] {
  const problems: string[] = []

  for (const tag of project.tags) {
    if (!ALL_TAGS.has(tag)) {
      problems.push(`tag "${tag}" is not declared in CATEGORIES (src/constants.ts) — add it there or fix the tag`)
    }
  }

  if (project.embedUrl !== null && !isEmbeddableUrl(project.embedUrl)) {
    problems.push(`embedUrl "${project.embedUrl}" is not on an embed-allowlisted host (src/lib/projectEmbed.ts)`)
  }

  if (project.testUrl != null && project.testUrl === project.url) {
    problems.push('testUrl must differ from url')
  }

  const orbitProblem = orbitValidationError(project.orbit)
  if (orbitProblem !== null) problems.push(orbitProblem)

  if (projectSlug(project) === '') {
    problems.push('the title has no letters or digits to build a share-page slug from — set `slug`')
  }

  const { publicDir } = options
  if (publicDir !== undefined) {
    if (project.image !== null) problems.push(...imageFileProblems(publicDir, project.image))

    for (const [index, item] of (project.gallery ?? []).entries()) {
      problems.push(...imageFileProblems(publicDir, item.image).map((problem) => `gallery[${index}]: ${problem}`))
    }

    if (project.video) {
      const { src, poster } = project.video
      const file = path.join(publicDir, src)
      if (!existsSync(file)) {
        problems.push(`video.src ${src} is missing (put the WebM in public/videos/)`)
      } else if (statSync(file).size > MAX_VIDEO_BYTES) {
        const megabytes = (statSync(file).size / 1024 / 1024).toFixed(1)
        problems.push(`video.src ${src} is ${megabytes} MB; keep looping clips under ${MAX_VIDEO_BYTES / 1024 / 1024} MB (shorter, lower resolution, or a higher VP9 CRF)`)
      }
      if (poster !== undefined) {
        problems.push(...imageFileProblems(publicDir, poster).map((problem) => `video.poster: ${problem}`))
      } else if (project.image === null) {
        problems.push('video has no poster and the project has no image, so nothing shows before the clip plays — set video.poster')
      }
    }
  }

  return problems.map((problem) => `${label(project)}: ${problem}`)
}

/** Rule violations across the catalog; [] when every rule holds. */
export function checkCatalogRules(projects: Project[], options: RuleOptions = {}): string[] {
  const problems: string[] = []

  const byId = new Map<number, Project>()
  const byRank = new Map<number, Project>()
  const bySlug = new Map<string, Project>()

  for (const project of projects) {
    const sameId = byId.get(project.id)
    if (sameId) problems.push(`${label(project)}: duplicate id (also "${sameId.title}")`)
    else byId.set(project.id, project)

    if (project.rank !== undefined) {
      const sameRank = byRank.get(project.rank)
      if (sameRank) problems.push(`${label(project)}: rank ${project.rank} is already held by "${sameRank.title}"`)
      else byRank.set(project.rank, project)
    }

    const slug = projectSlug(project)
    if (slug !== '') {
      const sameSlug = bySlug.get(slug)
      if (sameSlug) problems.push(`${label(project)}: share-page slug "${slug}" is already used by "${sameSlug.title}" — set \`slug\` on one of them`)
      else bySlug.set(slug, project)
    }
  }

  for (const project of projects) {
    for (const relatedId of project.relatedIds) {
      if (relatedId === project.id) problems.push(`${label(project)}: cannot reference itself in relatedIds`)
      else if (!byId.has(relatedId)) problems.push(`${label(project)}: relatedIds references unknown id ${relatedId}`)
    }
    problems.push(...projectProblems(project, options))
  }

  return problems
}
