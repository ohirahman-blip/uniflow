import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'

function localMcpApi(): Plugin {
  return {
    name: 'uniflow-local-mcp-api',
    configureServer(server) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = new URL(req.url || '/', 'http://localhost')
        const path = url.pathname
        const resource = path === '/.well-known/oauth-protected-resource' || path === '/.well-known/oauth-protected-resource/api/mcp'
        const discovery = resource || path === '/.well-known/oauth-authorization-server'
        const oauth = /^\/api\/oauth\/(discovery|authorize|register|token|consent)$/.test(path)
        if (!discovery && !oauth && path !== '/api/mcp' && path !== '/api/mcp-access') return next()
        type ApiResponse = ServerResponse & {
          status: (code: number) => ApiResponse
          json: (body: unknown) => void
          redirect: (code: number, location: string) => void
        }
        const response = res as ApiResponse
        response.status = code => { response.statusCode = code; return response }
        response.json = body => {
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.end(JSON.stringify(body))
        }
        response.redirect = (code, location) => {
          response.statusCode = code; response.setHeader('Location', location); response.end()
        }
        try {
          const chunks: Buffer[] = []
          let size = 0
          for await (const chunk of req) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
            size += buffer.length
            if (size > 32768) { response.status(413).json({error:'Request too large.'}); return }
            chunks.push(buffer)
          }
          const raw = Buffer.concat(chunks).toString('utf8')
          let body: unknown = undefined
          if (raw) {
            try {
              body = String(req.headers['content-type'] || '').includes('application/x-www-form-urlencoded')
                ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw)
            } catch { response.status(400).json({error:'Invalid JSON.'}); return }
          }
          const query: Record<string,string> = Object.fromEntries(url.searchParams)
          if (discovery) { query.action = 'discovery'; if (resource) query.kind = 'resource' }
          else if (oauth) query.action = path.split('/').pop() || ''
          Object.assign(req, {body, query})
          const module = await server.ssrLoadModule(discovery || oauth ? '/api/oauth/[action].ts' : path === '/api/mcp' ? '/api/mcp.ts' : '/api/mcp-access.ts')
          await module.default(req, response)
        } catch {
          if (!res.headersSent) response.status(503).json({error:'Local API unavailable.'})
          else res.end()
        }
      })
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','UNIFLOW_MCP_ENABLED','UNIFLOW_MCP_ALLOWED_ORIGINS','UNIFLOW_OAUTH_ISSUER']) {
    if (!process.env[key] && env[key]) process.env[key] = env[key]
  }
  return { plugins: [react(), localMcpApi()] }
})
