import { readFileSync, writeFileSync } from 'node:fs'
import { GENERATED_TYPES_PATH, SCHEMA_PATH } from './paths'

/**
 * JSON Schema -> TypeScript, for the one schema this repo has
 * (src/data/project.schema.json). It handles the subset that schema uses and
 * refuses everything else loudly: a keyword it does not understand throws
 * instead of being skipped, so the generated types can never quietly say less
 * than the schema validates. Validation itself is Ajv's job (validate.ts); this
 * only has to describe the same shapes to the compiler.
 */

export interface SchemaNode {
  $ref?: string
  title?: string
  description?: string
  type?: string | string[]
  enum?: unknown[]
  const?: unknown
  properties?: Record<string, SchemaNode>
  required?: string[]
  additionalProperties?: boolean
  items?: SchemaNode
  anyOf?: SchemaNode[]
  oneOf?: SchemaNode[]
  $defs?: Record<string, SchemaNode>
  [keyword: string]: unknown
}

/** Keywords that decide the TypeScript type. */
const SHAPE_KEYWORDS = new Set([
  '$ref', 'title', 'description', 'type', 'enum', 'const', 'properties', 'required',
  'additionalProperties', 'items', 'anyOf', 'oneOf', '$defs',
])

/** Keywords that only constrain values (validate.ts enforces them); no effect on the type. */
const CONSTRAINT_KEYWORDS = new Set([
  '$schema', '$id', '$comment', 'default', 'examples', 'pattern', 'format', 'minLength', 'maxLength',
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minItems', 'maxItems', 'uniqueItems',
  'minProperties', 'maxProperties',
])

const HEADER = `// @generated from src/data/project.schema.json by vite-plugins/catalog/generateTypes.ts.
// Do not edit by hand: change the schema, then run \`npm run gen:schema\`.
// (The dev server rewrites this file when the schema changes; \`npm run build\` and
// \`npm run validate:projects\` fail when it is stale.)
`

