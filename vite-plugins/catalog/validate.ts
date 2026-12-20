import Ajv2020 from 'ajv/dist/2020.js'
import type { ErrorObject, ValidateFunction } from 'ajv/dist/2020.js'
import type { Project } from '../../src/types'
import { readProjectSchema } from './generateTypes'
import { checkCatalogRules, type RuleOptions } from './rules'

/**
 * Build-time validation of src/data/projects.json: the JSON Schema first
 * (shape of every entry), then the catalog rules (rules.ts) on the entries
 * that passed. It runs from the Vite plugins, `npm run validate:projects` and
 * the tests, and nowhere in the browser: the bundle trusts a catalog the build
 * already checked.
 */

let compiled: ValidateFunction | undefined

function entryValidator(): ValidateFunction {
  if (!compiled) {
    // strict: an unknown keyword or an ambiguous type in the schema throws
    // here rather than silently validating less than it says.
    const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true, verbose: true })
    compiled = ajv.compile(readProjectSchema())
  }
  return compiled
}

export class CatalogValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(formatProblems(problems))
    this.name = 'CatalogValidationError'
  }
}

export function formatProblems(problems: string[]): string {
  const noun = problems.length === 1 ? 'problem' : 'problems'
  return `projects.json has ${problems.length} ${noun}:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`
}

/** `/orbit/elements/epoch` -> `orbit.elements.epoch`, `/tags/2` -> `tags[2]`. */
function fieldPath(instancePath: string): string {
  return instancePath
    .split('/')
    .slice(1)
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((out, part) => (/^\d+$/.test(part) ? `${out}[${part}]` : out ? `${out}.${part}` : part), '')
}

function show(value: unknown): string {
  const text = JSON.stringify(value)
  if (text === undefined) return String(value)
  return text.length > 60 ? `${text.slice(0, 57)}...` : text
}

function describe(error: ErrorObject): string {
  const field = fieldPath(error.instancePath)
  const at = (child: string): string => (field ? `${field}.${child}` : child)
  const subject = field || 'the entry'
  const params = error.params as Record<string, unknown>

  switch (error.keyword) {
    case 'required':
      return `${at(String(params.missingProperty))} is required`
    case 'additionalProperties':
      return `${at(String(params.additionalProperty))} is not a known field (misspelt? see src/data/project.schema.json)`
    case 'enum':
      return `${subject} must be one of ${(params.allowedValues as unknown[]).map(String).join(', ')} (got ${show(error.data)})`
    case 'type':
      return `${subject} must be ${String(params.type).replace(',', ' or ')} (got ${show(error.data)})`
    case 'pattern':
      return `${subject} is malformed: ${show(error.data)} does not match ${String(params.pattern)}`
    case 'uniqueItems':
      return `${subject} lists the same value more than once`
    default:
      return `${subject} ${error.message ?? 'is invalid'}`
  }
}

/**
 * A nullable field is `anyOf: [<shape>, null]`, so Ajv reports a bad value
 * three ways: the shape's own error, "must be null", and "must match a schema
 * in anyOf". Only the first is useful, so drop the other two whenever a real
 * error exists at the same spot or somewhere inside it.
 */
function withoutAnyOfNoise(errors: ErrorObject[]): ErrorObject[] {
  const isNoise = (error: ErrorObject): boolean =>
    error.keyword === 'anyOf' ||
    (error.keyword === 'type' && (error.params as { type?: unknown }).type === 'null' && /\/anyOf\/\d+\/type$/.test(error.schemaPath))
  const isInside = (path: string, parent: string): boolean => path === parent || path.startsWith(`${parent}/`)
  return errors.filter(
    (error) => !isNoise(error) || !errors.some((other) => !isNoise(other) && isInside(other.instancePath, error.instancePath)),
  )
}

function entryLabel(entry: unknown, index: number): string {
  const record = typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>) : {}
  const title = typeof record.title === 'string' && record.title !== '' ? `"${record.title}"` : `#${index + 1}`
  return typeof record.id === 'number' ? `Project ${title} (id ${record.id})` : `Project ${title}`
}

/** Every problem with the catalog, or [] when it is valid. Never throws on bad data. */
export function validateCatalog(catalog: unknown, options: RuleOptions = {}): string[] {
  if (!Array.isArray(catalog) || catalog.length === 0) return ['projects.json must be a non-empty array of projects']

  const validate = entryValidator()
  const problems: string[] = []
  const wellFormed: Project[] = []

  catalog.forEach((entry: unknown, index) => {
    if (validate(entry)) {
      wellFormed.push(entry as Project)
      return
    }
    const messages = new Set(withoutAnyOfNoise(validate.errors ?? []).map(describe))
    for (const message of messages) problems.push(`${entryLabel(entry, index)}: ${message}`)
  })

  // Cross-record and file rules only look at entries whose shape is trusted;
  // fixing the shape problems above then surfaces any that remain.
  problems.push(...checkCatalogRules(wellFormed, options))
  return problems
}

/** Throws a `CatalogValidationError` listing every problem. */
export function assertValidCatalog(catalog: unknown, options: RuleOptions = {}): asserts catalog is Project[] {
  const problems = validateCatalog(catalog, options)
  if (problems.length > 0) throw new CatalogValidationError(problems)
}
