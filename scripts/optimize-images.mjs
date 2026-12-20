import { readdir, readFile, rm, mkdir, stat } from 'node:fs/promises';
import { join, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const SOURCE_DIR = join(ROOT, 'assets-source');
const OUTPUT_DIR = join(ROOT, 'public', 'images');
const MAX_PUBLIC_BYTES = 6 * 1024 * 1024;

// Looping clips live in public/videos/. They are budgeted per file when the
// catalog is validated (MAX_VIDEO_BYTES in vite-plugins/catalog/rules.ts), so
// they don't count against the image budget below.
const VIDEO_DIR_NAME = 'videos';

// Link-preview card (og:image / twitter:image): 1.91:1, JPEG because not every
// crawler decodes WebP/AVIF. Keep in step with OG_IMAGE_SIZE in
// vite-plugins/catalog/imageFiles.ts.
const OG_IMAGE = { width: 1200, height: 630, quality: 82 };

const BRAND_FILES = new Set(['title.png', 'go1inkus.png']);

const PROJECT_WIDTHS = [
  { width: 400, webpQuality: 80, avifQuality: 45 },
  { width: 800, webpQuality: 82, avifQuality: 48 },
  { width: 1200, webpQuality: 85, avifQuality: 50 },
];

const BRAND_CONFIG = {
  'title.png': {
    slug: 'title',
    widths: [
      { width: 352, webpQuality: 85, avifQuality: 50 },
      { width: 704, webpQuality: 85, avifQuality: 50 },
    ],
  },
  'go1inkus.png': {
    slug: 'go1inkus',
    widths: [
      { width: 96, webpQuality: 82, avifQuality: 48 },
      { width: 192, webpQuality: 82, avifQuality: 48 },
    ],
  },
};

async function getDirSize(dir, { skipVideos = false } = {}) {
  let total = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (skipVideos && entry.name === VIDEO_DIR_NAME) continue;
      total += await getDirSize(fullPath, { skipVideos });
    } else {
      const { size } = await stat(fullPath);
      total += size;
    }
  }
  return total;
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

async function generateVariant(inputPath, outputPath, width, webpQuality, avifQuality) {
  const pipeline = sharp(inputPath)
    .rotate()
    .resize({ width, fit: 'inside', withoutEnlargement: true });

  const webpPath = `${outputPath}.webp`;
  const avifPath = `${outputPath}.avif`;

  await pipeline.clone().webp({ quality: webpQuality }).toFile(webpPath);
  await pipeline.clone().avif({ quality: avifQuality }).toFile(avifPath);

  const [webpStat, avifStat] = await Promise.all([stat(webpPath), stat(avifPath)]);
  return { webpBytes: webpStat.size, avifBytes: avifStat.size };
}

async function generateOgImage(inputPath, slug) {
  const outputPath = join(OUTPUT_DIR, 'og', `${slug}.jpg`);
  await sharp(inputPath)
    .rotate()
    .resize({ width: OG_IMAGE.width, height: OG_IMAGE.height, fit: 'cover' })
    .jpeg({ quality: OG_IMAGE.quality, mozjpeg: true })
    .toFile(outputPath);
  const { size } = await stat(outputPath);
  console.log(`  ${slug}: og ${formatBytes(size)}`);
  return size;
}

async function processImage(inputPath, outputSubdir, slug, widths) {
  const sourceStat = await stat(inputPath);
  let outputBytes = 0;

  for (const { width, webpQuality, avifQuality } of widths) {
    const outputBase = join(OUTPUT_DIR, outputSubdir, `${slug}-${width}`);
    const { webpBytes, avifBytes } = await generateVariant(
      inputPath,
      outputBase,
      width,
      webpQuality,
      avifQuality
    );
    outputBytes += webpBytes + avifBytes;
    console.log(
      `  ${slug}-${width}: webp ${formatBytes(webpBytes)}, avif ${formatBytes(avifBytes)}`
    );
  }

  console.log(
    `  ${slug}: ${formatBytes(sourceStat.size)} -> ${formatBytes(outputBytes)} (${widths.length * 2} files)`
  );
  return { sourceBytes: sourceStat.size, outputBytes };
}

async function main() {
  await rm(OUTPUT_DIR, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  await mkdir(join(OUTPUT_DIR, 'projects'), { recursive: true });
  await mkdir(join(OUTPUT_DIR, 'brand'), { recursive: true });
  await mkdir(join(OUTPUT_DIR, 'og'), { recursive: true });

  const files = (await readdir(SOURCE_DIR))
    .filter((name) => extname(name).toLowerCase() === '.png')
    .sort();

  if (files.length === 0) {
    console.error('No PNG files found in assets-source/');
    process.exit(1);
  }

  // Share images are only for a project's main screenshot; a gallery-only
  // source would just add an unused JPEG to public/.
  const catalog = JSON.parse(await readFile(join(ROOT, 'src', 'data', 'projects.json'), 'utf8'));
  const shareImageSlugs = new Set(
    catalog.map((project) => project.image).filter(Boolean).map((image) => basename(image, extname(image)))
  );

  let totalSource = 0;
  let totalOutput = 0;

  for (const file of files) {
    const inputPath = join(SOURCE_DIR, file);
    const slug = basename(file, extname(file));

    if (BRAND_FILES.has(file)) {
      const config = BRAND_CONFIG[file];
      console.log(`Brand: ${file}`);
      const result = await processImage(inputPath, 'brand', config.slug, config.widths);
      totalSource += result.sourceBytes;
      totalOutput += result.outputBytes;
      continue;
    }

    console.log(`Project: ${file}`);
    const result = await processImage(inputPath, 'projects', slug, PROJECT_WIDTHS);
    const ogBytes = shareImageSlugs.has(slug) ? await generateOgImage(inputPath, slug) : 0;
    totalSource += result.sourceBytes;
    totalOutput += result.outputBytes + ogBytes;
  }

  const publicBytes = await getDirSize(join(ROOT, 'public'), { skipVideos: true });
  const savings = ((1 - totalOutput / totalSource) * 100).toFixed(1);

  console.log('\n--- Summary ---');
  console.log(`Source PNGs:     ${formatBytes(totalSource)}`);
  console.log(`Generated:       ${formatBytes(totalOutput)} (${savings}% smaller)`);
  console.log(`public/ total:   ${formatBytes(publicBytes)} (excluding ${VIDEO_DIR_NAME}/)`);

  if (publicBytes > MAX_PUBLIC_BYTES) {
    console.error(
      `\nERROR: public/ (${formatBytes(publicBytes)}) exceeds ${formatBytes(MAX_PUBLIC_BYTES)} limit`
    );
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
