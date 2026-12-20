import { expect, test, type Page } from '@playwright/test'

async function openApp(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  await page.goto('/')
  await expect(page.locator('.crowded li').first()).toBeVisible({ timeout: 20_000 })
  return errors
}

test('a planner adds a bus, sees the change, and undoing it restores the day', async ({ page }) => {
  const errors = await openApp(page)
  const headline = page.locator('section', { hasText: 'Full buses' }).locator('strong').first()
  const before = await headline.innerText()
  await page
    .locator('.crowded li')
    .first()
    .getByRole('button', { name: /^Add a bus/ })
    .click()
  await expect(page.getByRole('heading', { name: 'What changes' })).toBeVisible()
  await expect(headline).not.toHaveText(before)
  await page.getByRole('button', { name: /^Remove/ }).click()
  await expect(page.getByRole('heading', { name: 'What changes' })).toBeHidden()
  await expect(headline).toHaveText(before)
  expect(errors).toEqual([])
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
  await expect(page.locator('.crowded li').first()).toBeVisible()
})

test('changing the day loads that day and its game', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Wednesday, October 14' }).click()
  await page.getByRole('button', { name: 'Later month' }).click()
  await page.getByRole('button', { name: 'Thursday, November 5, home game' }).click()
  await expect(page.getByText('Penn at Illinois basketball, 7:30 pm')).toBeVisible()
})

test('the method page shows how the model compares', async ({ page }) => {
  const errors = await openApp(page)
  await page.getByRole('link', { name: 'How it works' }).click()
  await expect(page.getByRole('heading', { name: 'How close it gets' })).toBeVisible()
  await expect(page.locator('.assumptions tbody tr')).toHaveCount(16)
  await page.getByRole('link', { name: 'Back to the map' }).click()
  await expect(page.locator('.crowded li').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('a stop found by name opens its details, and Escape closes them', async ({ page }) => {
  const errors = await openApp(page)
  await page.getByLabel('Find a stop or route').fill('Illinois Terminal')
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeHidden()
  expect(errors).toEqual([])
})
