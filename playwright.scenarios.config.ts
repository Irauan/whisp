// The scenarios of ADR 0019: the same steps on the prototype and on the built app.
// proto:snapshot runs the project `prototype`; proto:compare runs the project `production`.
// The vitest config and the acceptance config leave `tests/scenarios` out.
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/scenarios',
  testMatch: '**/*.scenario.ts',
  // The states of one milestone go into one folder, and two scenarios may reach the same state.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: true,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  outputDir: 'test-results/scenarios',
  projects: [{ name: 'prototype' }, { name: 'production' }]
})
