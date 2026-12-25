import { describe, it, expect } from 'vitest'
import {
  cadenceWords,
  formatFullDate,
  formatShortDate,
  keyFromIndex,
  indexFromKey,
  isValidKey,
  dayRange,
  nextAfter,
  entriesInRange,
  daysWithChores,
  countsByPerson,
  choresInMonth,
  choresInYear,
  personsOnDay,
  sortByPerson,
  todayKey,
} from './schedule'
import type { Schedule } from './types'

const schedule: Schedule = {
  '2026-01-01': [
    { name: 'Kitchen Trash', person: 'Alison' },
    { name: 'Bathroom Trash', person: 'Kevina' },
  ],
  '2026-01-03': [
    { name: 'Kitchen Trash', person: 'Alison' },
  ],
  '2026-02-01': [
    { name: 'Bathroom Floor', person: 'Alison' },
  ],
  '2026-12-31': [
    { name: 'Dishes', person: 'Kevina' },
  ],
}

describe('cadenceWords', () => {
  it('uses friendly words for days, weeks and hours', () => {
    expect(cadenceWords(3 / 7)).toBe('every 3 days')
    expect(cadenceWords(1)).toBe('every week')
    expect(cadenceWords(2)).toBe('every 2 weeks')
    expect(cadenceWords(12 / 168)).toBe('every 12 hours')
    expect(cadenceWords(1 / 168)).toBe('every 1 hour')
    expect(cadenceWords(1 / 7)).toBe('every 1 day')
    expect(cadenceWords(1.5)).toBe('every 1.5 weeks')
    expect(cadenceWords(2 / 7)).toBe('every 2 days')
  })

  it('trims trailing zeros from decimals', () => {
    expect(cadenceWords(2.0)).toBe('every 2 weeks')
    expect(cadenceWords(2 / 7)).not.toBe('every 2.0 days')
  })
})

describe('date helpers', () => {
  it('formats full and short date labels', () => {
    expect(formatFullDate('2026-12-25')).toBe('Friday 25 December')
    expect(formatShortDate('2026-12-25')).toBe('Fri 25 Dec')
    expect(formatFullDate('2026-01-01')).toBe('Thursday 1 January')
    expect(formatShortDate('2026-01-01')).toBe('Thu 1 Jan')
  })

  it('maps indices to keys and back across the year', () => {
    expect(keyFromIndex(0)).toBe('2026-01-01')
    expect(keyFromIndex(364)).toBe('2026-12-31')
    expect(indexFromKey('2026-01-01')).toBe(0)
    expect(indexFromKey('2026-12-31')).toBe(364)
    expect(indexFromKey('2026-12-25')).toBe(358)
  })

  it('validates keys including impossible dates', () => {
    expect(isValidKey('2026-12-31')).toBe(true)
    expect(isValidKey('2026-02-30')).toBe(false)
    expect(isValidKey('2025-12-31')).toBe(false)
    expect(isValidKey(null)).toBe(false)
    expect(isValidKey('')).toBe(false)
  })

  it('uses an injectable now for todayKey', () => {
    expect(todayKey(new Date('2026-12-25T12:00:00Z'))).toBe('2026-12-25')
  })

  it('dayRange clips at the end of the year', () => {
    expect(dayRange('2026-12-29', 7)).toEqual(['2026-12-29', '2026-12-30', '2026-12-31'])
    expect(dayRange('2026-12-31', 1)).toEqual(['2026-12-31'])
    expect(dayRange('2026-12-31', 7)).toEqual(['2026-12-31'])
    expect(dayRange('2026-12-25', 7)).toHaveLength(7)
    expect(dayRange('2026-12-31', 0)).toEqual([])
    expect(dayRange('not-a-date', 7)).toEqual([])
  })
})

describe('schedule helpers', () => {
  it('nextAfter finds the next matching day and stops at year end', () => {
    expect(nextAfter(schedule, '2026-01-02')).toMatchObject({
      key: '2026-01-03',
      entry: { name: 'Kitchen Trash', person: 'Alison' },
      total: 1,
    })
    expect(nextAfter({}, '2026-01-01')).toBeNull()
    expect(nextAfter(schedule, '2026-01-01', 'Alison')).toMatchObject({ key: '2026-01-03' })
    expect(nextAfter(schedule, '2026-12-30', 'Kevina')).toMatchObject({ key: '2026-12-31' })
    expect(nextAfter(schedule, '2026-12-31')).toBeNull()
  })

  it('entriesInRange returns each day with filtered entries', () => {
    const range = entriesInRange(schedule, '2026-01-01', '2026-01-04')
    expect(range.map(r => r.key)).toEqual([
      '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04',
    ])
    expect(range.map(r => r.entries.length)).toEqual([2, 0, 1, 0])
    // Reversed or invalid ranges are empty.
    expect(entriesInRange(schedule, '2026-01-04', '2026-01-01')).toEqual([])
  })

  it('daysWithChores counts days and honours the filter', () => {
    expect(daysWithChores(schedule)).toBe(4)
    expect(daysWithChores(schedule, 'Kevina')).toBe(2)
    expect(daysWithChores({}, 'all')).toBe(0)
  })

  it('countsByPerson totals chores and distinct days', () => {
    expect(countsByPerson(schedule, ['Alison', 'Kevina', 'Sam'])).toEqual({
      Alison: { chores: 3, days: 3 },
      Kevina: { chores: 2, days: 2 },
      Sam: { chores: 0, days: 0 },
    })
  })

  it('counts chores per month and per year with filters', () => {
    expect(choresInMonth(schedule, 2026, 0, 'all')).toBe(3)
    expect(choresInMonth(schedule, 2026, 0, 'Alison')).toBe(2)
    expect(choresInMonth(schedule, 2026, 1, 'all')).toBe(1)
    expect(choresInMonth(schedule, 2026, 11, 'all')).toBe(1)
    expect(choresInYear(schedule, 2026, 'all')).toBe(5)
    expect(choresInYear(schedule, 2026, 'Kevina')).toBe(2)
    expect(choresInYear({}, 2026, 'all')).toBe(0)
  })

  it('personsOnDay returns unique member indices in member order', () => {
    const people = ['Alison', 'Kevina', 'Sam']
    expect(personsOnDay(schedule, '2026-01-01', people)).toEqual([0, 1])
    expect(personsOnDay(schedule, '2026-01-03', people)).toEqual([0])
    expect(personsOnDay(schedule, '2026-01-02', people)).toEqual([])
    expect(personsOnDay(schedule, '2026-01-01', people, 'Kevina')).toEqual([1])
  })

  it('sortByPerson orders entries by member index', () => {
    const people = ['Alison', 'Kevina', 'Sam']
    const sorted = sortByPerson(
      [
        { name: 'B', person: 'Kevina' },
        { name: 'C', person: 'Alison' },
        { name: 'D', person: 'Unknown' },
        { name: 'A', person: 'Kevina' },
      ],
      people,
    )
    expect(sorted.map(e => `${e.person}:${e.name}`)).toEqual([
      'Alison:C', 'Kevina:B', 'Kevina:A', 'Unknown:D',
    ])
  })
})
