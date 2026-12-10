// Cadence conversions and labels.
//
// The API and storage use a single unit: weeks. The UI lets people enter a
// cadence in hours, days or weeks and renders stored weeks back in whichever
// unit reads most naturally.

export type CadenceUnit = 'hours' | 'days' | 'weeks'

export const HOURS_PER_WEEK = 168
export const DAYS_PER_WEEK = 7

// Absorbs binary floating-point noise around the unit boundaries, so a cadence
// entered as 24 hours (1/7 week) stays "1d" rather than slipping to "24h".
const EPSILON = 1e-9

/** Rounds to at most two decimals and trims trailing zeros. */
function fmt(n: number): string {
  return Number(n.toFixed(2)).toString()
}

/** Converts a value expressed in `unit` into weeks. */
export function toWeeks(value: number, unit: CadenceUnit): number {
  switch (unit) {
    case 'hours':
      return value / HOURS_PER_WEEK
    case 'days':
      return value / DAYS_PER_WEEK
    case 'weeks':
      return value
  }
}

/**
 * Parses a raw form value into weeks.
 * Returns null for empty, non-numeric, zero and negative input.
 */
export function parseCadence(text: string, unit: CadenceUnit): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const value = Number(trimmed)
  if (!Number.isFinite(value) || value <= 0) return null
  return toWeeks(value, unit)
}

/**
 * Formats stored weeks for display without the "every " prefix:
 * under a day in hours, under a week in days, otherwise in weeks.
 */
export function formatCadence(weeks: number): string {
  const days = weeks * DAYS_PER_WEEK
  if (days < 1 - EPSILON) {
    return `${fmt(weeks * HOURS_PER_WEEK)}h`
  }
  if (weeks < 1 - EPSILON) {
    return `${fmt(days)}d`
  }
  return `${fmt(weeks)}w`
}
