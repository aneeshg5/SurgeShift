export type DayKind = 'Weekday' | 'Saturday' | 'Sunday'

export function dayKind(weekday: number): DayKind {
  if (weekday === 0) return 'Sunday'
  return weekday === 6 ? 'Saturday' : 'Weekday'
}

/** "ILLINI LIMITED SUNDAY" runs the same buses as "ILLINI". */
export function parentVariant(variant: string): string {
  return variant.replace(/ (ALT|EXPRESS|LIMITED|SATURDAY|SUNDAY)\b/g, '')
}

/**
 * The row of MTD's ridership report that a timetable variant belongs to, such as "GREENHOPPER
 * EVENING". Detours, express trips and weekend schedules are counted with their parent.
 */
export function reportRow(variant: string, known: (row: string) => boolean): string {
  const row = parentVariant(variant)
  // Saturday's report has no late night rows. Its evening hours include them.
  return known(row) ? row : row.replace('LATE NIGHT', 'EVENING')
}
