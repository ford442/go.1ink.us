import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectImagePaths } from './catalog-images.mjs';

test('catalog image paths cover every responsive profile', () => {
  assert.deepEqual(new Set(projectImagePaths('/pixel.png')), new Set([
    '/images/projects/pixel-400.avif',
    '/images/projects/pixel-400.webp',
    '/images/projects/pixel-800.avif',
    '/images/projects/pixel-800.webp',
    '/images/projects/pixel-1200.avif',
    '/images/projects/pixel-1200.webp',
  ]));
  assert.deepEqual(projectImagePaths(null), []);
});

test('catalog image paths reject invalid or unsafe slugs', () => {
  for (const image of [undefined, '', '/../pixel.png', '/nested/pixel.png', 'https://example.com/image.png']) {
    assert.throws(() => projectImagePaths(image), /Invalid project image/);
  }
});
