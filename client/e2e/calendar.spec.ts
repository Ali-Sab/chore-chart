import { test, expect, type Page } from '@playwright/test'

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const mockSchedule = {
  '2026-01-01': [
    { name: 'Kitchen Trash', person: 'Alison' },
    { name: 'Bathroom Trash', person: 'Kevina' },
  ],
  '2026-01-08': [
    { name: 'Kitchen Trash', person: 'Alison' },
  ],
  '2026-02-01': [
    { name: 'Bathroom Floor', person: 'Alison' },
    { name: 'Toilets', person: 'Kevina' },
  ],
  '2026-12-25': [
    { name: 'Dishes', person: 'Alison' },
    { name: 'Wipe kitchen counters', person: 'Kevina' },
  ],
  '2026-12-26': [
    { name: 'Kitchen deep clean', person: 'Alison' },
  ],
}

const mockGroup = { id: 1, name: 'home', members: ['Alison', 'Kevina'] }
const mockMe = { username: 'Alison' }

async function pinClock(page: Page) {
  await page.addInitScript(() => {
    // Pin "now" to Friday 25 December 2026 for stable captures and assertions.
    const RealDate = Date
    const fixed = RealDate.parse('2026-12-25T12:00:00Z')
    // @ts-ignore test cookbook
    class FixedDate extends RealDate {
      constructor(...args: any[]) {
        if (args.length === 0) super(fixed)
        else super(...args)
      }
      static now() {
        return fixed
      }
    }
    // @ts-ignore test cookbook
    window.Date = FixedDate
  })
}

// Mount all mocks before navigating. A single route handler dispatches by URL.
async function loadWithMock(page: Page, schedule = mockSchedule) {
  await pinClock(page)
  await page.route('**/api/**', route => {
    const url = route.request().url()
    if (url.includes('/api/me')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(mockMe) })
    }
    if (/\/api\/groups\/\d+\/schedule/.test(url)) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(schedule) })
    }
    if (/\/api\/groups\/\d+\/chores/.test(url)) {
      return route.fulfill({ contentType: 'application/json', body: '[]' })
    }
    if (url.includes('/api/groups')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([mockGroup]) })
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' })
  })
  await page.goto('/chores/')
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible()
}

async function openYear(page: Page) {
  await page.locator('#pagehead').getByRole('button', { name: 'Year' }).click()
  await expect(page.getByRole('heading', { name: '2026', exact: true })).toBeVisible()
}

const dayCell = (page: Page, key: string) => page.locator(`[data-day="${key}"]`)

// ─── Loading & error states ───────────────────────────────────────────────────

test('shows loading state while fetch is pending', async ({ page }) => {
  await pinClock(page)
  await page.route('**/api/**', () => { /* stall forever */ })
  await page.goto('/chores/')
  await expect(page.getByText(/loading/i)).toBeVisible()
})

test('redirects to OAuth login when API returns 401', async ({ page }) => {
  await page.route('**/api/**', route =>
    route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'unauthenticated' }) }),
  )
  await page.route('**/oauth/start**', route =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>login</body></html>' }),
  )
  await page.goto('/chores/')
  await expect(page).toHaveURL(/oauth\/start/)
})

test('shows error state when network fails', async ({ page }) => {
  await pinClock(page)
  await page.route('**/api/**', route => route.abort('failed'))
  await page.goto('/chores/')
  await expect(page.getByText(/failed to load/i)).toBeVisible()
})

// ─── Week and Year views ──────────────────────────────────────────────────────

test('renders product chrome and lands on the Week view', async ({ page }) => {
  await loadWithMock(page)
  await expect(page.getByText('Chore Chart')).toBeVisible()
  await expect(page.getByText(/Alison & Kevina/)).toBeVisible()
  await expect(page.locator('#pagehead').getByRole('button', { name: 'Week' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { name: 'Friday 25 December' })).toBeVisible()
  await expect(page.locator('#todayPanel')).toContainText('2 chores')
  await expect(page.locator('#ribbon')).toBeVisible()
})

test('renders all 12 month names in the Year view', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  for (const month of MONTHS) {
    await expect(page.getByRole('heading', { name: month, exact: true })).toBeVisible()
  }
})

