import { render, screen, waitFor, fireEvent, within, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import App from './App'
import type { Schedule, GroupInfo, ChoreInfo } from './types'

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const mockSchedule: Schedule = {
  '2026-01-01': [
    { name: 'Kitchen Trash', person: 'Alison' },
    { name: 'Bathroom Trash', person: 'Kevina' },
  ],
  '2026-01-08': [
    { name: 'Kitchen Trash', person: 'Alison' },
  ],
  '2026-12-25': [
    { name: 'Wipe kitchen counters', person: 'Kevina' },
    { name: 'Dishes', person: 'Alison' },
  ],
  '2026-12-26': [
    { name: 'Kitchen deep clean', person: 'Alison' },
  ],
  '2026-12-28': [
    { name: 'Bathroom', person: 'Kevina' },
  ],
}

const EMPTY_MONTH_SCHEDULE: Schedule = {}

const mockGroup: GroupInfo = { id: 1, name: 'home', members: ['Alison', 'Kevina'] }
const mockMe = { username: 'Alison' }

function jsonResponse(data: unknown): Promise<Response> {
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) } as Response)
}

// Mocks /api/groups, /api/me, the schedule and the chores list.
function mockFetchOk(
  schedule: unknown,
  group = mockGroup,
  me = mockMe,
  chores: ChoreInfo[] = [],
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = String(input)
    if (url.includes('api/me')) return jsonResponse(me)
    if (url.match(/api\/groups\/\d+\/schedule/)) return jsonResponse(schedule)
    if (url.match(/api\/groups\/\d+\/chores/)) return jsonResponse(chores)
    if (url.includes('api/groups')) return jsonResponse([group])
    return jsonResponse({})
  })
}

function mockFetchError() {
  return vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network error'))
}

function pageHead(): HTMLElement {
  return document.getElementById('pagehead') as HTMLElement
}

function themeButton(): HTMLElement {
  return within(pageHead()).getByRole('button', { name: 'Theme' })
}

function openYearButton(): HTMLElement {
  return within(pageHead()).getByRole('button', { name: 'Year' })
}

function openWeekButton(): HTMLElement {
  return within(pageHead()).getByRole('button', { name: 'Week' })
}

async function renderLoaded(
  schedule: unknown = mockSchedule,
  opts: { group?: GroupInfo; chores?: ChoreInfo[] } = {},
) {
  mockFetchOk(schedule, opts.group ?? mockGroup, mockMe, opts.chores ?? [])
  render(<App />)
  await waitFor(() => expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument())
  await waitFor(() => expect(document.getElementById('todayPanel')).not.toBeNull())
}

async function switchToYear() {
  fireEvent.click(openYearButton())
  await waitFor(() => expect(screen.getByRole('heading', { name: '2026' })).toBeInTheDocument())
}

async function switchToWeek() {
  fireEvent.click(openWeekButton())
  await waitFor(() => expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument())
}

