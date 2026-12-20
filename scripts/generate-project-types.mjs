/**
 * Regenerates src/data/project.types.ts from src/data/project.schema.json.
 *
 *   npm run gen:schema            write the file if it is stale
 *   npm run gen:schema -- --check exit 1 if it is stale (CI; changes nothing)
 */
import { checkGeneratedTypes, writeGeneratedTypes } from '../vite-plugins/catalog/generateTypes.ts';

const check = process.argv.includes('--check');

if (check) {
  if (!checkGeneratedTypes().fresh) {
    console.error('src/data/project.types.ts is out of date with src/data/project.schema.json.');
    console.error('Run `npm run gen:schema` and commit the result.');
    process.exit(1);
  }
  console.log('✓ src/data/project.types.ts matches project.schema.json');
} else {
  console.log(writeGeneratedTypes() ? '✓ wrote src/data/project.types.ts' : '✓ src/data/project.types.ts already up to date');
}
