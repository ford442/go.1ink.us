import { getProjectImageSources } from '../src/lib/projectImages.ts';

export function projectImagePaths(image) {
  if (image === null) return [];
  if (typeof image !== 'string' || !/^\/[a-z0-9-]+\.(png|jpe?g|webp|avif)$/i.test(image)) {
    throw new Error(`Invalid project image: ${String(image)}`);
  }

  const paths = new Set();
  for (const profile of ['thumb', 'card', 'modal']) {
    const sources = getProjectImageSources(image, profile);
    for (const srcSet of [sources.avifSrcSet, sources.webpSrcSet]) {
      for (const entry of srcSet.split(', ')) paths.add(entry.split(' ')[0]);
    }
    paths.add(sources.fallbackSrc);
  }
  return [...paths];
}
