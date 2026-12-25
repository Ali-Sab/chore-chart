import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import type { CSSProperties, ReactNode, KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Schedule, Filter, ChoreEntry, GroupInfo, ChoreInfo } from './types'
import { parseCadence } from './cadence'
import type { CadenceUnit } from './cadence'
import { FAMILY_THEMES, schemeTheme, lastSchemeFor, useTheme } from './themes'
import type { ThemeFamily } from './themes'
import {
  YEAR,
  MONTHS,
  MONTHS_SHORT,
  DOWS,
  DOW3,
  DOW2,
  pad2,
  keyFromIndex,
  indexFromKey,
  formatFullDate,
  formatShortDate,
  todayKey,
  cadenceWords,
  filterEntries,
  sortByPerson,
  dayRange,
  nextAfter,
  daysWithChores,
  countsByPerson,
  choresInMonth,
  choresInYear,
  personsOnDay,
} from './schedule'

// ── Small helpers ─────────────────────────────────────────────────────────────

function pcls(i: number): string {
  return `p${((i % 4) + 4) % 4}`
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth'
}

function nextFrame(fn: () => void): number {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(fn)
  return window.setTimeout(fn, 0)
}

function cancelFrame(id: number): void {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id)
  else window.clearTimeout(id)
}

function IconPlus() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path d="M8 3.2v9.6M3.2 8h9.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function IconX({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function DayRows({
  entries,
  people,
  cadenceFor,
}: {
  entries: ChoreEntry[]
  people: string[]
  cadenceFor: (entry: ChoreEntry) => string | null
}) {
  return (
    <ul className="day-list">
      {entries.map((e, idx) => {
        const pi = people.indexOf(e.person)
        const slot = pi < 0 ? 0 : pi
        const meta = cadenceFor(e)
        return (
          <li className="day-row" key={`${e.person}-${e.name}-${idx}`}>
            <span className={`who ${pcls(slot)}`} title={e.person}>{e.person}</span>
            <span className="chore">{e.name}</span>
            {meta && <span className="meta">{meta}</span>}
          </li>
        )
      })}
    </ul>
  )
}

// ── View switch ───────────────────────────────────────────────────────────────

function ViewSwitch({ view, onChange }: { view: 'week' | 'year'; onChange: (v: 'week' | 'year') => void }) {
  return (
    <div className="seg" role="group" aria-label="View">
      <button type="button" aria-pressed={view === 'week'} onClick={() => onChange('week')}>Week</button>
      <button type="button" aria-pressed={view === 'year'} onClick={() => onChange('year')}>Year</button>
    </div>
  )
}

// ── Add a chore form (rail, phone sheet, Manage) ──────────────────────────────

function AddChoreForm({
  suffix,
  groupId,
  members,
  defaultAssignee,
  baseURL,
  announce,
  onAdded,
  autoFocus,
}: {
  suffix: '' | 'S' | 'M'
  groupId: number
  members: string[]
  defaultAssignee: string
  baseURL: string
  announce: (text: string) => void
  onAdded: (created: ChoreInfo) => void
  autoFocus?: boolean
}) {
  const [name, setName] = useState('')
  const [assignee, setAssignee] = useState(() =>
    defaultAssignee && members.includes(defaultAssignee) ? defaultAssignee : (members[0] ?? ''),
  )
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState<CadenceUnit>('weeks')
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (defaultAssignee && members.includes(defaultAssignee)) setAssignee(defaultAssignee)
  }, [defaultAssignee, members])

  useEffect(() => {
    setAssignee(prev =>
      members.includes(prev) ? prev : (defaultAssignee && members.includes(defaultAssignee) ? defaultAssignee : (members[0] ?? '')),
    )
  }, [members, defaultAssignee])

  const add = async () => {
    const trimmed = name.trim()
    const weeks = parseCadence(amount, unit)
    if (!trimmed || !assignee || weeks === null) {
      setOk('')
      setError('Fill in all chore fields with valid values.')
      return
    }
    setError('')
    try {
      const r = await fetch(baseURL + `api/groups/${groupId}/chores`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, assigned_to: assignee, cadence_weeks: weeks }),
      })
      const body = await r.json().catch(() => ({}))
      if (r.ok) {
        const words = cadenceWords(weeks)
        setName('')
        setAmount('')
        setError('')
        setOk(`Added ${trimmed} for ${assignee} · ${words}.`)
        announce(`Added ${trimmed} for ${assignee}, ${words}.`)
        onAdded(body as ChoreInfo)
        nameRef.current?.focus()
      } else {
        setOk('')
        setError((body as { error?: string }).error ?? 'Failed to add chore.')
      }
    } catch {
      setOk('')
      setError('Network error. Please try again.')
    }
  }

  const onEnter = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void add()
    }
  }

  const nameInput = (
    <input
      id={`addName${suffix}`}
      ref={nameRef}
      className={`field${suffix === 'M' ? ' cf-name' : ''}`}
      type="text"
      placeholder="Chore name"
      aria-label="Chore name"
      autoComplete="off"
      autoFocus={autoFocus}
      value={name}
      onChange={e => setName(e.target.value)}
      onKeyDown={onEnter}
    />
  )
  const whoSelect = (
    <select
      id={`addWho${suffix}`}
      className={`field${suffix === 'M' ? ' cf-who' : ''}`}
      aria-label="Assign to"
      value={assignee}
      onChange={e => setAssignee(e.target.value)}
    >
      {members.map(m => <option key={m} value={m}>{m}</option>)}
    </select>
  )
  const amountInput = (
    <input
      id={`addAmt${suffix}`}
      className={`field${suffix === 'M' ? ' cf-amt' : ''}`}
      type="number"
      min={0}
      step="any"
      placeholder="Amount"
      aria-label="Cadence amount"
      inputMode="decimal"
      value={amount}
      onChange={e => setAmount(e.target.value)}
      onKeyDown={onEnter}
    />
  )
  const unitSelect = (
    <select
      id={`addUnit${suffix}`}
      className={`field${suffix === 'M' ? ' cf-unit' : ''}`}
      aria-label="Cadence unit"
      value={unit}
      onChange={e => setUnit(e.target.value as CadenceUnit)}
    >
      <option value="hours">Hours</option>
      <option value="days">Days</option>
      <option value="weeks">Weeks</option>
    </select>
  )
  const button = (
    <button
      type="button"
      className={`btn-primary${suffix === 'M' ? ' cf-add' : ''}`}
      onClick={() => void add()}
      aria-label="Add chore"
    >
      Add chore
    </button>
  )
  const errLine = error ? <p id={`addErr${suffix}`} className="err" role="alert">{error}</p> : null
  const okLine = ok ? <p id={`addOk${suffix}`} className="ok" role="status">{ok}</p> : null

  if (suffix === 'M') {
    return (
      <>
        <div className="choreform">
          {nameInput}
          {whoSelect}
          {amountInput}
          {unitSelect}
          {button}
        </div>
        {errLine}
        {okLine}
      </>
    )
  }

  return (
    <div className="addform">
      {nameInput}
      {whoSelect}
      <div className="addrow2">
        {amountInput}
        {unitSelect}
      </div>
      {button}
      {errLine}
      {okLine}
    </div>
  )
}

