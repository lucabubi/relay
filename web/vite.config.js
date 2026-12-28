import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Match the production server in dev and preview: /error and any missing path
// return the static 404 page, while /app and /public keep loading the React
// shell. Vite's SPA fallback otherwise turns every unknown URL into index.html,
// including a missing file such as /missing.js.
function errorPageRoute() {
  const isPrefix = (pathname, prefix) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`)

  const isAppRoute = (pathname) =>
    isPrefix(pathname, '/app') || isPrefix(pathname, '/public')

  // Paths Vite serves itself: virtual modules, source modules, HMR and ping
  // endpoints, and proxied APIs.
  const isInternal = (pathname) =>
    pathname.startsWith('/@') ||
    pathname.startsWith('/__') ||
    isPrefix(pathname, '/api') ||
    isPrefix(pathname, '/socket.io') ||
    isPrefix(pathname, '/node_modules') ||
    isPrefix(pathname, '/src')

  const decodePathname = (pathname) => {
    try {
      return decodeURIComponent(pathname)
    } catch (error) {
      return pathname
    }
  }

  // Resolve inside the static root and reject anything trying to escape it.
  const isFileIn = (root, pathname) => {
    const target = path.resolve(root, `.${decodePathname(pathname)}`)
    const relative = path.relative(root, target)
    if (relative.startsWith('..') || path.isAbsolute(relative)) return false

    try {
      return fs.statSync(target).isFile()
    } catch (error) {
      return false
    }
  }

  const isFile = (roots, pathname) =>
    roots.some((root) => root && isFileIn(root, pathname))

  const serveErrorPage = (root, req, res) => {
    fs.readFile(path.join(root, 'error.html'), 'utf8', (error, html) => {
      res.statusCode = 404
      res.setHeader('Cache-Control', 'no-store')

      if (error) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8')
        res.end('404 | page not found')
        return
      }

      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.end(req.method === 'HEAD' ? undefined : html)
    })
  }

  const middleware = (getRoots) => (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()

    const pathname = req.url.split('?')[0]

    if (pathname === '/error' || pathname === '/error/') {
      return serveErrorPage(getRoots()[0], req, res)
    }

    if (
      pathname === '/' ||
      pathname === '/index.html' ||
      isAppRoute(pathname) ||
      isInternal(pathname)
    ) {
      return next()
    }

    const roots = getRoots()
    if (isFile(roots, pathname)) return next()

    return serveErrorPage(roots[0], req, res)
  }

  const staticRoot = (config, value) =>
    value === false
      ? null
      : path.isAbsolute(value)
        ? value
        : path.resolve(config.root, value)

  return {
    name: 'relay-error-page',
    configureServer(server) {
      server.middlewares.use(
        middleware(() => [
          staticRoot(server.config, server.config.publicDir) ||
            path.resolve(server.config.root, 'public'),
          server.config.root,
        ]),
      )
    },
    configurePreviewServer(server) {
      server.middlewares.use(
        middleware(() => [
          path.resolve(server.config.root, server.config.build.outDir),
        ]),
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), errorPageRoute()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