const quote = (value: string): string => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`

function literal(value: unknown, path: string): string {
  if (typeof value === 'string') return quote(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value === null) return 'null'
  throw new Error(`${path}: only string, number, boolean and null literals are supported`)
}

function union(members: string[]): string {
  return [...new Set(members)].join(' | ')
}

function docComment(description: string | undefined, indent: string): string {
  if (!description) return ''
  const text = description.replace(/\*\//g, '*\\/').trim()
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    if (line && line.length + 1 + word.length > 96) {
      lines.push(line)
      line = word
    } else {
      line = line ? `${line} ${word}` : word
    }
  }
  if (line) lines.push(line)
  if (lines.length === 1) return `${indent}/** ${lines[0]} */\n`
  return `${indent}/**\n${lines.map((l) => `${indent} * ${l}`).join('\n')}\n${indent} */\n`
}

class Emitter {
  constructor(private readonly root: SchemaNode) {}

  private resolveRef(ref: string, path: string): SchemaNode {
    const match = /^#\/\$defs\/([A-Za-z0-9_-]+)$/.exec(ref)
    const def = match?.[1] ? this.root.$defs?.[match[1]] : undefined
    if (!def) throw new Error(`${path}: cannot resolve $ref "${ref}" (only #/$defs/<name> is supported)`)
    return def
  }

  private checkKeywords(node: SchemaNode, path: string): void {
    for (const keyword of Object.keys(node)) {
      if (!SHAPE_KEYWORDS.has(keyword) && !CONSTRAINT_KEYWORDS.has(keyword)) {
        throw new Error(`${path}: unsupported JSON Schema keyword "${keyword}" (add support in generateTypes.ts or remove it)`)
      }
    }
  }

  /** The TypeScript type expression for a schema node. */
  expr(node: SchemaNode, path: string, indent: string): string {
    this.checkKeywords(node, path)

    if (node.$ref !== undefined) {
      const target = this.resolveRef(node.$ref, path)
      // A def with a title is a named, exported type; one without is inlined.
      return target.title ?? this.expr(target, node.$ref, indent)
    }
    if (node.enum) return union(node.enum.map((value) => literal(value, path)))
    if ('const' in node) return literal(node.const, path)

    const branches = node.anyOf ?? node.oneOf
    if (branches) return union(branches.map((branch, i) => this.expr(branch, `${path}.anyOf[${i}]`, indent)))

    if (node.type === undefined) throw new Error(`${path}: schema has no type, $ref, enum or anyOf`)
    const types = Array.isArray(node.type) ? node.type : [node.type]
    return union(types.map((type) => this.primitive(type, node, path, indent)))
  }

  private primitive(type: string, node: SchemaNode, path: string, indent: string): string {
    switch (type) {
      case 'string':
        return 'string'
      case 'integer':
      case 'number':
        return 'number'
      case 'boolean':
        return 'boolean'
      case 'null':
        return 'null'
      case 'array': {
        if (!node.items) throw new Error(`${path}: array schemas need \`items\``)
        const item = this.expr(node.items, `${path}[]`, indent)
        return /[|&]/.test(item) ? `(${item})[]` : `${item}[]`
      }
      case 'object':
        return this.objectBody(node, path, indent)
      default:
        throw new Error(`${path}: unsupported type "${type}"`)
    }
  }

  /** `{ ... }` with one line per property. */
  objectBody(node: SchemaNode, path: string, indent: string): string {
    if (node.additionalProperties !== false) {
      throw new Error(`${path}: object schemas must set additionalProperties: false, so a misspelt field is an error and not silently ignored`)
    }
    const required = new Set(node.required ?? [])
    const inner = `${indent}  `
    const lines = Object.entries(node.properties ?? {}).map(([key, child]) => {
      if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) throw new Error(`${path}.${key}: property names must be plain identifiers`)
      const optional = required.has(key) ? '' : '?'
      return `${docComment(child.description, inner)}${inner}${key}${optional}: ${this.expr(child, `${path}.${key}`, inner)};`
    })
    for (const key of required) {
      if (!node.properties?.[key]) throw new Error(`${path}: "${key}" is required but has no property definition`)
    }
    return `{\n${lines.join('\n')}\n${indent}}`
  }

  /** `export interface` for objects, `export type` for everything else. */
  declaration(node: SchemaNode, path: string): string {
    const name = node.title
    if (!name) throw new Error(`${path}: only titled schemas can be declared`)
    this.checkKeywords(node, path)
    const doc = docComment(node.description, '')
    if (node.type === 'object') return `${doc}export interface ${name} ${this.objectBody(node, path, '')}\n`
    return `${doc}export type ${name} = ${this.expr(node, path, '')};\n`
  }
}

/** The full text of the generated types module for a schema. */
export function generateProjectTypes(schema: SchemaNode): string {
  const emitter = new Emitter(schema)
  const declarations: string[] = []
  for (const [key, def] of Object.entries(schema.$defs ?? {})) {
    if (def.title) declarations.push(emitter.declaration(def, `$defs.${key}`))
  }
  declarations.push(emitter.declaration(schema, '$'))
  return `${HEADER}\n${declarations.join('\n')}`
}

export function readProjectSchema(): SchemaNode {
  return JSON.parse(readFileSync(SCHEMA_PATH, 'utf8')) as SchemaNode
}

export interface TypesStatus {
  /** What the generated file should contain. */
  expected: string
  /** True when the file on disk already matches. */
  fresh: boolean
}

export function checkGeneratedTypes(): TypesStatus {
  const expected = generateProjectTypes(readProjectSchema())
  let current = ''
  try {
    current = readFileSync(GENERATED_TYPES_PATH, 'utf8')
  } catch {
    // missing file counts as stale
  }
  return { expected, fresh: current === expected }
}

/** Rewrites the generated file when stale; returns whether it changed. */
export function writeGeneratedTypes(): boolean {
  const { expected, fresh } = checkGeneratedTypes()
  if (fresh) return false
  writeFileSync(GENERATED_TYPES_PATH, expected)
  return true
}