// ── Today panel ───────────────────────────────────────────────────────────────

function TodayPanel({
  today,
  entries,
  filter,
  schedule,
  people,
  cadenceFor,
}: {
  today: string
  entries: ChoreEntry[]
  filter: Filter
  schedule: Schedule
  people: string[]
  cadenceFor: (entry: ChoreEntry) => string | null
}) {
  const d = new Date(today + 'T00:00:00Z')
  const dow = DOWS[d.getUTCDay()]
  const dayNum = d.getUTCDate()
  const monthName = MONTHS[d.getUTCMonth()]
  const countText = entries.length
    ? plural(entries.length, 'chore') + (filter === 'all' ? '' : ` for ${filter}`)
    : ''
  const nx = entries.length ? null : nextAfter(schedule, today, filter)

  return (
    <section className="panel today" id="todayPanel" aria-labelledby="todayTitle">
      <div className="day-head">
        <h2 id="todayTitle" tabIndex={-1}>
          {dow} <span className="dnum">{dayNum}</span> {monthName}
        </h2>
        <span className="badge badge-today">Today</span>
        {countText && <span className="day-count" id="dayCount">{countText}</span>}
      </div>
      {entries.length > 0 ? (
        <DayRows entries={entries} people={people} cadenceFor={cadenceFor} />
      ) : (
        <ul className="day-list">
          <li className="day-empty">
            <p className="de-line">
              Nothing scheduled today{filter === 'all' ? '' : ` for ${filter}`}.
            </p>
            {nx && (
              <p className="de-next">
                Next: {nx.entry.name} · {nx.entry.person}, {formatFullDate(nx.key)}
                {nx.total > 1 ? ` (+${nx.total - 1} more)` : ''}
              </p>
            )}
          </li>
        </ul>
      )}
    </section>
  )
}

// ── The rest of the week ──────────────────────────────────────────────────────

