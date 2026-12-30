/**
 * Public-folder asset URL that works on GitHub Pages project sites
 * (base: './') as well as local dev (base often '/').
 *
 * Absolute paths like `/characters/ace.svg` break on
 * https://user.github.io/hearts/. They resolve to the github.io root.
 */
export function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL || './'
  const clean = path.replace(/^\//, '')
  const relative = base.endsWith('/') ? `${base}${clean}` : `${base}/${clean}`
  // An inline style feeds this into CSS variables. A relative url() is then
  // resolved against the stylesheet in /assets/, which 404s. An absolute URL
  // stays on the page origin, where the public files actually live.
  if (typeof document === 'undefined' || !document.baseURI) return relative
  try {
    return new URL(relative, document.baseURI).href
  } catch {
    return relative
  }
}