test('renders person filter pills as the legend', async ({ page }) => {
  await loadWithMock(page)
  const filters = page.locator('#filters')
  await expect(filters).toContainText('Alison')
  await expect(filters).toContainText('Kevina')
})

test('Year view lands on the current month and shows scope meta', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await expect(page.locator('#month-11')).toHaveClass(/is-current/)
  await expect(page.locator('#month-11')).toContainText('Now')
  await expect(page.locator('#scopeMeta')).toContainText('All 2 people')
})

test('Next 7 days cell opens the Year view at that day', async ({ page }) => {
  await loadWithMock(page)
  const strip = page.locator('#stripPanel')
  await strip.getByRole('button', { name: /Saturday 26 December/ }).click()
  await expect(page.getByRole('heading', { name: '2026', exact: true })).toBeVisible()
  await expect(page.locator('#daypanel')).toContainText('Saturday 26 December')
  await expect(dayCell(page, '2026-12-26')).toHaveAttribute('aria-pressed', 'true')
})

test('Rota Ribbon is a keyboard slider and opens a day with Enter', async ({ page }) => {
  await loadWithMock(page)
  const track = page.getByRole('slider')
  await expect(track).toHaveAttribute('aria-valuenow', '358')
  await track.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(track).toHaveAttribute('aria-valuenow', '357')
  await page.keyboard.press('Home')
  await expect(track).toHaveAttribute('aria-valuenow', '0')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: '2026', exact: true })).toBeVisible()
  await expect(page.locator('#daypanel')).toContainText('Thursday 1 January')
})

// ─── Group tabs ───────────────────────────────────────────────────────────────

test('renders group tab for the active group', async ({ page }) => {
  await loadWithMock(page)
  await expect(page.getByRole('button', { name: 'home' })).toBeVisible()
})

test('renders create new group button', async ({ page }) => {
  await loadWithMock(page)
  await expect(page.getByRole('button', { name: 'Create new group' })).toBeVisible()
})

test('renders Manage button', async ({ page }) => {
  await loadWithMock(page)
  await expect(page.getByRole('button', { name: 'Manage group' })).toBeVisible()
})

test('shows no-groups welcome screen when user has no groups', async ({ page }) => {
  await pinClock(page)
  await page.route('**/api/**', route => {
    const url = route.request().url()
    if (url.includes('/api/me')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(mockMe) })
    }
    if (url.includes('/api/groups')) {
      return route.fulfill({ contentType: 'application/json', body: '[]' })
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' })
  })
  await page.goto('/chores/')
  await expect(page.getByText(/welcome/i)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Create group' })).toBeVisible()
})

test('opens create group dialog when + button is clicked', async ({ page }) => {
  await loadWithMock(page)
  await page.getByRole('button', { name: 'Create new group' }).click()
  await expect(page.getByRole('dialog', { name: 'Create group' })).toBeVisible()
})

test('closes create group dialog when Cancel is clicked', async ({ page }) => {
  await loadWithMock(page)
  await page.getByRole('button', { name: 'Create new group' }).click()
  await expect(page.getByRole('dialog', { name: 'Create group' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog', { name: 'Create group' })).not.toBeVisible()
})

test('renders multiple group tabs when user is in multiple groups', async ({ page }) => {
  const group2 = { id: 2, name: 'office', members: ['Alison'] }
  await pinClock(page)
  await page.route('**/api/**', route => {
    const url = route.request().url()
    if (url.includes('/api/me')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(mockMe) })
    }
    if (/\/api\/groups\/\d+\/schedule/.test(url)) {
      return route.fulfill({ contentType: 'application/json', body: '{}' })
    }
    if (/\/api\/groups\/\d+\/chores/.test(url)) {
      return route.fulfill({ contentType: 'application/json', body: '[]' })
    }
    if (url.includes('/api/groups')) {
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify([mockGroup, group2]) })
    }
    return route.fulfill({ contentType: 'application/json', body: '{}' })
  })
  await page.goto('/chores/')
  await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'home' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'office' })).toBeVisible()
})

// ─── Manage panel ─────────────────────────────────────────────────────────────

test('opens manage panel when Manage button is clicked', async ({ page }) => {
  await loadWithMock(page)
  await page.getByRole('button', { name: 'Manage group' }).click()
  await expect(page.getByRole('dialog', { name: 'Manage group' })).toBeVisible()
})