function RestOfWeek({
  today,
  schedule,
  filter,
  people,
}: {
  today: string
  schedule: Schedule
  filter: Filter
  people: string[]
}) {
  const days = dayRange(today, 7).slice(1)
  const dayEntries = days.map(key => ({
    key,
    entries: sortByPerson(filterEntries(schedule[key] ?? [], filter), people),
  }))
  const total = dayEntries.reduce((n, d) => n + d.entries.length, 0)

  return (
    <section className="panel week" id="weekPanel" aria-labelledby="weekTitle">
      <div className="week-head">
        <h2 className="week-title" id="weekTitle">The rest of the week</h2>
        {days.length > 0 && (
          <span className="week-meta" id="weekMeta">
            <span className="wm-range">
              {formatShortDate(days[0])} – {formatShortDate(days[days.length - 1])} ·{' '}
            </span>
            {plural(total, 'chore')}
          </span>
        )}
      </div>
      {dayEntries.length === 0 ? (
        <p className="week-empty">That’s the end of the {YEAR} rota.</p>
      ) : (
        <ul className="rest-list">
          {dayEntries.map(({ key, entries }) => (
            <li className="rest-day" key={key}>
              <span className="rd-date">{formatShortDate(key)}</span>
              <span className="rd-items">
                {entries.length === 0 ? (
                  <span className="rd-none">Nothing</span>
                ) : (
                  entries.map((e, idx) => {
                    const pi = people.indexOf(e.person)
                    const slot = pi < 0 ? 0 : pi
                    return (
                      <span className="ri" key={`${e.person}-${e.name}-${idx}`}>
                        <span className={`who ${pcls(slot)}`} title={e.person}>{e.person}</span>
                        <span>{e.name}</span>
                      </span>
                    )
                  })
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ── Next 7 days strip ─────────────────────────────────────────────────────────

function Strip({
  today,
  todayIdx,
  schedule,
  filter,
  people,
  onOpenDay,
  onOpenAdd,
}: {
  today: string
  todayIdx: number
  schedule: Schedule
  filter: Filter
  people: string[]
  onOpenDay: (key: string) => void
  onOpenAdd: () => void
}) {
  const cells: ReactNode[] = []
  for (let i = 0; i < 7; i++) {
    const idx = todayIdx + i
    if (idx > 364) break
    const key = keyFromIndex(idx)
    const d = new Date(key + 'T00:00:00Z')
    const entries = sortByPerson(filterEntries(schedule[key] ?? [], filter), people)
    const n = entries.length
    const ps = personsOnDay(schedule, key, people, filter)
    const dots = ps.length
      ? ps.map(pi => <i key={pi} className={pcls(pi)} />)
      : <i className="blank" />
    const label = `${formatFullDate(key)}, ${n ? plural(n, 'chore') : 'nothing scheduled'}${i === 0 ? ' (today)' : ''}. Opens the Year view at this day.`
    cells.push(
      <button
        key={key}
        type="button"
        className={`strip-day${i === 0 ? ' is-today' : ''}`}
        data-strip-day={key}
        aria-label={label}
        onClick={() => onOpenDay(key)}
      >
        <span className="sd-dw" aria-hidden="true">{DOW3[d.getUTCDay()]}</span>
        <span className="sd-dn" aria-hidden="true">{d.getUTCDate()}</span>
        <span className="sd-dots" aria-hidden="true">{dots}</span>
      </button>,
    )
  }

  return (
    <section className="panel strip" id="stripPanel" aria-labelledby="stripLabel">
      <div className="strip-head">
        <span className="strip-label" id="stripLabel">Next 7 days</span>
        <button type="button" className="pill strip-add" onClick={onOpenAdd} aria-label="Add a chore">
          <IconPlus />
          Add a chore
        </button>
      </div>
      <div className="strip-days" role="group" aria-labelledby="stripLabel">
        {cells}
      </div>
    </section>
  )
}

// ── The Rota Ribbon ───────────────────────────────────────────────────────────

function RotaRibbon({
  people,
  schedule,
  filter,
  today,
  todayIdx,
  ribDay,
  onRibDay,
  onOpenDay,
}: {
  people: string[]
  schedule: Schedule
  filter: Filter
  today: string
  todayIdx: number
  ribDay: number
  onRibDay: (i: number) => void
  onOpenDay: (key: string) => void
}) {
  const mainRef = useRef<HTMLDivElement>(null)

  const clampedRibDay = Math.max(0, Math.min(364, ribDay))

  const yearData = useMemo(() => {
    const vis = filter === 'all' ? people : people.filter(n => n === filter)
    const monthData = MONTHS.map((_, m) => {
      const dim = new Date(Date.UTC(YEAR, m + 1, 0)).getUTCDate()
      const days: Array<{ key: string; i: number; ticks: Array<{ row: number; cls: string }> }> = []
      for (let d = 1; d <= dim; d++) {
        const key = `${YEAR}-${pad2(m + 1)}-${pad2(d)}`
        const i = indexFromKey(key)
        const list = filterEntries(schedule[key] ?? [], filter)
        const seen = new Set<number>()
        const ticks: Array<{ row: number; cls: string }> = []
        for (const e of list) {
          let pi = people.indexOf(e.person)
          if (pi < 0) pi = 0
          const person = people[pi]
          const row = vis.indexOf(person)
          if (row < 0 || seen.has(row)) continue
          seen.add(row)
          ticks.push({ row, cls: pcls(pi) })
        }
        days.push({ key, i, ticks })
      }
      return { dim, days }
    })

    let sumText: string
    let totals: Array<{ name: string; index: number; chores: number }>
    if (filter === 'all') {
      const dw = daysWithChores(schedule, 'all')
      sumText = `${dw} days with chores · ${365 - dw} with none`
      const counts = countsByPerson(schedule, people)
      totals = people.map((n, i) => ({ name: n, index: i, chores: counts[n]?.chores ?? 0 }))
    } else {
      const counts = countsByPerson(schedule, [filter])
      const cnt = counts[filter]?.chores ?? 0
      const dd = counts[filter]?.days ?? 0
      sumText = `${filter} · ${plural(cnt, 'chore')} on ${plural(dd, 'day')}`
      totals = [{ name: filter, index: Math.max(people.indexOf(filter), 0), chores: cnt }]
    }
    return { vis, monthData, sumText, totals }
  }, [people, filter, schedule])

  const cursorKey = keyFromIndex(clampedRibDay)
  const cursorEntries = sortByPerson(filterEntries(schedule[cursorKey] ?? [], filter), people)
  const readout = `${formatShortDate(cursorKey)} · ${cursorEntries.length
    ? `${plural(cursorEntries.length, 'chore')} · ${cursorEntries.map(e => `${e.name} (${e.person})`).join(', ')}`
    : 'nothing scheduled'}`
  const valueText = `${formatFullDate(cursorKey)}, ${cursorEntries.length
    ? `${plural(cursorEntries.length, 'chore')}: ${cursorEntries.map(e => `${e.name}, ${e.person}`).join('; ')}`
    : 'nothing scheduled'}`

  useEffect(() => {
    const scrollToToday = () => {
      const m = mainRef.current
      if (!m || m.scrollWidth <= m.clientWidth + 2) return
      const max = m.scrollWidth - m.clientWidth
      const x = ((todayIdx + 0.5) / 365) * m.scrollWidth - m.clientWidth * 0.8
      m.scrollLeft = Math.max(0, Math.min(max, x))
    }
    const raf = nextFrame(scrollToToday)
    window.addEventListener('resize', scrollToToday)
    return () => {
      cancelFrame(raf)
      window.removeEventListener('resize', scrollToToday)
    }
  }, [todayIdx, schedule, filter, people])

  const np = Math.max(1, yearData.vis.length)

  return (
    <section
      className="panel ribbon"
      id="ribbon"
      aria-labelledby="ribTitle"
      style={{ '--np': np } as CSSProperties}
    >
      <div className="rib-head">
        <h2 className="rib-title" id="ribTitle">{YEAR} at a glance</h2>
        <span className="rib-read" id="ribRead" aria-hidden="true">{readout}</span>
      </div>
      <div className="rib-body">
        <div className="rib-names" id="ribNames" aria-hidden="true">
          {yearData.vis.map(n => <span key={n} title={n}>{n}</span>)}
        </div>
        <div className="rib-main" ref={mainRef}>
          <div className="rib-months" id="ribMonths" aria-hidden="true">
            {yearData.monthData.map((mo, m) => (
              <span key={m} style={{ flexGrow: mo.dim }}>{MONTHS_SHORT[m]}</span>
            ))}
          </div>
          <div
            className="rib-track"
            id="ribTrack"
            role="slider"
            tabIndex={0}
            aria-label="Day of the 2026 rota. Arrow keys pick a day; Enter opens it in the Year view."
            aria-valuemin={0}
            aria-valuemax={364}
            aria-valuenow={clampedRibDay}
            aria-valuetext={valueText}
            onPointerMove={e => {
              if (e.pointerType === 'touch') return
              const d = (e.target as Element).closest?.('.rib-d')
              if (!d) return
              const i = Number(d.getAttribute('data-i'))
              if (!Number.isNaN(i)) onRibDay(i)
            }}
            onPointerLeave={() => onRibDay(todayIdx)}
            onClick={e => {
              const d = (e.target as Element).closest?.('.rib-d')
              if (!d) return
              const key = d.getAttribute('data-key')
              if (key) onOpenDay(key)
            }}
            onKeyDown={e => {
                let i = clampedRibDay
                const k = e.key
                if (k === 'ArrowLeft') i -= 1
                else if (k === 'ArrowRight') i += 1
                else if (k === 'ArrowUp') i -= 7
                else if (k === 'ArrowDown') i += 7
                else if (k === 'Home') i = 0
                else if (k === 'End') i = 364
                else if (k === 'Enter' || k === ' ') {
                  e.preventDefault()
                  onOpenDay(keyFromIndex(clampedRibDay))
                  return
                } else return
                e.preventDefault()
                onRibDay(Math.max(0, Math.min(364, i)))
              }}
          >
            {yearData.monthData.map((mo, m) => (
              <div className="rib-m" key={m} style={{ flexGrow: mo.dim }}>
                <div className="rib-days">
                  {mo.days.map(d => (
                    <div
                      key={d.key}
                      className={`rib-d${d.key === today ? ' is-today' : ''}${d.i === clampedRibDay ? ' is-cursor' : ''}`}
                      data-i={d.i}
                      data-key={d.key}
                    >
                      {d.ticks.map(t => (
                        <i key={t.row} className={t.cls} style={{ gridRow: t.row + 1 }} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="rib-foot">
        <span className="rib-sum" id="ribSum">{yearData.sumText}</span>
        <ul className="rib-tot" id="ribTot" aria-label="Chores in 2026 by person">
          {yearData.totals.map(t => (
            <li key={t.name}>
              <span className={`pdot ${pcls(t.index)}`} aria-hidden="true" />
              {t.name} <b>{t.chores}</b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

// ── Year view month card and day panel ────────────────────────────────────────

function DayPanel({
  dateKey,
  entries,
  filter,
  today,
  people,
  cadenceFor,
  onClose,
}: {
  dateKey: string
  entries: ChoreEntry[]
  filter: Filter
  today: string
  people: string[]
  cadenceFor: (entry: ChoreEntry) => string | null
  onClose: () => void
}) {
  const countText = plural(entries.length, 'chore') + (filter !== 'all' ? ` · ${filter}` : '')
  return (
    <div className="daypanel" id="daypanel" role="region" aria-label={`Chores on ${formatFullDate(dateKey)}`}>
      <div className="dp-head">
        <span className="dp-date">{formatFullDate(dateKey)}</span>
        {dateKey === today && <span className="badge badge-today">Today</span>}
        <span className="dp-count">{countText}</span>
        <button type="button" className="iconbtn dp-close" onClick={onClose} aria-label="Close detail panel">
          <IconX />
        </button>
      </div>
      {entries.length > 0 ? (
        <DayRows entries={entries} people={people} cadenceFor={cadenceFor} />
      ) : (
        <p className="dp-empty">No chores scheduled{filter === 'all' ? '' : ` for ${filter}`}.</p>
      )}
    </div>
  )
}

function MonthCard({
  monthIndex,
  today,
  selected,
  schedule,
  filter,
  people,
  cadenceFor,
  onSelect,
  onCloseDay,
}: {
  monthIndex: number
  today: string
  selected: string | null
  schedule: Schedule
  filter: Filter
  people: string[]
  cadenceFor: (entry: ChoreEntry) => string | null
  onSelect: (key: string) => void
  onCloseDay: () => void
}) {
  const todayMonth = parseInt(today.slice(5, 7), 10) - 1
  const isCurrent = monthIndex === todayMonth
  const isPast = monthIndex < todayMonth
  const monthName = MONTHS[monthIndex]
  const dim = new Date(Date.UTC(YEAR, monthIndex + 1, 0)).getUTCDate()
  const startDow = new Date(Date.UTC(YEAR, monthIndex, 1)).getUTCDay()
  const monthCount = choresInMonth(schedule, YEAR, monthIndex, filter)
  const selectedMonth = selected ? parseInt(selected.slice(5, 7), 10) - 1 : -1

  const cells: ReactNode[] = []
  for (let i = 0; i < startDow; i++) {
    cells.push(<span key={`b${i}`} className="mblank" aria-hidden="true" />)
  }
  for (let d = 1; d <= dim; d++) {
    const key = `${YEAR}-${pad2(monthIndex + 1)}-${pad2(d)}`
    const entries = filterEntries(schedule[key] ?? [], filter)
    const n = entries.length
    const isPastDay = key < today
    const isToday = key === today
    const isSelected = key === selected
    const dots = personsOnDay(schedule, key, people, filter)
    const label = formatFullDate(key) + (n ? `, ${plural(n, 'chore')}` : '')
    cells.push(
      <button
        key={key}
        type="button"
        className={`day${isPastDay ? ' is-past' : ''}${isToday ? ' is-today' : ''}`}
        data-day={key}
        aria-pressed={isSelected}
        aria-label={label}
        onClick={() => onSelect(key)}
      >
        <span className="dn" aria-hidden="true">{d}</span>
        <span className="dots" aria-hidden="true">
          {dots.map(pi => <i key={pi} className={pcls(pi)} />)}
        </span>
      </button>,
    )
  }

  return (
    <section
      className={`month panel${isCurrent ? ' is-current' : ''}${isPast ? ' is-past' : ''}`}
      id={`month-${monthIndex}`}
      aria-labelledby={`mh-${monthIndex}`}
    >
      <div className="month-head">
        <h3 id={`mh-${monthIndex}`} tabIndex={-1}>{monthName}</h3>
        {isCurrent && <span className="now">Now</span>}
        <span className="mcount">{plural(monthCount, 'chore')}</span>
      </div>
      <div className="mwk" aria-hidden="true">
        {DOW2.map(d => <span key={d}>{d}</span>)}
      </div>
      <div className="mgrid" role="group" aria-label={`${monthName} ${YEAR}`}>
        {cells}
      </div>
      {selected && selectedMonth === monthIndex && (
        <DayPanel
          dateKey={selected}
          entries={sortByPerson(filterEntries(schedule[selected] ?? [], filter), people)}
          filter={filter}
          today={today}
          people={people}
          cadenceFor={cadenceFor}
          onClose={onCloseDay}
        />
      )}
    </section>
  )
}

// ── Dialogs: Create group, Manage ─────────────────────────────────────────────

function CreateGroupDialog({
  baseURL,
  onCreated,
  onCancel,
}: {
  baseURL: string
  onCreated: (g: GroupInfo) => void
  onCancel: () => void
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleCreate = async () => {
    if (!name.trim()) return
    setLoading(true)
    setError('')
    try {
      const r = await fetch(baseURL + 'api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      })
      const body = await r.json()
      if (r.ok) {
        onCreated(body as GroupInfo)
      } else {
        setError((body as { error?: string }).error ?? 'Failed to create group.')
      }
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="overlay"
      id="createOverlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="createTitle"
      onMouseDown={e => { if (e.target === e.currentTarget) onCancel() }}
    >
      <div className="sheet small">
        <div className="sheet-head">
          <h2 id="createTitle">Create group</h2>
          <button type="button" className="iconbtn" onClick={onCancel} aria-label="Dismiss create group dialog">
            <IconX size={15} />
          </button>
        </div>
        <div className="sheet-body">
          <input
            id="groupName"
            className="field"
            type="text"
            placeholder="Group name"
            aria-label="Group name"
            autoComplete="off"
            autoFocus
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void handleCreate() }}
          />
          <div className="formrow">
            <span className="grow" />
            <button type="button" className="btn-quiet" onClick={onCancel}>Cancel</button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleCreate()}
              disabled={loading || !name.trim()}
              aria-label="Create"
            >
              {loading ? 'Creating…' : 'Create'}
            </button>
          </div>
          {error && <p className="err" role="alert">{error}</p>}
        </div>
      </div>
    </div>
  )
}

function ManagePanel({
  group,
  currentUsername,
  baseURL,
  chores,
  choresLoading,
  defaultAssignee,
  announce,
  onClose,
  onGroupUpdated,
  onGroupDeleted,
  onChoreAdded,
  onChoreRemoved,
}: {
  group: GroupInfo
  currentUsername: string
  baseURL: string
  chores: ChoreInfo[]
  choresLoading: boolean
  defaultAssignee: string
  announce: (text: string) => void
  onClose: () => void
  onGroupUpdated: (g: GroupInfo) => void
  onGroupDeleted: (id: number) => void
  onChoreAdded: (created: ChoreInfo) => void
  onChoreRemoved: (id: number) => void
}) {
  const [newMemberName, setNewMemberName] = useState('')
  const [memberError, setMemberError] = useState('')
  const sheetRef = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef<{ index: number } | null>(null)

  useEffect(() => {
    if (!pendingFocus.current) return
    const at = pendingFocus.current.index
    pendingFocus.current = null
    const sheet = sheetRef.current
    if (!sheet) return
    const buttons = Array.from(sheet.querySelectorAll<HTMLElement>('[data-remove-chore]'))
    if (buttons.length) {
      buttons[Math.min(at, buttons.length - 1)]?.focus()
    } else {
      sheet.querySelector<HTMLElement>('#addNameM')?.focus()
    }
  }, [chores])

  const addMember = async () => {
    if (!newMemberName.trim()) return
    setMemberError('')
    try {
      const r = await fetch(baseURL + `api/groups/${group.id}/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: newMemberName.trim() }),
      })
      const body = await r.json()
      if (r.ok) {
        setNewMemberName('')
        onGroupUpdated(body as GroupInfo)
      } else {
        setMemberError((body as { error?: string }).error ?? 'Failed to add member.')
      }
    } catch {
      setMemberError('Network error. Please try again.')
    }
  }

  const removeMember = async (username: string) => {
    const isSelf = username === currentUsername
    const r = await fetch(
      baseURL + `api/groups/${group.id}/members/${encodeURIComponent(username)}`,
      { method: 'DELETE' },
    )
    if (!r.ok) return
    if (r.status === 200) {
      onGroupDeleted(group.id)
    } else if (isSelf) {
      onGroupDeleted(group.id)
    } else {
      onGroupUpdated({ ...group, members: group.members.filter(m => m !== username) })
    }
  }

  const removeChore = async (choreId: number) => {
    const at = chores.findIndex(c => c.id === choreId)
    const r = await fetch(baseURL + `api/groups/${group.id}/chores/${choreId}`, { method: 'DELETE' })
    if (r.ok) {
      const removed = chores[at]
      pendingFocus.current = { index: Math.max(at, 0) }
      onChoreRemoved(choreId)
      if (removed) announce(`Removed chore ${removed.name}.`)
    }
  }

  return (
    <div
      className="overlay"
      id="manageOverlay"
      role="dialog"
      aria-modal="true"
      aria-label="Manage group"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="sheet" id="manageSheet" ref={sheetRef}>
        <div className="sheet-head">
          <h2 id="manageTitle">Manage · {group.name}</h2>
          <button
            type="button"
            className="iconbtn"
            onClick={onClose}
            aria-label="Close manage panel"
            autoFocus
          >
            <IconX size={15} />
          </button>
        </div>
        <div className="sheet-body">
          <h3 className="sec-title">Members</h3>
          <ul className="mlist">
            {group.members.map((m, i) => (
              <li key={m}>
                <span className={`pdot ${pcls(i)}`} aria-hidden="true" />
                <span className="mname">{m}</span>
                {m === currentUsername ? (
                  <>
                    <span className="tag">You</span>
                    <button
                      type="button"
                      className="btn-leave"
                      onClick={() => void removeMember(m)}
                      aria-label="Leave group"
                    >
                      Leave
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="iconbtn"
                    onClick={() => void removeMember(m)}
                    aria-label={`Remove ${m}`}
                  >
                    <IconX />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="addrow">
            <input
              className="field"
              type="text"
              placeholder="Username to add"
              aria-label="Username to add"
              autoComplete="off"
              value={newMemberName}
              onChange={e => setNewMemberName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void addMember() }}
            />
            <button type="button" className="btn-primary" onClick={() => void addMember()} aria-label="Add member">
              Add
            </button>
          </div>
          {memberError && <p className="err" role="alert">{memberError}</p>}

          <h3 className="sec-title">Chores</h3>
          {choresLoading ? (
            <p className="loadnote">Loading…</p>
          ) : chores.length === 0 ? (
            <p className="nochores">No chores yet.</p>
          ) : (
            <ul className="clist" id="choreList">
              {chores.map(c => (
                <li key={c.id}>
                  <div className="cinfo">
                    <span className="cname">{c.name}</span>
                    <span className="cmeta">{c.assigned_to} · {cadenceWords(c.cadence_weeks)}</span>
                  </div>
                  <button
                    type="button"
                    className="iconbtn"
                    data-remove-chore={c.id}
                    onClick={() => void removeChore(c.id)}
                    aria-label={`Remove chore ${c.name}`}
                  >
                    <IconX />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AddChoreForm
            suffix="M"
            groupId={group.id}
            members={group.members}
            defaultAssignee={defaultAssignee}
            baseURL={baseURL}
            announce={announce}
            onAdded={onChoreAdded}
          />
        </div>
      </div>
    </div>
  )
}

// ── App ───────────────────────────────────────────────────────────────────────

export default function App() {
  const base = import.meta.env.BASE_URL

  const [appStatus, setAppStatus] = useState<'loading' | 'no-groups' | 'ok' | 'error'>('loading')
  const [currentUsername, setCurrentUsername] = useState('')
  const [groups, setGroups] = useState<GroupInfo[]>([])
  const [activeGroupId, setActiveGroupId] = useState<number | null>(null)
  const [schedule, setSchedule] = useState<Schedule>({})
  const [scheduleVersion, setScheduleVersion] = useState(0)
  const [chores, setChores] = useState<ChoreInfo[]>([])
  const [choresLoading, setChoresLoading] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [view, setView] = useState<'week' | 'year'>('week')
  const [selected, setSelected] = useState<string | null>(null)
  const [ribDay, setRibDay] = useState<number | null>(null)
  const [themePanelOpen, setThemePanelOpen] = useState(false)
  const [showManage, setShowManage] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [showAddSheet, setShowAddSheet] = useState(false)
  const [yearJump, setYearJump] = useState<{ key: string | null; focus: boolean; token: number }>({
    key: null,
    focus: false,
    token: 0,
  })
  const [fabVisible, setFabVisible] = useState(false)
  const [liveMsg, setLiveMsg] = useState('')
  const { theme, setTheme } = useTheme()

  const today = todayKey()
  const todayIdx = Math.max(0, Math.min(364, indexFromKey(today)))
  const todayMonth = parseInt(today.slice(5, 7), 10) - 1
  const effectiveRibDay = ribDay ?? todayIdx

  const liveTimer = useRef<number | undefined>(undefined)
  const overlayReturnFocus = useRef<HTMLElement | null>(null)
  const monthIndexRef = useRef<HTMLElement>(null)

  const activeGroup = groups.find(g => g.id === activeGroupId) ?? null
  const people = activeGroup?.members ?? []

  const announce = useCallback((text: string) => {
    window.clearTimeout(liveTimer.current)
    setLiveMsg('')
    liveTimer.current = window.setTimeout(() => setLiveMsg(text), 30)
  }, [])

  useEffect(() => () => window.clearTimeout(liveTimer.current), [])

  // Load groups and current user on mount.
  useEffect(() => {
    Promise.all([
      fetch(base + 'api/groups'),
      fetch(base + 'api/me'),
    ]).then(async ([groupsRes, meRes]) => {
      if (groupsRes.status === 401 || meRes.status === 401) {
        const returnTo = encodeURIComponent(window.location.pathname + window.location.search)
        window.location.replace(base + 'oauth/start?return_to=' + returnTo)
        return
      }
      if (!groupsRes.ok || !meRes.ok) throw new Error('non-ok response')
      const [groupsData, meData]: [GroupInfo[], { username: string }] = await Promise.all([
        groupsRes.json(),
        meRes.json(),
      ])
      setCurrentUsername(meData.username ?? '')
      setGroups(groupsData)
      if (groupsData.length === 0) {
        setAppStatus('no-groups')
      } else {
        setActiveGroupId(groupsData[0].id)
        setAppStatus('ok')
      }
    }).catch(() => setAppStatus('error'))
  }, [base])

  // Load schedule whenever active group or chore changes.
  useEffect(() => {
    if (!activeGroupId) return
    let cancelled = false
    fetch(base + `api/groups/${activeGroupId}/schedule`)
      .then(r => r.ok ? r.json() : {})
      .then((data: Schedule) => { if (!cancelled) setSchedule(data ?? {}) })
      .catch(() => { if (!cancelled) setSchedule({}) })
    return () => { cancelled = true }
  }, [base, activeGroupId, scheduleVersion])

  // Load chores alongside the schedule (for cadence words + Manage).
  useEffect(() => {
    if (!activeGroupId) {
      setChores([])
      setChoresLoading(false)
      return
    }
    let cancelled = false
    setChoresLoading(true)
    fetch(base + `api/groups/${activeGroupId}/chores`)
      .then(r => r.ok ? r.json() : [])
      .then((data: ChoreInfo[]) => {
        if (cancelled) return
        setChores(Array.isArray(data) ? data : [])
      })
      .catch(() => { if (!cancelled) setChores([]) })
      .finally(() => { if (!cancelled) setChoresLoading(false) })
    return () => { cancelled = true }
  }, [base, activeGroupId])

  const cadenceFor = useCallback((entry: ChoreEntry): string | null => {
    const exact = chores.find(c => c.name === entry.name && c.assigned_to === entry.person)
    const byName = exact ?? chores.find(c => c.name === entry.name)
    return byName ? cadenceWords(byName.cadence_weeks) : null
  }, [chores])

  const getFiltered = useCallback(
    (key: string): ChoreEntry[] => sortByPerson(filterEntries(schedule[key] ?? [], filter), people),
    [schedule, filter, people],
  )

  // ── Focus/scroll helpers ────────────────────────────────────────────────────

  const centerCurrentChip = useCallback(() => {
    const nav = monthIndexRef.current
    if (!nav || nav.scrollWidth <= nav.clientWidth + 2) return
    const chip = nav.querySelector<HTMLElement>('[aria-current="true"]')
    if (!chip) return
    const r = chip.getBoundingClientRect()
    const cr = nav.getBoundingClientRect()
    if (!r.width) return
    nav.scrollLeft += (r.left + r.width / 2) - (cr.left + cr.width / 2)
  }, [])

  const updateFab = useCallback(() => {
    if (view !== 'year' || appStatus !== 'ok') {
      setFabVisible(false)
      return
    }
    const cur = document.getElementById(`month-${todayMonth}`)
    if (!cur) {
      setFabVisible(false)
      return
    }
    const r = cur.getBoundingClientRect()
    const h = window.innerHeight || document.documentElement.clientHeight
    setFabVisible(r.bottom <= 0 || r.top >= h - 60)
  }, [view, appStatus, todayMonth])

  const rememberFocus = () => {
    overlayReturnFocus.current = document.activeElement as HTMLElement | null
  }
  const restoreOverlayFocus = () => {
    const el = overlayReturnFocus.current
    if (el && document.contains(el)) el.focus()
  }

  const openManage = () => { rememberFocus(); setShowManage(true) }
  const closeManage = () => { setShowManage(false); restoreOverlayFocus() }
  const openCreate = () => { rememberFocus(); setShowCreate(true) }
  const closeCreate = () => { setShowCreate(false); restoreOverlayFocus() }
  const openAddSheet = () => { rememberFocus(); setShowAddSheet(true) }
  const closeAddSheet = () => { setShowAddSheet(false); restoreOverlayFocus() }

  // Body scroll lock for overlays.
  useEffect(() => {
    const anyOpen = showManage || showCreate || showAddSheet
    if (anyOpen) document.body.classList.add('no-scroll')
    else document.body.classList.remove('no-scroll')
    return () => { document.body.classList.remove('no-scroll') }
  }, [showManage, showCreate, showAddSheet])

  const closeDayPanel = () => {
    const key = selected
    setSelected(null)
    if (key) {
      document.querySelector<HTMLElement>(`[data-day="${key}"]`)?.focus({ preventScroll: true })
    }
    announce('Day details closed.')
  }

  // Escape order + overlay tab trap.
  useEffect(() => {
    const anyOverlay = showManage || showCreate || showAddSheet
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showManage) { closeManage(); return }
        if (showCreate) { closeCreate(); return }
        if (showAddSheet) { closeAddSheet(); return }
        if (themePanelOpen) { setThemePanelOpen(false); return }
        if (selected && view === 'year') { closeDayPanel(); return }
        return
      }
      if (e.key === 'Tab' && anyOverlay) {
        const ov = document.querySelector<HTMLElement>('.overlay')
        if (!ov) return
        const focusables = Array.from(
          ov.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
        ).filter(el => !el.hasAttribute('disabled') && !el.hidden)
        if (!focusables.length) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && (document.activeElement === first || !ov.contains(document.activeElement))) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && (document.activeElement === last || !ov.contains(document.activeElement))) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [showManage, showCreate, showAddSheet, themePanelOpen, selected, view])

  // Land on the current month (or a chosen day) when Year opens.
  useEffect(() => {
    if (view !== 'year' || appStatus !== 'ok') return
    const raf = nextFrame(() => {
      const target = yearJump.key
      if (target) {
        const m = parseInt(target.slice(5, 7), 10) - 1
        document.getElementById(`month-${m}`)?.scrollIntoView({ block: 'start', behavior: 'auto' })
        document.getElementById('daypanel')?.scrollIntoView({ block: 'nearest', behavior: 'auto' })
        if (yearJump.focus) {
          document.querySelector<HTMLElement>(`[data-day="${target}"]`)?.focus({ preventScroll: true })
        }
      } else {
        document.getElementById(`month-${todayMonth}`)?.scrollIntoView({ block: 'start', behavior: 'auto' })
      }
      centerCurrentChip()
      updateFab()
    })
    return () => cancelFrame(raf)
  }, [view, yearJump, appStatus, todayMonth, centerCurrentChip, updateFab])

  // FAB visibility tracking in Year.
  useEffect(() => {
    if (view !== 'year' || appStatus !== 'ok') {
      setFabVisible(false)
      return
    }
    const onScroll = () => updateFab()
    updateFab()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [view, appStatus, selected, todayMonth, schedule, filter, updateFab])

  // Scroll the opened day panel into view.
  useEffect(() => {
    if (!selected || view !== 'year') return
    const raf = nextFrame(() => {
      document.getElementById('daypanel')?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() })
    })
    return () => cancelFrame(raf)
  }, [selected, view])

  // ── Actions ─────────────────────────────────────────────────────────────────

  const changeView = (next: 'week' | 'year') => {
    if (next === view) return
    if (next === 'year') {
      setView('year')
      setYearJump(j => ({ key: selected, focus: false, token: j.token + 1 }))
    } else {
      setView('week')
      try { window.scrollTo(0, 0) } catch { /* jsdom */ }
    }
  }

  const openYearAt = (key: string) => {
    setSelected(key)
    const entries = getFiltered(key)
    announce(`${formatFullDate(key)}: ${entries.length ? entries.map(e => `${e.name}, ${e.person}`).join('. ') : 'no chores'}.`)
    setView('year')
    setYearJump(j => ({ key, focus: true, token: j.token + 1 }))
  }

  const selectDay = (key: string) => {
    if (selected === key) {
      setSelected(null)
      announce('Day details closed.')
      return
    }
    setSelected(key)
    const entries = getFiltered(key)
    announce(`${formatFullDate(key)}: ${entries.length ? entries.map(e => `${e.name}, ${e.person}`).join('. ') : 'no chores'}.`)
  }

  const jumpToMonth = (m: number) => {
    document.getElementById(`month-${m}`)?.scrollIntoView({ block: 'start', behavior: scrollBehavior() })
    announce(`Jumped to ${MONTHS[m]}.`)
  }

  const gotoCurrentMonth = () => {
    document.getElementById(`month-${todayMonth}`)?.scrollIntoView({ block: 'start', behavior: scrollBehavior() })
    document.getElementById(`mh-${todayMonth}`)?.focus({ preventScroll: true })
    updateFab()
  }

  const handleFilter = (name: Filter) => {
    setFilter(name)
    announce(name === 'all' ? 'Showing chores for everyone.' : `Showing chores for ${name}.`)
  }

  const handleChoreAdded = (created: ChoreInfo) => {
    setChores(prev => [...prev, created])
    setScheduleVersion(v => v + 1)
  }

  const handleChoreRemoved = (id: number) => {
    setChores(prev => prev.filter(c => c.id !== id))
    setScheduleVersion(v => v + 1)
  }

  const handleTabChange = (id: number) => {
    if (id === activeGroupId) return
    setActiveGroupId(id)
    setFilter('all')
    setSelected(null)
    setSchedule({})
    setShowManage(false)
    setScheduleVersion(0)
  }

  const handleGroupCreated = (g: GroupInfo) => {
    setGroups(prev => [...prev, g])
    setActiveGroupId(g.id)
    setFilter('all')
    setSelected(null)
    setSchedule({})
    setShowCreate(false)
    setAppStatus('ok')
  }

  const handleGroupUpdated = (g: GroupInfo) => {
    setGroups(prev => prev.map(gr => gr.id === g.id ? g : gr))
    if (filter !== 'all' && !g.members.includes(filter)) setFilter('all')
  }

  const handleGroupDeleted = (id: number) => {
    setGroups(prev => {
      const remaining = prev.filter(g => g.id !== id)
      if (remaining.length === 0) {
        setActiveGroupId(null)
        setSchedule({})
        setChores([])
        setAppStatus('no-groups')
      } else {
        setActiveGroupId(remaining[0].id)
        setSchedule({})
      }
      setFilter('all')
      setSelected(null)
      setShowManage(false)
      return remaining
    })
  }

  const handleLogout = () => {
    fetch(base + 'api/auth/logout', { method: 'POST' })
      .then(r => r.json())
      .then((data: { location: string }) => { window.location.replace(data.location) })
      .catch(() => { window.location.replace(base + 'oauth/start') })
  }

  const activeFamily = schemeTheme(theme)

  const scopeText = filter === 'all'
    ? `All ${people.length} people · ${choresInYear(schedule, YEAR, 'all')} chores in ${YEAR}`
    : `${filter} · ${choresInYear(schedule, YEAR, filter)} chores in ${YEAR}`

  const filterDefaultAssignee = filter !== 'all' && people.includes(filter) ? filter : ''

  const pageTitle = view === 'year' ? String(YEAR) : 'This week'
  const subtitle = activeGroup
    ? `${activeGroup.name} · ${view === 'year' ? '' : `${YEAR} · `}${people.join(' & ')}`
    : ''

  const todayEntries = getFiltered(today)

  const showApp = appStatus === 'ok' && activeGroup !== null

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>

      <div className="shell" id="shell" data-view={showApp ? 'app' : 'state'} data-pane={view}>
        <header className="topbar panel">
          <div className="brand">
            <span className="mark" aria-hidden="true" />
            <span>Chore Chart</span>
          </div>
          {showApp && (
            <div className="groups">
              <nav className="grouptabs" id="groupTabs" aria-label="Groups">
                {groups.map(g => (
                  <button
                    key={g.id}
                    type="button"
                    className="group"
                    aria-current={g.id === activeGroupId ? 'true' : undefined}
                    onClick={() => handleTabChange(g.id)}
                  >
                    {g.name}
                  </button>
                ))}
                <button
                  type="button"
                  className="group-add"
                  onClick={openCreate}
                  aria-label="Create new group"
                  title="Create new group"
                >
                  <IconPlus />
                </button>
              </nav>
              {activeGroupId !== null && (
                <button type="button" className="pill manage-btn" onClick={openManage} aria-label="Manage group">
                  Manage
                </button>
              )}
            </div>
          )}
          <div className="account">
            <a className="pill" href="/accounts/">My Account</a>
            <button type="button" className="pill" onClick={handleLogout}>Log out</button>
          </div>
        </header>

        <main id="main" tabIndex={-1}>
          {showApp && activeGroup && (
            <>
              <div className="pagehead" id="pagehead">
                <div className="ph-title">
                  <h1 id="pageTitle">{pageTitle}</h1>
                  <p className="sub" id="subtitle">{subtitle}</p>
                </div>
                <div className="ph-actions">
                  <ViewSwitch view={view} onChange={changeView} />
                  <button
                    type="button"
                    className="pill"
                    onClick={() => setThemePanelOpen(o => !o)}
                    aria-expanded={themePanelOpen}
                    aria-controls="theme-panel"
                  >
                    Theme
                  </button>
                </div>
              </div>

              <div className="mswitch" id="mobileSwitch">
                <ViewSwitch view={view} onChange={changeView} />
                <button
                  type="button"
                  className="pill"
                  onClick={() => setThemePanelOpen(o => !o)}
                  aria-expanded={themePanelOpen}
                  aria-controls="theme-panel"
                >
                  Theme
                </button>
              </div>

              {themePanelOpen && (
                <section id="theme-panel" className="panel themepanel" aria-label="Theme">
                  <div className="theme-layout">
                    <div className="theme-gallery">
                      {(Object.keys(FAMILY_THEMES) as ThemeFamily[]).map(family => {
                        const active = activeFamily === family
                        const preview = active ? theme : lastSchemeFor(family, theme)
                        const previewScheme = preview.slice(family.length + 1)
                        return (
                          <button
                            key={family}
                            type="button"
                            className="theme-card"
                            aria-pressed={active}
                            onClick={() => setTheme(preview)}
                          >
                            <span
                              className="tp"
                              data-theme={family}
                              data-scheme={previewScheme}
                              aria-hidden="true"
                            >
                              <span className="tp-title" />
                              <span className="tp-row"><i /><i /><i /></span>
                              <span className="tp-btn" />
                            </span>
                            <span className="tp-name">{FAMILY_THEMES[family].label}</span>
                          </button>
                        )
                      })}
                    </div>
                    <div className="scheme-gallery">
                      {Object.entries(FAMILY_THEMES[activeFamily].schemes).map(([scheme, { label }]) => {
                        const id = `${activeFamily}-${scheme}`
                        const active = theme === id
                        return (
                          <button
                            key={scheme}
                            type="button"
                            className="swatch"
                            aria-pressed={active}
                            onClick={() => setTheme(id)}
                          >
                            <span className="sw-name">{label}</span>
                            <span
                              className="sw-dots"
                              data-theme={activeFamily}
                              data-scheme={scheme}
                              aria-hidden="true"
                            >
                              <i /><i /><i /><i />
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </section>
              )}

              <div className="filters" id="filters" role="group" aria-label="Show chores for">
                <button
                  type="button"
                  className="fpill"
                  aria-pressed={filter === 'all'}
                  onClick={() => handleFilter('all')}
                >
                  All
                </button>
                {people.map((name, i) => (
                  <button
                    key={name}
                    type="button"
                    className={`fpill person ${pcls(i)}`}
                    aria-pressed={filter === name}
                    onClick={() => handleFilter(name)}
                  >
                    <span className="pdot" aria-hidden="true" />
                    {name}
                  </button>
                ))}
                <span className="scope-meta" id="scopeMeta">{scopeText}</span>
              </div>

              {view === 'week' ? (
                <div className="nowgrid" id="weekView">
                  <TodayPanel
                    today={today}
                    entries={todayEntries}
                    filter={filter}
                    schedule={schedule}
                    people={people}
                    cadenceFor={cadenceFor}
                  />

                  <aside className="rail" aria-label="This week at a glance">
                    <Strip
                      today={today}
                      todayIdx={todayIdx}
                      schedule={schedule}
                      filter={filter}
                      people={people}
                      onOpenDay={openYearAt}
                      onOpenAdd={openAddSheet}
                    />
                    <section className="panel add" id="addPanel" aria-labelledby="addTitle">
                      <h2 className="add-title" id="addTitle">Add a chore</h2>
                      <AddChoreForm
                        suffix=""
                        groupId={activeGroup.id}
                        members={people}
                        defaultAssignee={filterDefaultAssignee}
                        baseURL={base}
                        announce={announce}
                        onAdded={handleChoreAdded}
                      />
                    </section>
                  </aside>

                  <RestOfWeek today={today} schedule={schedule} filter={filter} people={people} />

                  <RotaRibbon
                    people={people}
                    schedule={schedule}
                    filter={filter}
                    today={today}
                    todayIdx={todayIdx}
                    ribDay={effectiveRibDay}
                    onRibDay={i => setRibDay(Math.max(0, Math.min(364, i)))}
                    onOpenDay={openYearAt}
                  />
                </div>
              ) : (
                <div id="yearView">
                  <nav className="month-index" id="monthIndex" aria-label="Jump to month" ref={monthIndexRef}>
                    {MONTHS.map((name, m) => (
                      <button
                        key={name}
                        type="button"
                        aria-current={m === todayMonth ? 'true' : undefined}
                        onClick={() => jumpToMonth(m)}
                      >
                        {MONTHS_SHORT[m]}
                      </button>
                    ))}
                  </nav>
                  <div className="months" id="months">
                    {MONTHS.map((_, m) => (
                      <MonthCard
                        key={m}
                        monthIndex={m}
                        today={today}
                        selected={selected}
                        schedule={schedule}
                        filter={filter}
                        people={people}
                        cadenceFor={cadenceFor}
                        onSelect={selectDay}
                        onCloseDay={closeDayPanel}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {appStatus === 'no-groups' && (
            <section className="panel statecard" id="emptyState">
              <h2>Welcome</h2>
              <p>You're not in any group yet. Create one to get started, or ask a housemate to add you.</p>
              <button type="button" className="btn-primary" onClick={openCreate}>Create group</button>
            </section>
          )}

          {(appStatus === 'loading' || appStatus === 'error') && (
            <section className="panel statecard" id="loadState">
              {appStatus === 'loading' ? (
                <>
                  <div className="sk w1" />
                  <div className="sk w2" />
                  <div className="sk w3" />
                  <p className="loadnote" role="status">Loading schedule…</p>
                </>
              ) : (
                <>
                  <h2>Can’t load the calendar</h2>
                  <p className="errline">Failed to load schedule. Please refresh.</p>
                  <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
                    Refresh
                  </button>
                </>
              )}
            </section>
          )}
        </main>

        <div className="live sr-only" id="live" aria-live="polite">{liveMsg}</div>
      </div>

      <button
        type="button"
        className="fab"
        id="todayFab"
        hidden={!(showApp && view === 'year' && fabVisible)}
        onClick={gotoCurrentMonth}
      >
        <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
          <circle cx="8" cy="8" r="5.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
          <circle cx="8" cy="8" r="1.7" fill="currentColor" />
        </svg>
        <span>Today</span>
      </button>

      {showManage && activeGroup && (
        <ManagePanel
          group={activeGroup}
          currentUsername={currentUsername}
          baseURL={base}
          chores={chores}
          choresLoading={choresLoading}
          defaultAssignee={filterDefaultAssignee}
          announce={announce}
          onClose={closeManage}
          onGroupUpdated={handleGroupUpdated}
          onGroupDeleted={handleGroupDeleted}
          onChoreAdded={handleChoreAdded}
          onChoreRemoved={handleChoreRemoved}
        />
      )}

      {showCreate && (
        <CreateGroupDialog
          baseURL={base}
          onCreated={handleGroupCreated}
          onCancel={closeCreate}
        />
      )}

      {showAddSheet && activeGroup && (
        <div
          className="overlay"
          id="addOverlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="addSheetTitle"
          onMouseDown={e => { if (e.target === e.currentTarget) closeAddSheet() }}
        >
          <div className="sheet">
            <div className="sheet-head">
              <h2 id="addSheetTitle">Add a chore</h2>
              <button type="button" className="iconbtn" onClick={closeAddSheet} aria-label="Close add chore">
                <IconX size={15} />
              </button>
            </div>
            <div className="sheet-body">
              <AddChoreForm
                suffix="S"
                groupId={activeGroup.id}
                members={people}
                defaultAssignee={filterDefaultAssignee}
                baseURL={base}
                announce={announce}
                onAdded={handleChoreAdded}
                autoFocus
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
