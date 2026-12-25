import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'

/** Serve the same first-party API handlers during local Vite development. */
function localMcpApi(): Plugin {
  return {
    name: 'uniflow-local-mcp-api',
    configureServer(server) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const path = (req.url || '').split('?')[0]
        if (path !== '/api/mcp' && path !== '/api/mcp-access') return next()
        type ApiResponse = ServerResponse & {
          status: (code: number) => ApiResponse
          json: (body: unknown) => void
        }
        const response = res as ApiResponse
        response.status = code => { response.statusCode = code; return response }
        response.json = body => {
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.end(JSON.stringify(body))
        }
        try {
          const chunks: Buffer[] = []
          let size = 0
          for await (const chunk of req) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
            size += buffer.length
            if (size > 32768) {
              response.status(413).json({ error: 'Request too large.' })
              return
            }
            chunks.push(buffer)
          }
          const raw = Buffer.concat(chunks).toString('utf8')
          let body: unknown = undefined
          if (raw) {
            try { body = JSON.parse(raw) }
            catch { response.status(400).json({ error: 'Invalid JSON.' }); return }
          }
          Object.assign(req, { body })
          const module = await server.ssrLoadModule(path === '/api/mcp' ? '/api/mcp.ts' : '/api/mcp-access.ts')
          await module.default(req, response)
        } catch {
          if (!res.headersSent) response.status(503).json({ error: 'Local API unavailable.' })
          else res.end()
        }
      })
    }
  }
}

export default defineConfig(({ mode }) => {
  // Only these server-side values are needed by the local API handlers.
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'UNIFLOW_MCP_ENABLED', 'UNIFLOW_MCP_ALLOWED_ORIGINS']) {
    if (!process.env[key] && env[key]) process.env[key] = env[key]
  }
  return { plugins: [react(), localMcpApi()] }
})
