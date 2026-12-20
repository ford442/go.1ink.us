import type { Project } from '../types';
import projectsJson from './projects.json';

// The catalog is validated against project.schema.json (plus the catalog rules)
// at build time by vite-plugins/projectSchema.ts, and `npm run validate:projects`
// runs the same check in CI. This cast is the trust boundary: nothing validates
// at runtime, so the entry bundle carries no validator.
const projectData = projectsJson as Project[];

export default projectData;
