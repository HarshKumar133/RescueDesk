import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { handler } from '../api/router.js'

export function preview(env = process.env, pool, fetcher) {
  const api = handler({ ...env, LOCAL_PREVIEW: '1' }, pool, fetcher)
  const types = {
    html: 'text/html',
    js: 'text/javascript',
    json: 'application/json',
    css: 'text/css',
    png: 'image/png',
    svg: 'image/svg+xml',
  }
  return createServer((req, res) => {
    const { pathname: path } = new URL(req.url, 'http://localhost')
    if (path.startsWith('/api/')) return api(req, res)
    const name =
      path === '/'
        ? 'index.html'
        : path.startsWith('/chat/')
          ? 'assessment.html'
          : path.slice(1) + (['/desk', '/trips', '/assessment'].includes(path) ? '.html' : '')
    if (!/^[a-z0-9-]+\.(html|js|json|css|png|svg)$/.test(name) || !existsSync('dist/' + name)) {
      res.statusCode = 404
      return res.end()
    }
    res.setHeader('Content-Type', types[name.split('.')[1]])
    res.end(readFileSync('dist/' + name))
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PREVIEW_PORT || 3212)
  preview().listen(port, '127.0.0.1', () =>
    console.log('PostgreSQL preview on http://127.0.0.1:' + port),
  )
}
