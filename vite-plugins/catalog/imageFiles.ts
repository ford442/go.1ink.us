import { getProjectImageSources, imageSlug } from '../../src/lib/projectImages'

/**
 * Every file `npm run optimize-images` derives from a catalog image
 * (`/slug.png` in assets-source/): the AVIF/WebP variants of each responsive
 * profile, in URL form relative to public/. Throws on a path that is not a
 * plain top-level PNG.
 */
export function projectImagePaths(image: string | null): string[] {
  if (image === null) return []
  if (typeof image !== 'string' || !/^\/[a-z0-9-]+\.(png|jpe?g|webp|avif)$/i.test(image)) {
    throw new Error(`Invalid project image: ${String(image)}`)
  }

  const paths = new Set<string>()
  for (const profile of ['thumb', 'card', 'modal'] as const) {
    const sources = getProjectImageSources(image, profile)
    for (const srcSet of [sources.avifSrcSet, sources.webpSrcSet]) {
      for (const entry of srcSet.split(', ')) {
        const [path] = entry.split(' ')
        if (path) paths.add(path)
      }
    }
    paths.add(sources.fallbackSrc)
  }
  return [...paths]
}

/** Size of the Open Graph / Twitter card image, the 1.91:1 ratio every network crops to. */
export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const

/**
 * The 1200x630 JPEG `npm run optimize-images` renders for a catalog image, as
 * a URL path. JPEG on purpose: the other variants are AVIF/WebP, which not
 * every link-preview crawler decodes.
 */
export function projectOgImagePath(image: string): string {
  return `/images/og/${imageSlug(image)}.jpg`
}
