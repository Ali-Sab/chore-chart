import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import App from './App'
import type { ChoreInfo, GroupInfo } from './types'

const mockGroup: GroupInfo = { id: 1, name: 'home', members: ['Alison', 'Kevina'] }

interface FetchCall {
  url: string
  init?: RequestInit
}

interface ChoreBody {
  name: string
  assigned_to: string
  cadence_weeks: number
}

function jsonResponse(data: unknown): Promise<Response> {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: () => Promise.resolve(data),
  } as Response)
}

function setupFetch(chores: ChoreInfo[] = []) {
  const calls: FetchCall[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const url = String(input)
    calls.push({ url, init })

    if (url.includes('api/me')) {
      return jsonResponse({ username: 'Alison' })
    }
    if (/api\/groups\/\d+\/schedule/.test(url)) {
      return jsonResponse({})
    }
    if (/api\/groups\/\d+\/chores/.test(url)) {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as ChoreBody
        return jsonResponse({ id: 900 + calls.length, ...body } as ChoreInfo)
      }
      return jsonResponse(chores)
    }
    if (url.includes('api/groups')) {
      return jsonResponse([mockGroup])
    }
    return jsonResponse({})
  })
  return { calls }
}

function postChoreCalls(calls: FetchCall[]) {
  return calls.filter(c =>
    c.init?.method === 'POST' && /api\/groups\/\d+\/chores(?:\?.*)?$/.test(c.url),
  )
}

function parseChoreBody(call: FetchCall): ChoreBody {
  return JSON.parse(String(call.init?.body)) as ChoreBody
}

function dialog(): HTMLElement {
  return screen.getByRole('dialog', { name: 'Manage group' })
}

async function openManagePanel() {
  await waitFor(() => expect(screen.getByRole('heading', { name: 'This week' })).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button', { name: 'Manage group' }))
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'Manage group' })).toBeInTheDocument())
  await waitFor(() => expect(within(dialog()).getByRole('button', { name: 'Add chore' })).toBeInTheDocument())
}

function getAmountInput(): HTMLInputElement {
  const inputs = within(dialog()).getAllByRole('spinbutton') as HTMLInputElement[]
  expect(inputs.length).toBeGreaterThan(0)
  return inputs[0]
}

function getUnitSelect(): HTMLSelectElement {
  const selects = within(dialog()).getAllByRole('combobox') as HTMLSelectElement[]
  const select = selects.find(s =>
    Array.from(s.options).some(o => o.text.trim().toLowerCase() === 'hours'),
  )
  expect(select).toBeTruthy()
  return select as HTMLSelectElement
}

function chooseUnit(label: 'Hours' | 'Days' | 'Weeks') {
  const select = getUnitSelect()
  const option = Array.from(select.options).find(
    o => o.text.trim().toLowerCase() === label.toLowerCase(),
  )
  expect(option).toBeTruthy()
  fireEvent.change(select, { target: { value: option!.value } })
}

function selectedUnitText(): string {
  const select = getUnitSelect()
  return (select.options[select.selectedIndex]?.text ?? '').trim().toLowerCase()
}

function metaMatches(label: string) {
  return within(dialog()).queryAllByText((content, element) => {
    if (!element || element.tagName !== 'SPAN') return false
    const text = content.replace(/\s+/g, ' ').trim()
    return text.includes(`every ${label}`)
  })
}

async function expectMeta(label: string) {
  await waitFor(() => expect(metaMatches(label).length).toBeGreaterThan(0))
}

async function submitChore(
  calls: FetchCall[],
  name: string,
  amount: string,
  unit: 'Hours' | 'Days' | 'Weeks',
): Promise<ChoreBody> {
  const before = postChoreCalls(calls).length
  fireEvent.change(within(dialog()).getByRole('textbox', { name: /chore name/i }), {
    target: { value: name },
  })
  fireEvent.change(getAmountInput(), { target: { value: amount } })
  chooseUnit(unit)
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Add chore' }))
  await waitFor(() => expect(postChoreCalls(calls).length).toBe(before + 1))
  return parseChoreBody(postChoreCalls(calls)[before])
}

beforeEach(() => {
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
})

