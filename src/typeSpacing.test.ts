import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function rule(css: string, selector: string): string {
  const at = css.indexOf(selector)
  expect(at, selector).toBeGreaterThanOrEqual(0)
  const open = css.indexOf('{', at)
  const close = css.indexOf('}', open)
  return css.slice(open + 1, close)
}

describe('word spacing', () => {
  it('keeps a real gap between words on body text and display titles', () => {
    const css = readFileSync(join(root, 'src/index.css'), 'utf8')
    const base = rule(css, ':root {')
    expect(base).toContain('letter-spacing: 0;')
    expect(base).toContain('word-spacing: 0.16em;')
    const controls = rule(css, 'button,')
    expect(controls).toContain('word-spacing: inherit;')
    const btn = rule(readFileSync(join(root, 'src/App.css'), 'utf8'), '.btn {')
    expect(btn).toContain('word-spacing: inherit;')
    expect(base).not.toMatch(/letter-spacing:\s*-/)
    const titles = rule(css, 'h2 {')
    expect(titles).toContain('letter-spacing: 0;')
    expect(titles).not.toMatch(/letter-spacing:\s*-/)
  })

  it('does not put negative tracking back on toasts or the connection banner', () => {
    const toast = rule(readFileSync(join(root, 'src/components/Toast.css'), 'utf8'), '.toast__text {')
    expect(toast).toContain('letter-spacing: 0;')
    expect(toast).not.toMatch(/letter-spacing:\s*-/)
    const banner = rule(
      readFileSync(join(root, 'src/components/ConnectionBanner.css'), 'utf8'),
      '.connection-banner__text,',
    )
    expect(banner).toContain('letter-spacing: 0;')
    expect(banner).not.toMatch(/letter-spacing:\s*-/)
  })
})
