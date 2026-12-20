/**
 * CI entry point: validates src/data/projects.json exactly as `vite build` does —
 * against src/data/project.schema.json, then the catalog rules (tags, ids,
 * ranks, slugs, embed policy, orbits, files on disk) — and checks that the
 * generated src/data/project.types.ts is still in step with the schema.
 *
 * There is one implementation of those rules (vite-plugins/catalog/); this
 * script only runs it ahead of the build for fast feedback.
 */
import { checkGeneratedTypes } from '../vite-plugins/catalog/generateTypes.ts';
import { readCatalog } from '../vite-plugins/catalog/load.ts';
import { PUBLIC_DIR } from '../vite-plugins/catalog/paths.ts';
import { formatProblems, validateCatalog } from '../vite-plugins/catalog/validate.ts';

const problems = validateCatalog(readCatalog(), { publicDir: PUBLIC_DIR });
if (!checkGeneratedTypes().fresh) {
  problems.push('src/data/project.types.ts is out of date with project.schema.json — run `npm run gen:schema` and commit the result');
}

if (problems.length > 0) {
  console.error('Project validation failed:');
  console.error(formatProblems(problems));
  process.exit(1);
}

const count = readCatalog().length;
console.log(`✓ ${count} projects validated (schema + catalog rules + files on disk; generated types fresh)`);
