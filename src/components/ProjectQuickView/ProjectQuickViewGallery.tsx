import type { Project } from '../../types';
import { ProjectImage } from '../ProjectImage';

interface ProjectQuickViewGalleryProps {
  project: Project;
}

/**
 * The project's extra screenshots: a swipeable, keyboard-scrollable strip.
 * Images are `loading="lazy"`, so only the first one in view is fetched until
 * the visitor scrolls the strip, and each goes through the same AVIF/WebP
 * pipeline as the hero image.
 */
export default function ProjectQuickViewGallery({ project }: ProjectQuickViewGalleryProps) {
  const { gallery } = project;
  if (!gallery?.length) return null;

  const headingId = `project-gallery-${project.id}`;
  const itemWidth = gallery.length === 1 ? 'w-full' : 'w-[85%]';

  return (
    <section className="mb-8" aria-labelledby={headingId} data-testid="project-gallery">
      <h4 id={headingId} className="text-xs font-mono text-gray-500 uppercase tracking-widest mb-3">
        Screenshots
      </h4>
      {/* A scrollable region must be focusable so keyboard users can scroll it. */}
      <div
        role="region"
        aria-label={`${project.title} screenshots`}
        tabIndex={0}
        className="overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
      >
        <ul className="flex snap-x snap-mandatory gap-3 pb-2">
          {gallery.map((item) => (
            <li key={item.image} className={`${itemWidth} shrink-0 snap-start`}>
              <figure className="m-0">
                <div className="aspect-video overflow-hidden rounded-lg border border-white/10 bg-black">
                  <ProjectImage
                    imagePath={item.image}
                    profile="modal"
                    alt={item.alt}
                    className="h-full w-full object-contain"
                    pictureClassName="block h-full w-full"
                  />
                </div>
                {item.caption && (
                  <figcaption className="mt-2 text-xs font-mono text-gray-400">{item.caption}</figcaption>
                )}
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
