import { expect, test, type Page } from '@playwright/test'

async function openApp(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  await page.goto('/')
  await expect(page.locator('.headline')).toBeVisible({ timeout: 20_000 })
  return errors
}

test('the plan is compared with the current schedule, and edits can be undone', async ({
  page,
}) => {
  const errors = await openApp(page)
  await expect(page.locator('.headline')).toContainText('fewer riders left behind by a full bus')
  const riders = page.locator('.bars dd').last()
  const before = await riders.innerText()
  await page.getByRole('button', { name: 'Extra buses' }).click()
  await page
    .getByRole('button', { name: /^Remove/ })
    .first()
    .click()
  await expect(page.getByRole('heading', { name: 'Your plan vs current schedule' })).toBeVisible({
    timeout: 20_000,
  })
  await expect(riders).not.toHaveText(before)
  await page.getByRole('button', { name: 'Use the SurgeShift plan' }).click()
  await expect(riders).toHaveText(before)
  expect(errors).toEqual([])
})

test('the map switches between the current schedule and the plan', async ({ page }) => {
  await openApp(page)
  const current = page.getByRole('button', { name: 'Current schedule' })
  await expect(page.getByRole('button', { name: 'With SurgeShift' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Full buses' }).click()
  await expect(page.getByRole('heading', { name: 'Still full with SurgeShift' })).toBeVisible()
  await current.click()
  await expect(current).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { name: 'Full on the current schedule' })).toBeVisible()
})

test('the clock plays, pauses and answers the keyboard', async ({ page }) => {
  await openApp(page)
  const clock = page.locator('.clock')
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(clock).not.toHaveText('8:45 am')
  await page.getByRole('button', { name: 'Pause' }).click()
  const slider = page.getByRole('slider', { name: 'Time of day' })
  const start = Number(await slider.getAttribute('aria-valuenow'))
  await slider.press('PageUp')
  expect(Number(await slider.getAttribute('aria-valuenow'))).toBe(start + 3600)
})

test('the map still shows buses when the street map is blocked', async ({ page }) => {
  await page.route('**/tiles.openfreemap.org/**', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByText('The street map did not load')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.headline')).toBeVisible()
})

test('changing the day loads that day and its game', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Wednesday, October 14' }).click()
  await page.getByRole('button', { name: 'Later month' }).click()
  await page.getByRole('button', { name: 'Thursday, November 5, home game' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  const event = page.locator('.event-card')
  await expect(event).toContainText('Penn at Illinois')
  await expect(event).toContainText('7:30 pm')
  await expect(event).toContainText('State Farm Center')
})

test('the method page shows how the model compares', async ({ page }) => {
  const errors = await openApp(page)
  await page.getByRole('link', { name: 'How it works' }).click()
  await expect(page.getByRole('heading', { name: 'How close it gets' })).toBeVisible()
  await expect(page.locator('.assumptions tbody tr')).toHaveCount(16)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.headline')).toBeVisible()
  expect(errors).toEqual([])
})

test('a stop found by name opens its details, and Escape closes them', async ({ page }) => {
  const errors = await openApp(page)
  await page.getByRole('button', { name: 'Full buses' }).click()
  await page.getByLabel('Find a stop or route').fill('Illinois Terminal')
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeHidden()
  expect(errors).toEqual([])
})

test('every tab fits a laptop screen without scrolling or cut-off text', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 780 })
  await openApp(page)
  await expectTabsToFit(page)
  await page.getByRole('button', { name: 'Wednesday, October 14' }).click()
  await page.getByRole('button', { name: 'Later month' }).click()
  await page.getByRole('button', { name: 'Thursday, November 5, home game' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.event-card')).toBeVisible()
  await expectTabsToFit(page)
})

async function expectTabsToFit(page: Page) {
  for (const tab of ['Results', 'Extra buses', 'Full buses']) {
    await page.getByRole('button', { name: tab }).click()
    const overflow = await page.evaluate(() =>
      ['.sidebar', '.tab-body'].flatMap((name) => {
        const box = document.querySelector(name)!
        return [box.scrollHeight - box.clientHeight, box.scrollWidth - box.clientWidth]
      }),
    )
    expect(overflow, tab).toEqual([0, 0, 0, 0])
  }
}
