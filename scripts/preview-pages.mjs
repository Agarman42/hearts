/**
 * Serve the relative Vite build the way GitHub Pages does.
 * dist-e2e stays base './'. This mounts it at /hearts/ with SPA fallback.
 * Port matches playwright.config.ts (5199).
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'

const root = join(process.cwd(), 'dist-e2e')
const port = Number(process.argv[2] || 5199)
const prefix = '/hearts'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.map': 'application/json',
}

function resolvePath(pathname) {
  if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return { status: 404, file: null }
  let rel = pathname === prefix || pathname === `${prefix}/` ? 'index.html' : pathname.slice(prefix.length + 1)
  if (rel.endsWith('/')) rel += 'index.html'
  const abs = normalize(join(root, rel))
  if (abs !== root && !abs.startsWith(root + sep)) return { status: 403, file: null }
  if (existsSync(abs) && statSync(abs).isDirectory()) {
    const index = join(abs, 'index.html')
    if (existsSync(index)) return { status: 200, file: index }
  }
  if (existsSync(abs) && statSync(abs).isFile()) return { status: 200, file: abs }
  if (!extname(rel)) {
    const fallback = join(root, 'index.html')
    if (existsSync(fallback)) return { status: 200, file: fallback }
  }
  return { status: 404, file: null }
}

const server = createServer((req, res) => {
  if (!req.url) {
    res.writeHead(400)
    res.end()
    return
  }
  let pathname = req.url.split('?')[0]
  try {
    pathname = decodeURIComponent(pathname)
  } catch {
    res.writeHead(400)
    res.end()
    return
  }
  if (pathname === prefix) {
    res.writeHead(302, { Location: `${prefix}/` })
    res.end()
    return
  }
  const found = resolvePath(pathname)
  if (!found.file) {
    res.writeHead(found.status)
    res.end()
    return
  }
  const type = types[extname(found.file).toLowerCase()] || 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  createReadStream(found.file).pipe(res)
})

server.on('error', (err) => {
  console.error(err)
  process.exit(1)
})

server.listen(port, '127.0.0.1', () => {
  console.log(`pages http://127.0.0.1:${port}${prefix}/`)
})