function dayCell(key: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-day="${key}"]`)
  if (!el) throw new Error(`no day cell for ${key}`)
  return el
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-25T12:00:00Z'))
  vi.restoreAllMocks()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('App', () => {
  it('shows loading state initially', () => {
    vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise(() => {}))
    render(<App />)
    expect(screen.getByText(/loading/i)).toBeInTheDocument()
    expect(screen.getByText('Chore Chart')).toBeInTheDocument()
  })

  it('shows error state when fetch fails', async () => {
    mockFetchError()
    render(<App />)
    await waitFor(() => expect(screen.getByText(/failed to load/i)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument()
  })

  it('renders brand, page title and subtitle after load', async () => {
    await renderLoaded()
    expect(screen.getByText('Chore Chart')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument()
    expect(screen.getByText(/Alison & Kevina/)).toBeInTheDocument()
  })

  it('lands on the Week view by default', async () => {
    await renderLoaded()
    expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument()
    expect(within(pageHead()).getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(pageHead()).getByRole('button', { name: 'Year' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('heading', { name: 'Friday 25 December' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'The rest of the week' })).toBeInTheDocument()
    expect(document.getElementById('ribbon')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument()
  })

  it('switches between Week and Year views', async () => {
    await renderLoaded()
    await switchToYear()
    expect(within(pageHead()).getByRole('button', { name: 'Year' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('heading', { name: 'The rest of the week' })).not.toBeInTheDocument()
    await switchToWeek()
    expect(screen.getByRole('heading', { name: 'Friday 25 December' })).toBeInTheDocument()
  })

  it('renders all 12 month names in the Year view', async () => {
    await renderLoaded()
    await switchToYear()
    for (const month of MONTHS) {
      expect(screen.getByRole('heading', { name: month })).toBeInTheDocument()
    }
  })

  it('Year view lands on the current month (December) and shows Today FAB', async () => {
    await renderLoaded()
    await switchToYear()
    const december = document.getElementById('month-11')
    expect(december).not.toBeNull()
    expect(december).toHaveClass('is-current')
    expect(within(december as HTMLElement).getByText('Now')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Dec' })[0]).toHaveAttribute('aria-current', 'true')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument())
  })

  it('Today FAB scrolls to the current month and focuses its heading', async () => {
    await renderLoaded()
    await switchToYear()
    const fab = await waitFor(() => screen.getByRole('button', { name: 'Today' }))
    fab.click()
    expect(document.activeElement).toBe(document.getElementById('mh-11'))
  })

  it('renders filter buttons driven by group members', async () => {
    await renderLoaded()
    expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Alison' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Kevina' })).toBeInTheDocument()
  })

  it('renders group tab and create/manage buttons', async () => {
    await renderLoaded()
    expect(screen.getByRole('button', { name: 'home' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create new group' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Manage group' })).toBeInTheDocument()
  })

  it('shows no-groups screen for user with no groups', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.includes('api/me')) return jsonResponse(mockMe)
      if (url.includes('api/groups')) return jsonResponse([])
      return jsonResponse({})
    })
    render(<App />)
    await waitFor(() => expect(screen.getByText(/Welcome/i)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Create group' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Manage group' })).not.toBeInTheDocument()
  })

  it('Week Today panel shows chores in person order with counts', async () => {
    await renderLoaded()
    const panel = document.getElementById('todayPanel') as HTMLElement
    expect(within(panel).getByText('2 chores')).toBeInTheDocument()
    const rows = panel.querySelectorAll('.day-row')
    expect(Array.from(rows).map(r => r.textContent)).toEqual([
      'AlisonDishes',
      'KevinaWipe kitchen counters',
    ])
    expect(within(panel).queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('Week rest-of-week lists the six days and their chores', async () => {
    await renderLoaded()
    const panel = document.getElementById('weekPanel') as HTMLElement
    expect(within(panel).getByText(/Sat 26 Dec – Thu 31 Dec/)).toBeInTheDocument()
    expect(within(panel).getByText(/2 chores/)).toBeInTheDocument()
    expect(within(panel).getByText('Kitchen deep clean')).toBeInTheDocument()
    expect(within(panel).getAllByText('Nothing').length).toBeGreaterThan(0)
  })

  it('opens detail panel when a date with chores is clicked in Year', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => {
      expect(screen.getByText('Kitchen Trash')).toBeInTheDocument()
      expect(screen.getByText('Bathroom Trash')).toBeInTheDocument()
    })
  })

  it('closes detail panel when same date is clicked again', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => expect(screen.getByText('Kitchen Trash')).toBeInTheDocument())
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => expect(screen.queryByText('Kitchen Trash')).not.toBeInTheDocument())
  })

  it('Alison filter hides Kevina chores in the day panel', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(screen.getByRole('button', { name: 'Alison' }))
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => {
      expect(screen.getByText('Kitchen Trash')).toBeInTheDocument()
      expect(screen.queryByText('Bathroom Trash')).not.toBeInTheDocument()
    })
  })

  it('Kevina filter hides Alison chores in the day panel', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(screen.getByRole('button', { name: 'Kevina' }))
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => {
      expect(screen.getByText('Bathroom Trash')).toBeInTheDocument()
      expect(screen.queryByText('Kitchen Trash')).not.toBeInTheDocument()
    })
  })

  it('shows no-chores message for date with no scheduled chores', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(dayCell('2026-01-02'))
    await waitFor(() => expect(screen.getByText(/no chores scheduled/i)).toBeInTheDocument())
  })

  it('close button dismisses the detail panel', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => expect(screen.getByText('Kitchen Trash')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Close detail panel' }))
    await waitFor(() => expect(screen.queryByText('Kitchen Trash')).not.toBeInTheDocument())
  })

  it('Escape key closes the detail panel', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => expect(screen.getByText('Kitchen Trash')).toBeInTheDocument())
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await waitFor(() => expect(screen.queryByText('Kitchen Trash')).not.toBeInTheDocument())
  })

  it('shows filter label in detail count when filtered', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(screen.getByRole('button', { name: 'Alison' }))
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => expect(screen.getByText(/chore · Alison/)).toBeInTheDocument())
  })

  it('Enter key on a day cell opens the detail panel', async () => {
    const user = userEvent.setup()
    await renderLoaded()
    await switchToYear()
    const cell = dayCell('2026-01-01')
    cell.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByText('Kitchen Trash')).toBeInTheDocument())
  })

  it('Space key on a day cell opens the detail panel', async () => {
    const user = userEvent.setup()
    await renderLoaded()
    await switchToYear()
    const cell = dayCell('2026-01-01')
    cell.focus()
    await user.keyboard(' ')
    await waitFor(() => expect(screen.getByText('Kitchen Trash')).toBeInTheDocument())
  })

  describe('theme', () => {
    const AURORA_SCHEMES = ['Nebula', 'Ember', 'Tide', 'Flora', 'Dusk', 'Ice']

    function mockMatchMedia(prefersLight: boolean) {
      vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: prefersLight && query.includes('prefers-color-scheme: light'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList)
    }

    async function renderFreshApp(prefersLight: boolean) {
      mockMatchMedia(prefersLight)
      vi.resetModules()
      const { default: FreshApp } = await import('./App')
      mockFetchOk(mockSchedule)
      render(<FreshApp />)
      await waitFor(() => expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument())
    }

    beforeEach(() => {
      localStorage.clear()
      document.documentElement.removeAttribute('data-theme')
      document.documentElement.removeAttribute('data-scheme')
    })

    afterEach(() => {
      localStorage.clear()
      document.documentElement.removeAttribute('data-theme')
      document.documentElement.removeAttribute('data-scheme')
    })

    it('Theme button is visible and opens the panel with theme cards and swatches', async () => {
      await renderLoaded()
      const themeBtn = themeButton()
      expect(themeBtn).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(themeBtn)
      expect(themeBtn).toHaveAttribute('aria-expanded', 'true')
      const panel = document.getElementById('theme-panel')
      expect(panel).not.toBeNull()
      expect(screen.getByRole('button', { name: 'Aurora' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Paper' })).toBeInTheDocument()
      for (const scheme of AURORA_SCHEMES) {
        expect(within(panel as HTMLElement).getByRole('button', { name: scheme })).toBeInTheDocument()
      }
    })

    it('selecting the Paper card then the Forest swatch applies paper-forest', async () => {
      await renderLoaded()
      fireEvent.click(themeButton())
      fireEvent.click(screen.getByRole('button', { name: 'Paper' }))
      const forest = await waitFor(() => screen.getByRole('button', { name: 'Forest' }))
      fireEvent.click(forest)
      await waitFor(() => {
        expect(document.documentElement.dataset.theme).toBe('paper')
        expect(document.documentElement.dataset.scheme).toBe('forest')
        expect(localStorage.getItem('theme')).toBe('paper-forest')
      })
    })

    it('migrates a legacy stored "dark" theme to aurora-nebula on start', async () => {
      localStorage.setItem('theme', 'dark')
      vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: query.includes('prefers-color-scheme: light'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList)
      vi.resetModules()
      const { default: FreshApp } = await import('./App')
      mockFetchOk(mockSchedule)
      render(<FreshApp />)
      await waitFor(() => expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument())
      expect(document.documentElement.dataset.theme).toBe('aurora')
      expect(document.documentElement.dataset.scheme).toBe('nebula')
      await waitFor(() => expect(localStorage.getItem('theme')).toBe('aurora-nebula'))
    })

    it('defaults to paper-violet when the OS prefers light', async () => {
      await renderFreshApp(true)
      expect(document.documentElement.dataset.theme).toBe('paper')
      expect(document.documentElement.dataset.scheme).toBe('violet')
    })

    it('defaults to aurora-nebula when the OS prefers dark', async () => {
      await renderFreshApp(false)
      expect(document.documentElement.dataset.theme).toBe('aurora')
      expect(document.documentElement.dataset.scheme).toBe('nebula')
    })

    it('defaults to aurora-nebula when matchMedia is unavailable', async () => {
      const original = window.matchMedia
      window.matchMedia = undefined as unknown as typeof window.matchMedia
      try {
        vi.resetModules()
        const { default: FreshApp } = await import('./App')
        mockFetchOk(mockSchedule)
        render(<FreshApp />)
        await waitFor(() => expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument())
        expect(document.documentElement.dataset.theme).toBe('aurora')
        expect(document.documentElement.dataset.scheme).toBe('nebula')
      } finally {
        window.matchMedia = original
      }
    })

    it('migrates a legacy stored "light" theme to paper-violet on start', async () => {
      localStorage.setItem('theme', 'light')
      await renderFreshApp(false)
      expect(document.documentElement.dataset.theme).toBe('paper')
      expect(document.documentElement.dataset.scheme).toBe('violet')
      await waitFor(() => expect(localStorage.getItem('theme')).toBe('paper-violet'))
    })

    it('remembers the last scheme used in each family', async () => {
      await renderLoaded()
      fireEvent.click(themeButton())
      fireEvent.click(screen.getByRole('button', { name: 'Paper' }))
      fireEvent.click(await waitFor(() => screen.getByRole('button', { name: 'Forest' })))
      await waitFor(() => expect(localStorage.getItem('theme-paper')).toBe('paper-forest'))
      fireEvent.click(screen.getByRole('button', { name: 'Aurora' }))
      fireEvent.click(await waitFor(() => screen.getByRole('button', { name: 'Ember' })))
      await waitFor(() => expect(localStorage.getItem('theme')).toBe('aurora-ember'))
      fireEvent.click(screen.getByRole('button', { name: 'Paper' }))
      await waitFor(() => {
        expect(document.documentElement.dataset.theme).toBe('paper')
        expect(document.documentElement.dataset.scheme).toBe('forest')
      })
      expect(localStorage.getItem('theme-paper')).toBe('paper-forest')
    }, 20000)
  })

  it('Log out button is visible', async () => {
    await renderLoaded()
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })

  it('selected day cell has aria-pressed=true, unselected has aria-pressed=false', async () => {
    await renderLoaded()
    await switchToYear()
    const cell = dayCell('2026-01-01')
    expect(cell).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(cell)
    await waitFor(() => expect(cell).toHaveAttribute('aria-pressed', 'true'))
    fireEvent.click(cell)
    await waitFor(() => expect(cell).toHaveAttribute('aria-pressed', 'false'))
  })

  it('detail panel shows full formatted date label', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => expect(screen.getByText('Thursday 1 January')).toBeInTheDocument())
  })

  it('filter count label clears person name when switching back to All', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(screen.getByRole('button', { name: 'Alison' }))
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => expect(screen.getByText(/chore · Alison/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    await waitFor(() => expect(screen.queryByText(/chore · Alison/)).not.toBeInTheDocument())
  })

  it('switching filter while panel is open updates the chore list', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => {
      expect(screen.getByText('Kitchen Trash')).toBeInTheDocument()
      expect(screen.getByText('Bathroom Trash')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Kevina' }))
    await waitFor(() => {
      expect(screen.getByText('Bathroom Trash')).toBeInTheDocument()
      expect(screen.queryByText('Kitchen Trash')).not.toBeInTheDocument()
    })
  })

  it('empty schedule renders months with no day-cell chore labels', async () => {
    await renderLoaded(EMPTY_MONTH_SCHEDULE)
    await switchToYear()
    expect(document.querySelectorAll('.day[aria-label*="chore"]')).toHaveLength(0)
    for (const month of MONTHS) {
      expect(screen.getByRole('heading', { name: month })).toBeInTheDocument()
    }
  })

  it('opens manage panel when Manage button is clicked', async () => {
    await renderLoaded()
    fireEvent.click(screen.getByRole('button', { name: 'Manage group' }))
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Manage group' })).toBeInTheDocument())
  })

  it('closes manage panel when close button is clicked', async () => {
    await renderLoaded()
    fireEvent.click(screen.getByRole('button', { name: 'Manage group' }))
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Manage group' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Close manage panel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Manage group' })).not.toBeInTheDocument())
  })

  it('opens create group dialog when + button is clicked', async () => {
    await renderLoaded()
    fireEvent.click(screen.getByRole('button', { name: 'Create new group' }))
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Create group' })).toBeInTheDocument())
  })

  it('closes create group dialog when Cancel is clicked', async () => {
    await renderLoaded()
    fireEvent.click(screen.getByRole('button', { name: 'Create new group' }))
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Create group' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create group' })).not.toBeInTheDocument())
  })

  it('Escape key closes manage panel before closing detail panel', async () => {
    await renderLoaded()
    await switchToYear()
    fireEvent.click(dayCell('2026-01-01'))
    await waitFor(() => expect(screen.getByText('Kitchen Trash')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Manage group' }))
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Manage group' })).toBeInTheDocument())
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Manage group' })).not.toBeInTheDocument())
    expect(screen.getByText('Kitchen Trash')).toBeInTheDocument()
  })

  it('multiple group tabs are shown when user is in multiple groups', async () => {
    const group2: GroupInfo = { id: 2, name: 'office', members: ['Alison'] }
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.includes('api/me')) return jsonResponse(mockMe)
      if (url.match(/api\/groups\/\d+\/schedule/)) return jsonResponse({})
      if (url.match(/api\/groups\/\d+\/chores/)) return jsonResponse([])
      if (url.includes('api/groups')) return jsonResponse([mockGroup, group2])
      return jsonResponse({})
    })
    render(<App />)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'home' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'office' })).toBeInTheDocument()
    })
  })

  describe('Next 7 days strip', () => {
    it('shows 7 cells with today marked and opens Year at the clicked day', async () => {
      await renderLoaded()
      const strip = document.getElementById('stripPanel') as HTMLElement
      const buttons = within(strip).getAllByRole('button')
      // The Add a chore pill is only shown below 980px but is still in the DOM.
      const cells = buttons.filter(b => b.hasAttribute('data-strip-day'))
      expect(cells).toHaveLength(7)
      expect(cells[0]).toHaveClass('is-today')
      expect(cells[0]).toHaveAttribute('aria-label', 'Friday 25 December, 2 chores (today). Opens the Year view at this day.')
      expect(cells[1]).toHaveAttribute('aria-label', 'Saturday 26 December, 1 chore. Opens the Year view at this day.')
      fireEvent.click(cells[1])
      await waitFor(() => expect(screen.getByRole('heading', { name: '2026' })).toBeInTheDocument())
      expect(screen.getByText('Saturday 26 December')).toBeInTheDocument()
      expect(screen.getByText('Kitchen deep clean')).toBeInTheDocument()
      const cell = dayCell('2026-12-26')
      expect(cell).toHaveAttribute('aria-pressed', 'true')
      await waitFor(() => expect(document.activeElement).toBe(cell))
    })
  })

  describe('Rota Ribbon', () => {
    it('renders rows, month labels, today frame, summary and totals', async () => {
      await renderLoaded()
      const ribbon = document.getElementById('ribbon') as HTMLElement
      const names = ribbon.querySelectorAll('.rib-names span')
      expect(Array.from(names).map(n => n.textContent)).toEqual(['Alison', 'Kevina'])
      expect(ribbon.querySelectorAll('.rib-months span')).toHaveLength(12)
      expect(ribbon.querySelector('.rib-d.is-today')).not.toBeNull()
      expect(ribbon.querySelector('.rib-d.is-cursor')).not.toBeNull()
      expect(within(ribbon).getByText(/days with chores · \d+ with none/)).toBeInTheDocument()
      expect(ribbon.querySelector('#ribTot li')).toHaveTextContent('Alison 4')
    })

    it('is a slider with today aria-valuetext and keyboard navigation', async () => {
      await renderLoaded()
      const track = screen.getByRole('slider')
      expect(track).toHaveAttribute('aria-valuemin', '0')
      expect(track).toHaveAttribute('aria-valuemax', '364')
      expect(track).toHaveAttribute('aria-valuenow', '358')
      expect(track).toHaveAttribute(
        'aria-valuetext',
        'Friday 25 December, 2 chores: Dishes, Alison; Wipe kitchen counters, Kevina',
      )
      fireEvent.keyDown(track, { key: 'ArrowLeft' })
      expect(track).toHaveAttribute('aria-valuenow', '357')
      expect(track).toHaveAttribute('aria-valuetext', 'Thursday 24 December, nothing scheduled')
      fireEvent.keyDown(track, { key: 'End' })
      expect(track).toHaveAttribute('aria-valuenow', '364')
      expect(track).toHaveAttribute('aria-valuetext', 'Thursday 31 December, nothing scheduled')
      fireEvent.keyDown(track, { key: 'Home' })
      expect(track).toHaveAttribute('aria-valuenow', '0')
      expect(track).toHaveAttribute('aria-valuetext', 'Thursday 1 January, 2 chores: Kitchen Trash, Alison; Bathroom Trash, Kevina')
      fireEvent.keyDown(track, { key: 'ArrowDown' })
      expect(track).toHaveAttribute('aria-valuenow', '7')
    })

    it('Enter on the ribbon opens Year at the cursor day', async () => {
      await renderLoaded()
      const track = screen.getByRole('slider')
      fireEvent.keyDown(track, { key: 'End' })
      fireEvent.keyDown(track, { key: 'ArrowLeft' })
      expect(track).toHaveAttribute('aria-valuenow', '363')
      fireEvent.keyDown(track, { key: 'Enter' })
      await waitFor(() => expect(screen.getByRole('heading', { name: '2026' })).toBeInTheDocument())
      expect(screen.getByText('Wednesday 30 December')).toBeInTheDocument()
      expect(dayCell('2026-12-30')).toHaveAttribute('aria-pressed', 'true')
    })

    it('clicking a ribbon day opens Year at that day', async () => {
      await renderLoaded()
      const ribbon = document.getElementById('ribbon') as HTMLElement
      const day = ribbon.querySelector<HTMLElement>('.rib-d[data-key="2026-12-26"]') as HTMLElement
      fireEvent.click(day)
      await waitFor(() => expect(screen.getByRole('heading', { name: '2026' })).toBeInTheDocument())
      expect(screen.getByText('Saturday 26 December')).toBeInTheDocument()
      await waitFor(() => expect(document.activeElement).toBe(dayCell('2026-12-26')))
    })

    it('pointer move updates the readout without switching views', async () => {
      await renderLoaded()
      const ribbon = document.getElementById('ribbon') as HTMLElement
      const day = ribbon.querySelector<HTMLElement>('.rib-d[data-key="2026-12-26"]') as HTMLElement
      fireEvent.pointerMove(day, { pointerType: 'mouse' })
      expect(ribbon.querySelector('.rib-d.is-cursor')).toBe(day)
      expect(document.getElementById('ribRead')).toHaveTextContent(
        'Sat 26 Dec · 1 chore · Kitchen deep clean (Alison)',
      )
      expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument()
    })
  })

  describe('filters', () => {
    it('filter changes Today, rest of week, strip and ribbon', async () => {
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Alison' }))
      const today = document.getElementById('todayPanel') as HTMLElement
      await waitFor(() => expect(within(today).getByText('1 chore for Alison')).toBeInTheDocument())
      expect(within(today).getByText('Dishes')).toBeInTheDocument()
      expect(within(today).queryByText('Wipe kitchen counters')).not.toBeInTheDocument()

      const ribbon = document.getElementById('ribbon') as HTMLElement
      expect(Array.from(ribbon.querySelectorAll('.rib-names span')).map(n => n.textContent)).toEqual(['Alison'])
      expect(within(ribbon).getByText(/Alison · 4 chores on 4 days/)).toBeInTheDocument()
      expect(ribbon.querySelector('#ribTot li')).toHaveTextContent('Alison 4')

      const week = document.getElementById('weekPanel') as HTMLElement
      expect(within(week).getByText('Kitchen deep clean')).toBeInTheDocument()
      expect(within(week).getAllByText('Nothing').length).toBe(6 - 1)
    })
  })

  describe('add a chore on the Week view', () => {
    it('validates and adds a chore, then refreshes the rota', async () => {
      let postedBody: Record<string, unknown> | null = null
      let scheduleNow: Schedule = {
        '2026-12-25': [
          { name: 'Wipe kitchen counters', person: 'Kevina' },
          { name: 'Dishes', person: 'Alison' },
        ],
        '2026-12-26': [{ name: 'Kitchen deep clean', person: 'Alison' }],
      }
      const postCalls: string[] = []
      vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        if (url.includes('api/me')) return jsonResponse(mockMe)
        if (url.match(/api\/groups\/\d+\/schedule/)) return jsonResponse(scheduleNow)
        if (url.match(/api\/groups\/\d+\/chores/)) {
          if (method === 'POST') {
            postCalls.push(url)
            const body = JSON.parse(String(init?.body)) as {
              name: string
              assigned_to: string
              cadence_weeks: number
            }
            postedBody = body
            scheduleNow = {
              ...scheduleNow,
              '2026-12-25': [
                ...(scheduleNow['2026-12-25'] ?? []),
                { name: body.name, person: body.assigned_to },
              ],
            }
            return jsonResponse({
              id: 99,
              name: body.name,
              assigned_to: body.assigned_to,
              cadence_weeks: body.cadence_weeks,
            } as ChoreInfo)
          }
          return jsonResponse([])
        }
        if (url.includes('api/groups')) return jsonResponse([mockGroup])
        return jsonResponse({})
      })
      render(<App />)
      await waitFor(() => expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument())

      const addPanel = document.getElementById('addPanel') as HTMLElement
      fireEvent.click(within(addPanel).getByRole('button', { name: 'Add chore' }))
      expect(within(addPanel).getByRole('alert')).toHaveTextContent('Fill in all chore fields with valid values.')
      expect(postCalls).toHaveLength(0)

      fireEvent.change(within(addPanel).getByRole('textbox', { name: /chore name/i }), {
        target: { value: 'Empty the dishwasher' },
      })
      fireEvent.change(within(addPanel).getByLabelText('Assign to'), { target: { value: 'Kevina' } })
      fireEvent.change(within(addPanel).getByRole('spinbutton', { name: /cadence amount/i }), {
        target: { value: '2' },
      })
      fireEvent.click(within(addPanel).getByRole('button', { name: 'Add chore' }))

      await waitFor(() =>
        expect(within(addPanel).getByRole('status')).toHaveTextContent(
          'Added Empty the dishwasher for Kevina · every 2 weeks.',
        ),
      )
      expect(postedBody).toEqual({
        name: 'Empty the dishwasher',
        assigned_to: 'Kevina',
        cadence_weeks: 2,
      })
      await waitFor(() => expect(within(addPanel).getByRole('textbox', { name: /chore name/i })).toHaveValue(''))
      expect(within(addPanel).getByRole('spinbutton', { name: /cadence amount/i })).toHaveValue(null)

      const today = document.getElementById('todayPanel') as HTMLElement
      await waitFor(() => expect(within(today).getByText('Empty the dishwasher')).toBeInTheDocument())
      expect(within(today).getByText('3 chores')).toBeInTheDocument()
    })
  })

  describe('cadence words', () => {
    it('shows friendly cadence in Today rows and Manage', async () => {
      const chores: ChoreInfo[] = [
        { id: 1, name: 'Wipe kitchen counters', assigned_to: 'Kevina', cadence_weeks: 3 / 7 },
        { id: 2, name: 'Dishes', assigned_to: 'Alison', cadence_weeks: 2 / 7 },
        { id: 3, name: 'Kitchen deep clean', assigned_to: 'Alison', cadence_weeks: 2 },
      ]
      await renderLoaded(mockSchedule, { chores })
      const today = document.getElementById('todayPanel') as HTMLElement
      await waitFor(() => expect(within(today).getByText('every 3 days')).toBeInTheDocument())
      expect(within(today).getByText('every 2 days')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Manage group' }))
      const dialog = await waitFor(() => screen.getByRole('dialog', { name: 'Manage group' }))
      expect(within(dialog).getByText('Kevina · every 3 days')).toBeInTheDocument()
      expect(within(dialog).getByText('Alison · every 2 weeks')).toBeInTheDocument()
    })
  })

  describe('empty-today and year-end states', () => {
    it('shows Nothing scheduled today with the next chore', async () => {
      vi.setSystemTime(new Date('2026-12-18T12:00:00Z'))
      const schedule: Schedule = {
        '2026-12-19': [
          { name: 'Wipe kitchen counters', person: 'Kevina' },
          { name: 'Dishes', person: 'Alison' },
        ],
      }
      await renderLoaded(schedule)
      const today = document.getElementById('todayPanel') as HTMLElement
      expect(screen.getByRole('heading', { name: 'Friday 18 December' })).toBeInTheDocument()
      expect(within(today).getByText('Nothing scheduled today.')).toBeInTheDocument()
      expect(
        within(today).getByText('Next: Wipe kitchen counters · Kevina, Saturday 19 December (+1 more)'),
      ).toBeInTheDocument()
      expect(document.getElementById('dayCount')).toBeNull()
      const week = document.getElementById('weekPanel') as HTMLElement
      expect(within(week).getAllByText('Sat 19 Dec').length).toBeGreaterThan(0)
    })

    it('handles the end of the year on 31 December', async () => {
      vi.setSystemTime(new Date('2026-12-31T12:00:00Z'))
      await renderLoaded({})
      expect(screen.getByRole('heading', { name: 'Thursday 31 December' })).toBeInTheDocument()
      expect(document.querySelectorAll('[data-strip-day]')).toHaveLength(1)
      const week = document.getElementById('weekPanel') as HTMLElement
      expect(within(week).getByText('That’s the end of the 2026 rota.')).toBeInTheDocument()
    })
  })

  describe('Manage chores', () => {
    it('removes a chore and refreshes the rota', async () => {
      const chores: ChoreInfo[] = [
        { id: 1, name: 'Dishes', assigned_to: 'Alison', cadence_weeks: 2 / 7 },
        { id: 2, name: 'Wipe kitchen counters', assigned_to: 'Kevina', cadence_weeks: 3 / 7 },
      ]
      let deleteUrl = ''
      vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        if (url.includes('api/me')) return jsonResponse(mockMe)
        if (url.match(/api\/groups\/\d+\/schedule/)) return jsonResponse(mockSchedule)
        if (url.match(/api\/groups\/\d+\/chores\/\d+/) && method === 'DELETE') {
          deleteUrl = url
          return Promise.resolve({ ok: true, status: 204, json: () => Promise.resolve({}) } as Response)
        }
        if (url.match(/api\/groups\/\d+\/chores/)) return jsonResponse(chores)
        if (url.includes('api/groups')) return jsonResponse([mockGroup])
        return jsonResponse({})
      })
      render(<App />)
      await waitFor(() => expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: 'Manage group' }))
      const dialog = await waitFor(() => screen.getByRole('dialog', { name: 'Manage group' }))
      await waitFor(() => expect(within(dialog).getByText('Wipe kitchen counters')).toBeInTheDocument())
      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove chore Wipe kitchen counters' }))
      await waitFor(() => expect(within(dialog).queryByText('Wipe kitchen counters')).not.toBeInTheDocument())
      expect(deleteUrl).toMatch(/api\/groups\/1\/chores\/2$/)
      expect(within(dialog).getByText('Dishes')).toBeInTheDocument()
    })
  })
})
