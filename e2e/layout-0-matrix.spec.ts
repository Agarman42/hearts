import { test } from '@playwright/test'
import { MATRIX_EARLY, runLayoutMatrix } from './layoutMatrix'

test.describe('layout matrix early', () => {
  // One pass per viewport. A retry would repeat that viewport and burn Actions time.
  test.describe.configure({ retries: 0 })
  test.use({ serviceWorkers: 'block' })

  for (const size of MATRIX_EARLY) {
    test(`${size.orientation} ${size.width}x${size.height}`, async ({ page }) => {
      test.setTimeout(240_000)
      await runLayoutMatrix(page, [size])
    })
  }
})
