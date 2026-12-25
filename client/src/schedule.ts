// Pure date, cadence and schedule helpers for the rota views.
// The schedule year is fixed to 2026, matching the app's data.

import type { Schedule, ChoreEntry, Filter } from './types'

export const YEAR = 2026

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]
export const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]
export const DOWS = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
]
export const DOW3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const DOW2 = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

const DAY_MS = 86400000
const EPSILON = 1e-9

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`
}

export function daysInYear(year = YEAR): number {
  return Math.round((Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY_MS)
}

function parseKey(key: string): { y: number; m: number; d: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null
  const [y, m, d] = key.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null
  }
  return { y, m, d }
}

export function isValidKey(key: string | null | undefined, year = YEAR): key is string {
  if (!key) return false
  const p = parseKey(key)
  return p !== null && p.y === year
}

export function keyFromIndex(index: number, year = YEAR): string {
  return new Date(Date.UTC(year, 0, 1) + index * DAY_MS).toISOString().slice(0, 10)
}

export function indexFromKey(key: string, year = YEAR): number {
  const p = parseKey(key)
  if (!p) return NaN
  return Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(year, 0, 1)) / DAY_MS)
}

export function dateOfKey(key: string): Date {
  const p = parseKey(key)
  if (!p) return new Date(NaN)
  return new Date(Date.UTC(p.y, p.m - 1, p.d))
}

/** "Friday 25 December" */
export function formatFullDate(key: string): string {
  const p = parseKey(key)
  if (!p) return key
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d))
  return `${DOWS[dt.getUTCDay()]} ${p.d} ${MONTHS[p.m - 1]}`
}

/** "Fri 25 Dec" */
export function formatShortDate(key: string): string {
  const p = parseKey(key)
  if (!p) return key
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d))
  return `${DOW3[dt.getUTCDay()]} ${p.d} ${MONTHS_SHORT[p.m - 1]}`
}

/** Today as YYYY-MM-DD. Injectable `now` lets tests pin the date. */
export function todayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/** Rounds to at most two decimals and trims trailing zeros. */
function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Friendly cadence label including the "every " prefix:
 * "every 3 days", "every week", "every 2 weeks", "every 12 hours".
 */
export function cadenceWords(weeks: number): string {
  const days = weeks * 7
  if (days < 1 - EPSILON) {
    const h = round2(weeks * 168)
    return `every ${h} hour${h === 1 ? '' : 's'}`
  }
  if (weeks < 1 - EPSILON) {
    const d = round2(days)
    return `every ${d} day${d === 1 ? '' : 's'}`
  }
  const w = round2(weeks)
  return w === 1 ? 'every week' : `every ${w} weeks`
}

export function filterEntries(entries: ChoreEntry[], filter: Filter): ChoreEntry[] {
  if (filter === 'all') return entries.slice()
  return entries.filter(e => e.person === filter)
}

/** Stable sort by member order; unknown people go last. */
export function sortByPerson(entries: ChoreEntry[], people: string[]): ChoreEntry[] {
  return entries
    .map((entry, index) => ({ entry, index, order: people.indexOf(entry.person) }))
    .sort((a, b) => {
      const ao = a.order < 0 ? Number.MAX_SAFE_INTEGER : a.order
      const bo = b.order < 0 ? Number.MAX_SAFE_INTEGER : b.order
      return ao - bo || a.index - b.index
    })
    .map(x => x.entry)
}

/**
 * Keys from `startKey` inclusive for `count` days, clipped to the end of the
 * year. `startKey` must belong to `year`.
 */
export function dayRange(startKey: string, count: number, year = YEAR): string[] {
  const start = indexFromKey(startKey, year)
  if (Number.isNaN(start) || count <= 0) return []
  const limit = daysInYear(year)
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    const idx = start + i
    if (idx < 0 || idx >= limit) break
    out.push(keyFromIndex(idx, year))
  }
  return out
}

/** Each day in the inclusive key range with its filtered entries. */
export function entriesInRange(
  schedule: Schedule,
  startKey: string,
  endKey: string,
  filter: Filter = 'all',
  year = YEAR,
): Array<{ key: string; entries: ChoreEntry[] }> {
  const start = indexFromKey(startKey, year)
  const end = indexFromKey(endKey, year)
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return []
  return dayRange(startKey, end - start + 1, year).map(key => ({
    key,
    entries: filterEntries(schedule[key] ?? [], filter),
  }))
}

/** First day after `key` with at least one filtered chore, within 45 days. */
export function nextAfter(
  schedule: Schedule,
  key: string,
  filter: Filter = 'all',
  maxDays = 45,
  year = YEAR,
): { key: string; entry: ChoreEntry; total: number } | null {
  const start = indexFromKey(key, year)
  if (Number.isNaN(start)) return null
  const limit = daysInYear(year)
  const end = Math.min(start + maxDays, limit - 1)
  for (let i = start + 1; i <= end; i++) {
    const k = keyFromIndex(i, year)
    const list = filterEntries(schedule[k] ?? [], filter)
    if (list.length) return { key: k, entry: list[0], total: list.length }
  }
  return null
}

/** Number of days in the year with at least one matching chore. */
export function daysWithChores(schedule: Schedule, filter: Filter = 'all', year = YEAR): number {
  let count = 0
  for (const key of Object.keys(schedule)) {
    if (!isValidKey(key, year)) continue
    if (filterEntries(schedule[key] ?? [], filter).length) count++
  }
  return count
}

export interface PersonCounts {
  chores: number
  days: number
}

/** Chore count and distinct active days for each member. */
export function countsByPerson(schedule: Schedule, people: string[], year = YEAR): Record<string, PersonCounts> {
  const out: Record<string, PersonCounts> = {}
  for (const p of people) out[p] = { chores: 0, days: 0 }
  for (const key of Object.keys(schedule)) {
    if (!isValidKey(key, year)) continue
    const seen = new Set<string>()
    for (const entry of schedule[key] ?? []) {
      const rec = out[entry.person]
      if (!rec) continue
      rec.chores++
      if (!seen.has(entry.person)) {
        seen.add(entry.person)
        rec.days++
      }
    }
  }
  return out
}

export function choresInMonth(
  schedule: Schedule,
  year: number,
  monthIndex: number,
  filter: Filter = 'all',
): number {
  const dim = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  let total = 0
  for (let d = 1; d <= dim; d++) {
    const key = `${year}-${pad2(monthIndex + 1)}-${pad2(d)}`
    total += filterEntries(schedule[key] ?? [], filter).length
  }
  return total
}

export function choresInYear(schedule: Schedule, year: number, filter: Filter = 'all'): number {
  let total = 0
  for (let m = 0; m < 12; m++) total += choresInMonth(schedule, year, m, filter)
  return total
}

/** Member indices with a chore on `key`, in member order. */
export function personsOnDay(
  schedule: Schedule,
  key: string,
  people: string[],
  filter: Filter = 'all',
): number[] {
  const entries = filterEntries(schedule[key] ?? [], filter)
  if (!entries.length) return []
  const present = new Set(entries.map(e => e.person))
  const out: number[] = []
  people.forEach((name, i) => {
    if (present.has(name)) out.push(i)
  })
  return out
}
