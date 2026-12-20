import { parse } from 'csv-parse/sync'

export function readCsv(text: string, delimiter = ','): Record<string, string>[] {
  return parse(text, { columns: true, bom: true, skip_empty_lines: true, delimiter })
}

export function field(row: Record<string, string>, name: string): string {
  const value = row[name]
  if (value === undefined) throw new Error(`Missing column "${name}"`)
  return value
}