test('manage panel shows group members', async ({ page }) => {
  await loadWithMock(page)
  await page.getByRole('button', { name: 'Manage group' }).click()
  const dialog = page.getByRole('dialog', { name: 'Manage group' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Leave group' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Remove Kevina' })).toBeVisible()
})

test('closes manage panel with close button', async ({ page }) => {
  await loadWithMock(page)
  await page.getByRole('button', { name: 'Manage group' }).click()
  await expect(page.getByRole('dialog', { name: 'Manage group' })).toBeVisible()
  await page.getByRole('button', { name: 'Close manage panel' }).click()
  await expect(page.getByRole('dialog', { name: 'Manage group' })).not.toBeVisible()
})

test('Escape key closes manage panel', async ({ page }) => {
  await loadWithMock(page)
  await page.getByRole('button', { name: 'Manage group' }).click()
  await expect(page.getByRole('dialog', { name: 'Manage group' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Manage group' })).not.toBeVisible()
})

test('Escape on manage panel does not close open detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()

  await page.getByRole('button', { name: 'Manage group' }).click()
  await expect(page.getByRole('dialog', { name: 'Manage group' })).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Manage group' })).not.toBeVisible()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
})

// ─── Detail panel ─────────────────────────────────────────────────────────────

test('clicking a day with chores opens detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
  await expect(page.locator('#daypanel').getByText('Bathroom Trash')).toBeVisible()
})

test('clicking a day with no chores shows no-chores message', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-02').click()
  await expect(page.locator('#daypanel').getByText(/no chores scheduled/i)).toBeVisible()
})

test('clicking the same day again closes the detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).not.toBeVisible()
})

test('clicking a different day updates the detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
  await expect(page.locator('#daypanel').getByText('Bathroom Trash')).toBeVisible()

  await dayCell(page, '2026-01-08').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
  await expect(page.locator('#daypanel').getByText('Bathroom Trash')).not.toBeVisible()
})

// ─── Filter buttons ───────────────────────────────────────────────────────────

test('All filter is active by default', async ({ page }) => {
  await loadWithMock(page)
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('Alison filter shows only Alison chores in detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await page.getByRole('button', { name: 'Alison', exact: true }).click()
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
  await expect(page.locator('#daypanel').getByText('Bathroom Trash')).not.toBeVisible()
})

test('Kevina filter shows only Kevina chores in detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await page.getByRole('button', { name: 'Kevina', exact: true }).click()
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Bathroom Trash')).toBeVisible()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).not.toBeVisible()
})

test('switching back to All restores both people', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await page.getByRole('button', { name: 'Alison', exact: true }).click()
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
  await expect(page.locator('#daypanel').getByText('Bathroom Trash')).toBeVisible()
})

test('Alison filter button is pressed', async ({ page }) => {
  await loadWithMock(page)
  await page.getByRole('button', { name: 'Alison', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Alison', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('Kevina filter updates Week view count', async ({ page }) => {
  await loadWithMock(page)
  await page.getByRole('button', { name: 'Kevina', exact: true }).click()
  await expect(page.locator('#todayPanel')).toContainText('1 chore for Kevina')
})

// ─── Chore count in detail panel ─────────────────────────────────────────────

test('detail panel shows correct chore count', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel')).toContainText('2 chores')
})

test('detail panel shows singular "chore" for one item', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await page.getByRole('button', { name: 'Alison', exact: true }).click()
  await dayCell(page, '2026-02-01').click()
  await expect(page.locator('#daypanel')).toContainText('1 chore · Alison')
  await expect(page.locator('#daypanel')).not.toContainText('1 chores')
})

// ─── Close / dismiss ──────────────────────────────────────────────────────────

test('close button dismisses the detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
  await page.getByRole('button', { name: 'Close detail panel' }).click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).not.toBeVisible()
})

test('Escape key closes the detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).not.toBeVisible()
})

// ─── Filter label in detail count ────────────────────────────────────────────

test('detail count shows active filter name when filtered', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await page.getByRole('button', { name: 'Alison', exact: true }).click()
  await dayCell(page, '2026-01-01').click()
  await expect(page.getByText(/chore · Alison/)).toBeVisible()
})