describe('cadence unit acceptance (visible)', () => {
  it('df_v_c1_f05134 converts one hour to weeks', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'One hour chore', '1', 'Hours')
    expect(body.cadence_weeks).toBeCloseTo(1 / 168, 12)
  })

  it('df_v_c1_f05134 converts twenty four hours to weeks', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'One day chore', '24', 'Hours')
    expect(body.cadence_weeks).toBeCloseTo(1 / 7, 12)
  })

  it('df_v_c1_f05134 converts seven days to weeks', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'One week chore', '7', 'Days')
    expect(body.cadence_weeks).toBeCloseTo(1, 12)
  })

  it('df_v_c1_f05134 converts one and a half weeks to weeks', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'One and a half week chore', '1.5', 'Weeks')
    expect(body.cadence_weeks).toBeCloseTo(1.5, 12)
  })

  it('df_v_c1_f05134 converts two days to weeks', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'Two day chore', '2', 'Days')
    expect(body.cadence_weeks).toBeCloseTo(2 / 7, 12)
  })

  it('df_v_c2_f05134 shows human labels at the unit boundaries', async () => {
    const chores: ChoreInfo[] = [
      { id: 1, name: 'One hour', assigned_to: 'Alison', cadence_weeks: 1 / 168 },
      { id: 2, name: 'Six hours', assigned_to: 'Alison', cadence_weeks: 6 / 168 },
      { id: 3, name: 'One day', assigned_to: 'Alison', cadence_weeks: 1 / 7 },
      { id: 4, name: 'One and a half days', assigned_to: 'Alison', cadence_weeks: 1.5 / 7 },
      { id: 5, name: 'One week', assigned_to: 'Alison', cadence_weeks: 1 },
      { id: 6, name: 'One and a half weeks', assigned_to: 'Alison', cadence_weeks: 1.5 },
      { id: 7, name: 'Two and a half weeks', assigned_to: 'Alison', cadence_weeks: 2.5 },
    ]
    setupFetch(chores)
    render(<App />)
    await openManagePanel()

    await expectMeta('1 hour')
    await expectMeta('6 hours')
    await expectMeta('1 day')
    await expectMeta('1.5 days')
    await expectMeta('week')
    await expectMeta('1.5 weeks')
    await expectMeta('2.5 weeks')
    expect(metaMatches('0.006 hours').length).toBe(0)
  })

  it('df_v_c3_f05134 rounds to two decimals and trims trailing zeros', async () => {
    const chores: ChoreInfo[] = [
      { id: 1, name: 'One third of a week', assigned_to: 'Alison', cadence_weeks: 1 / 3 },
      { id: 2, name: 'Quarter week', assigned_to: 'Alison', cadence_weeks: 0.25 },
      { id: 3, name: 'Ten thirds hours', assigned_to: 'Alison', cadence_weeks: (10 / 3) / 168 },
      { id: 4, name: 'Two weeks', assigned_to: 'Alison', cadence_weeks: 2 },
    ]
    setupFetch(chores)
    render(<App />)
    await openManagePanel()

    await expectMeta('2.33 days')
    await expectMeta('1.75 days')
    await expectMeta('3.33 hours')
    await expectMeta('2 weeks')
    expect(metaMatches('2.00 weeks').length).toBe(0)
  })

  it('df_v_c4_f05134 rejects empty, non numeric, zero and negative amounts', async () => {
    const invalid = ['', 'abc', '0', '-1']
    for (const value of invalid) {
      vi.restoreAllMocks()
      cleanup()
      const { calls } = setupFetch()
      render(<App />)
      await openManagePanel()

      fireEvent.change(within(dialog()).getByRole('textbox', { name: /chore name/i }), {
        target: { value: 'Invalid cadence chore' },
      })
      fireEvent.change(getAmountInput(), { target: { value } })
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Add chore' }))

      await waitFor(() =>
        expect(
          within(dialog()).getByText('Fill in all chore fields with valid values.'),
        ).toBeInTheDocument(),
      )
      expect(postChoreCalls(calls)).toHaveLength(0)
    }
  }, 20000)

  it('df_v_c4_f05134 accepts a valid non numeric-looking amount after conversion', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'Two days again', '2', 'Days')
    expect(body.cadence_weeks).toBeCloseTo(2 / 7, 12)
  })

  it('df_v_c5_f05134 offers amount and unit controls with weeks selected by default', async () => {
    setupFetch()
    render(<App />)
    await openManagePanel()

    const amount = getAmountInput()
    expect(amount).toHaveAccessibleName()
    expect(amount).toHaveAttribute('type', 'number')

    const select = getUnitSelect()
    const optionLabels = Array.from(select.options).map(o => o.text.trim().toLowerCase())
    expect(optionLabels).toEqual(expect.arrayContaining(['hours', 'days', 'weeks']))
    expect(selectedUnitText()).toBe('weeks')

    expect(within(dialog()).queryByLabelText(/cadence in weeks/i)).not.toBeInTheDocument()
  })

  it('df_v_c6_f05134 posts days converted to weeks with the unchanged body keys', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'Two day body chore', '2', 'Days')
    expect(Object.keys(body).sort()).toEqual(['assigned_to', 'cadence_weeks', 'name'])
    expect(body.name).toBe('Two day body chore')
    expect(body.assigned_to).toBe('Alison')
    expect(body.cadence_weeks).toBeCloseTo(2 / 7, 10)
  })

  it('df_v_c6_f05134 posts weeks without conversion', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'One and a half week body chore', '1.5', 'Weeks')
    expect(Object.keys(body).sort()).toEqual(['assigned_to', 'cadence_weeks', 'name'])
    expect(body.cadence_weeks).toBeCloseTo(1.5, 12)
  })

  it('df_v_c6_f05134 posts hours converted to weeks', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    const body = await submitChore(calls, 'Twelve hour body chore', '12', 'Hours')
    expect(Object.keys(body).sort()).toEqual(['assigned_to', 'cadence_weeks', 'name'])
    expect(body.cadence_weeks).toBeCloseTo(12 / 168, 12)
  })

  it('df_v_c7_f05134 shows human cadence labels instead of raw weeks', async () => {
    const chores: ChoreInfo[] = [
      { id: 1, name: 'Six hour chore', assigned_to: 'Alison', cadence_weeks: 6 / 168 },
      { id: 2, name: 'Two day chore', assigned_to: 'Kevina', cadence_weeks: 2 / 7 },
      { id: 3, name: 'One and a half day chore', assigned_to: 'Alison', cadence_weeks: 1.5 / 7 },
      { id: 4, name: 'One week chore', assigned_to: 'Kevina', cadence_weeks: 1 },
      { id: 5, name: 'Two and a half week chore', assigned_to: 'Alison', cadence_weeks: 2.5 },
    ]
    setupFetch(chores)
    render(<App />)
    await openManagePanel()

    await expectMeta('6 hours')
    await expectMeta('2 days')
    await expectMeta('1.5 days')
    await expectMeta('week')
    await expectMeta('2.5 weeks')

    expect(metaMatches(`${6 / 168} weeks`).length).toBe(0)
    expect(metaMatches(`${2 / 7} weeks`).length).toBe(0)
    expect(metaMatches(`${1.5 / 7} weeks`).length).toBe(0)
  })

  it('df_v_c8_f05134 shows the existing error and sends nothing for invalid amounts', async () => {
    const invalid = ['', 'abc', '0', '-1']
    for (const value of invalid) {
      vi.restoreAllMocks()
      cleanup()
      const { calls } = setupFetch()
      render(<App />)
      await openManagePanel()

      fireEvent.change(within(dialog()).getByRole('textbox', { name: /chore name/i }), {
        target: { value: 'Bad cadence' },
      })
      fireEvent.change(getAmountInput(), { target: { value } })
      fireEvent.click(within(dialog()).getByRole('button', { name: 'Add chore' }))

      await waitFor(() =>
        expect(
          within(dialog()).getByText('Fill in all chore fields with valid values.'),
        ).toBeInTheDocument(),
      )
      expect(postChoreCalls(calls)).toHaveLength(0)
    }
  }, 20000)

  it('df_v_c9_f05134 keeps the existing chores endpoint and payload shape', async () => {
    const { calls } = setupFetch()
    render(<App />)
    await openManagePanel()

    fireEvent.change(within(dialog()).getByRole('textbox', { name: /chore name/i }), {
      target: { value: 'Contract chore' },
    })
    fireEvent.change(getAmountInput(), { target: { value: '3' } })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Add chore' }))
    await waitFor(() => expect(postChoreCalls(calls)).toHaveLength(1))

    const posts = postChoreCalls(calls)
    const body = parseChoreBody(posts[0])
    expect(posts[0].url).toMatch(/api\/groups\/1\/chores$/)
    expect(Object.keys(body).sort()).toEqual(['assigned_to', 'cadence_weeks', 'name'])
    expect(body).not.toHaveProperty('cadence_unit')
    expect(body).not.toHaveProperty('cadence_hours')
    expect(body).not.toHaveProperty('cadence_days')
  })
})
