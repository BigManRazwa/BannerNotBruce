import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Local dev middleware so `/api/*` Vercel serverless functions run natively
 * on `localhost:5173` (`npm run dev`) without needing `vercel dev`.
 */
function localVercelApiPlugin() {
  return {
    name: 'local-vercel-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url || !req.url.startsWith('/api/')) return next()

        const parsed = new URL(req.url, 'http://localhost:5173')
        const routeName = parsed.pathname.replace(/^\/api\//, '').replace(/\/+$/, '')
        if (!routeName || routeName.startsWith('_') || routeName.includes('..')) {
          return next()
        }

        const handlerFile = path.resolve(process.cwd(), 'api', `${routeName}.js`)
        if (!fs.existsSync(handlerFile)) return next()

        try {
          req.query = Object.fromEntries(parsed.searchParams.entries())

          if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
            const chunks = []
            for await (const chunk of req) chunks.push(chunk)
            const raw = Buffer.concat(chunks).toString('utf8')
            try {
              req.body = raw ? JSON.parse(raw) : {}
            } catch {
              req.body = raw
            }
          }

          res.status = (code) => {
            res.statusCode = code
            return res
          }
          res.json = (payload) => {
            if (!res.headersSent) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8')
            }
            res.end(JSON.stringify(payload))
            return res
          }

          const fileUrl = `${pathToFileURL(handlerFile).href}?t=${fs.statSync(handlerFile).mtimeMs}`
          const mod = await import(fileUrl)
          if (typeof mod.default !== 'function') return next()
          await mod.default(req, res)
        } catch (err) {
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.end(JSON.stringify({ error: err?.message || 'Local API middleware error' }))
          }
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Populate server-only env vars (such as MIDTRANS_SANDBOX_SERVER_KEY) for local /api/* middleware
  const env = loadEnv(mode, process.cwd(), '')
  for (const [k, v] of Object.entries(env)) {
    if (process.env[k] === undefined) process.env[k] = v
  }

  return {
    plugins: [react(), tailwindcss(), localVercelApiPlugin()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      open: true,
    },
  }
})
