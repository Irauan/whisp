// Fixture scenarios for the tests of the prototype tooling (ADR 0019): the first start of the app.
// They pass on the fixture prototype (the real app on the fake store) and on the built app.
import { expect, scenario } from '../../support/scenario'

scenario('the first start shows the window', { screen: 'first-start' }, async ({ page, state }) => {
  await expect(page.getByText('No sessions yet')).toBeVisible()
  await state('empty')
})

scenario('the user searches the sessions', { screen: 'search' }, async ({ page, state }) => {
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const field = page.getByRole('textbox', { name: 'Search sessions' })
  await expect(field).toBeVisible()
  await state('open')
  await field.fill('Fake session')
  await expect(field).toHaveValue('Fake session')
  await state('typed')
})
