function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function formatScalar(value: unknown): string {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  return String(value)
}

function withContinuation(value: unknown, indent: string): string {
  return formatScalar(value).replace(/\n/g, `\n${indent}`)
}

function renderObjectFields(value: Record<string, unknown>, indent: string): string[] {
  const lines: string[] = []

  for (const [key, field] of Object.entries(value)) {
    if (Array.isArray(field)) {
      if (field.length === 0) {
        lines.push(`${indent}${key}: []`)
        continue
      }
      lines.push(`${indent}${key}:`)
      lines.push(...renderArrayItems(field, `${indent}  `))
    } else if (isPlainObject(field)) {
      const entries = Object.entries(field)
      if (entries.length === 0) {
        lines.push(`${indent}${key}: {}`)
        continue
      }
      lines.push(`${indent}${key}:`)
      lines.push(...renderObjectFields(field, `${indent}  `))
    } else {
      lines.push(`${indent}${key}: ${withContinuation(field, `${indent}  `)}`)
    }
  }

  return lines
}

function renderArrayItems(items: unknown[], indent: string): string[] {
  const lines: string[] = []

  for (const item of items) {
    if (Array.isArray(item)) {
      if (item.length === 0) {
        lines.push(`${indent}- []`)
        continue
      }
      lines.push(`${indent}-`)
      lines.push(...renderArrayItems(item, `${indent}  `))
    } else if (isPlainObject(item)) {
      const entries = Object.entries(item)
      if (entries.length === 0) {
        lines.push(`${indent}- {}`)
        continue
      }
      const itemLines = renderObjectFields(item, '')
      lines.push(`${indent}- ${itemLines[0]}`)
      lines.push(...itemLines.slice(1).map((line) => `${indent}  ${line}`))
    } else {
      lines.push(`${indent}- ${withContinuation(item, `${indent}  `)}`)
    }
  }

  return lines
}

export function jsonToMarkdown(value: unknown): string {
  if (Array.isArray(value)) return renderArrayItems(value, '').join('\n')
  if (isPlainObject(value)) return renderObjectFields(value, '').join('\n')
  return formatScalar(value)
}
