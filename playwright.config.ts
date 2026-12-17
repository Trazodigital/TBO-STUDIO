import { defineConfig } from '@playwright/test';

// The validation suite (stage 11): the customer's scenarios against the release
// deployed to staging, reached only at TBO_STAGING_URL. The JUnit classname is
// the file's path from testDir, so testDir is the product root and testMatch
// keeps the run to the scenarios: the framework then ties each result to its
// scenario's repository path.
export default defineConfig({
  testDir: '.',
  testMatch: 'validation/scenarios/**/*.test.ts',
  testIgnore: ['.qf/**', 'node_modules/**'],
  timeout: 120_000,
  retries: 0,
  reporter: [['list'], ['junit', { outputFile: 'reports/validation/junit.xml' }]],
  use: {
    baseURL: process.env.TBO_STAGING_URL,
    locale: 'es-ES',
    // A fake microphone the visitor allows; a scenario that needs a refusal says so itself.
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
});