// ─── Today FAB ────────────────────────────────────────────────────────────────

test('Today FAB is hidden in Week view and appears in Year when the current month is off-screen', async ({ page }) => {
  await loadWithMock(page)
  await expect(page.getByRole('button', { name: 'Today', exact: true })).not.toBeVisible()
  await openYear(page)
  await page.evaluate(() => window.scrollTo(0, 0))
  const fab = page.getByRole('button', { name: 'Today', exact: true })
  await expect(fab).toBeVisible()
  await fab.click()
  await expect(page.locator('#mh-11')).toBeFocused()
})

// ─── Keyboard accessibility ───────────────────────────────────────────────────

test('Enter key on a day cell opens the detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  const cell = dayCell(page, '2026-01-01')
  await cell.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
})

test('Space key on a day cell opens the detail panel', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  const cell = dayCell(page, '2026-01-01')
  await cell.focus()
  await page.keyboard.press('Space')
  await expect(page.locator('#daypanel').getByText('Kitchen Trash')).toBeVisible()
})

// ─── Theme panel ──────────────────────────────────────────────────────────────

test('Theme button opens the picker and persists the selection', async ({ page }) => {
  await loadWithMock(page)
  await page.locator('#pagehead').getByRole('button', { name: 'Theme' }).click()
  await expect(page.locator('#theme-panel')).toBeVisible()
  await page.getByRole('button', { name: 'Paper', exact: true }).click()
  await page.getByRole('button', { name: 'Forest', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper')
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'forest')
  const stored = await page.evaluate(() => localStorage.getItem('theme'))
  expect(stored).toBe('paper-forest')
})

test('Theme panel closes with Escape', async ({ page }) => {
  await loadWithMock(page)
  await page.locator('#pagehead').getByRole('button', { name: 'Theme' }).click()
  await expect(page.locator('#theme-panel')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#theme-panel')).not.toBeVisible()
})

// ─── Log out ──────────────────────────────────────────────────────────────────

test('Log out button is visible in the topbar', async ({ page }) => {
  await loadWithMock(page)
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
})

// ─── aria-pressed ─────────────────────────────────────────────────────────────

test('selected day cell has aria-pressed=true', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  const cell = dayCell(page, '2026-01-01')
  await expect(cell).toHaveAttribute('aria-pressed', 'false')
  await cell.click()
  await expect(cell).toHaveAttribute('aria-pressed', 'true')
})

test('closing the panel resets aria-pressed to false', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  const cell = dayCell(page, '2026-01-01')
  await cell.click()
  await expect(cell).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Close detail panel' }).click()
  await expect(cell).toHaveAttribute('aria-pressed', 'false')
})

// ─── Detail panel date label ──────────────────────────────────────────────────

test('detail panel shows full formatted date label', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await dayCell(page, '2026-01-01').click()
  await expect(page.locator('#daypanel')).toContainText('Thursday 1 January')
})

// ─── Filter count label ───────────────────────────────────────────────────────

test('filter count label clears person name when switching back to All', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await page.getByRole('button', { name: 'Alison', exact: true }).click()
  await dayCell(page, '2026-01-01').click()
  await expect(page.getByText(/chore · Alison/)).toBeVisible()
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await expect(page.getByText(/chore · Alison/)).not.toBeVisible()
})

// ─── February day count ───────────────────────────────────────────────────────

test('February 2026 grid has exactly 28 day buttons', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await expect(page.locator('#month-1 .day')).toHaveCount(28)
})

// ─── Chore dot indicators ─────────────────────────────────────────────────────

test('days with chores show chore labels, days without do not', async ({ page }) => {
  await loadWithMock(page)
  await openYear(page)
  await expect(page.getByRole('button', { name: 'Thursday 1 January, 2 chores' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Friday 2 January', exact: true })).toBeVisible()
})

// ─── Empty schedule ───────────────────────────────────────────────────────────

test('empty schedule renders all 12 months with no chore day labels', async ({ page }) => {
  await loadWithMock(page, {} as typeof mockSchedule)
  await openYear(page)
  for (const month of MONTHS) {
    await expect(page.getByRole('heading', { name: month, exact: true })).toBeVisible()
  }
  await expect(page.locator('.day[aria-label*="chore"]')).toHaveCount(0)
})
