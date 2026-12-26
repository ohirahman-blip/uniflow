import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { mcpDatabase, tokenHash, MCP_SCOPES } from '../../server/mcp/access.js'

const issuer = (process.env.UNIFLOW_OAUTH_ISSUER || 'https://uniflow-jet.vercel.app').replace(/\/$/, '')
const resource = issuer + '/api/mcp'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const random = () => randomBytes(32).toString('base64url')
const equalHash = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}
const validRedirect = (value: unknown) => {
  if (typeof value !== 'string' || value.length > 2000) return false
  try {
    const u = new URL(value)
    return !u.username && !u.password && !u.hash &&
      (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)))
  } catch { return false }
}
const readBody = (req: VercelRequest): Record<string, unknown> => {
  if (typeof req.body === 'string') {
    if (String(req.headers['content-type'] || '').includes('application/x-www-form-urlencoded'))
      return Object.fromEntries(new URLSearchParams(req.body))
    return JSON.parse(req.body)
  }
  return req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}
}
const fail = (res: VercelResponse, status: number, error: string) => res.status(status).json({error})
const clientId = (v: unknown) => typeof v === 'string' && uuid.test(v) ? v : ''
async function rate(req: VercelRequest, action: string) {
  // Vercel supplies the client IP in its forwarded header. Store only a hash.
  const ip = String(req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim()
  const {data,error} = await mcpDatabase().rpc('uniflow_oauth_rate',{p_bucket:tokenHash(action + ':' + ip)})
  if (error) throw error
  return data === true
}
function redirectResult(uri: string, state: string | null, values: Record<string,string>) {
  const url = new URL(uri)
  for (const [k,v] of Object.entries(values)) url.searchParams.set(k,v)
  if (state !== null) url.searchParams.set('state',state)
  url.searchParams.set('iss',issuer)
  return url.href
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  const action = Array.isArray(req.query.action) ? '' : req.query.action
  if (['discovery','register','token'].includes(String(action))) {
    res.setHeader('Access-Control-Allow-Origin','*')
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization')
    if (req.method === 'OPTIONS') return res.status(204).end()
  }
  if (action === 'discovery' && req.method === 'GET') {
    if (req.query.kind === 'resource') return res.json({
      resource, authorization_servers:[issuer], scopes_supported:[...MCP_SCOPES],
      bearer_methods_supported:['header'], resource_name:'UniFlow'
    })
    return res.json({
      issuer, authorization_endpoint:issuer + '/api/oauth/authorize',
      token_endpoint:issuer + '/api/oauth/token', registration_endpoint:issuer + '/api/oauth/register',
      response_types_supported:['code'], grant_types_supported:['authorization_code','refresh_token'],
      code_challenge_methods_supported:['S256'], token_endpoint_auth_methods_supported:['none','client_secret_post','client_secret_basic'],
      scopes_supported:[...MCP_SCOPES], authorization_response_iss_parameter_supported:true
    })
  }
  try {
    if (action === 'register' && req.method === 'POST') {
      if (!await rate(req,'register')) return fail(res,429,'rate_limit_exceeded')
      const body = readBody(req), uris = body.redirect_uris
      const method = body.token_endpoint_auth_method || 'client_secret_basic'
      if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(validRedirect) ||
        !['none','client_secret_post','client_secret_basic'].includes(String(method)) ||
        (body.response_types !== undefined && (!Array.isArray(body.response_types) || body.response_types.some(x=>x !== 'code'))) ||
        (body.grant_types !== undefined && (!Array.isArray(body.grant_types) || body.grant_types.some(x=>!['authorization_code','refresh_token'].includes(String(x)))))) return fail(res,400,'invalid_client_metadata')
      const name = typeof body.client_name === 'string' ? body.client_name.trim().slice(0,80) : ''
      const secret = method === 'none' ? '' : random()
      const {data,error} = await mcpDatabase().from('uniflow_oauth_clients').insert({
        name:name || 'KI-Client', redirect_uris:[...new Set(uris)], auth_method:method,
        secret_hash:secret ? tokenHash(secret) : null
      }).select('id').single()
      if (error || !data) throw error || new Error('registration')
      return res.status(201).json({
        client_id:data.id, ...(secret ? {client_secret:secret,client_secret_expires_at:0} : {}),
        client_name:name || 'KI-Client', redirect_uris:uris, token_endpoint_auth_method:method,
        grant_types:['authorization_code','refresh_token'], response_types:['code']
      })
    }
    if (action === 'authorize' && req.method === 'GET') {
      if (!await rate(req,'authorize')) return fail(res,429,'rate_limit_exceeded')
      const q = req.query, id = clientId(q.client_id)
      const redirect = typeof q.redirect_uri === 'string' ? q.redirect_uri : ''
      const challenge = typeof q.code_challenge === 'string' ? q.code_challenge : ''
      const scopes = typeof q.scope === 'string' && q.scope.trim() ? [...new Set(q.scope.trim().split(/\s+/))] : ['workspace:read','workspace:write']
      if (!id || !validRedirect(redirect) || q.response_type !== 'code' || q.code_challenge_method !== 'S256' ||
        !/^[A-Za-z0-9_-]{43}$/.test(challenge) || (q.resource !== undefined && q.resource !== resource) ||
        (scopes.includes('workspace:write') && !scopes.includes('workspace:read')) || scopes.some(s=>!MCP_SCOPES.includes(s as typeof MCP_SCOPES[number])) ||
        (q.state !== undefined && (typeof q.state !== 'string' || q.state.length > 2048))) return fail(res,400,'invalid_request')
      const db = mcpDatabase()
      const {data:client,error:ce} = await db.from('uniflow_oauth_clients').select('redirect_uris').eq('id',id).maybeSingle()
      if (ce) throw ce
      if (!client || !client.redirect_uris.includes(redirect)) return fail(res,400,'invalid_client')
      const {data,error} = await db.from('uniflow_oauth_requests').insert({
        client_id:id, redirect_uri:redirect, state:q.state || null, challenge, resource, scopes
      }).select('id').single()
      if (error || !data) throw error || new Error('request')
      return res.redirect(302, issuer + '/?oauth_request=' + encodeURIComponent(data.id))
    }
    if (action === 'consent' && req.method === 'POST') {
      if (req.headers.origin && req.headers.origin !== issuer) return fail(res,403,'invalid_origin')
      const token = typeof req.headers.authorization === 'string' ? req.headers.authorization.replace(/^Bearer\s+/i,'') : ''
      if (!token) return fail(res,401,'login_required')
      const db = mcpDatabase()
      const {data:auth,error:authError} = await db.auth.getUser(token)
      if (authError || !auth.user) return fail(res,401,'login_required')
      const body = readBody(req), id = clientId(body.id)
      if (!id) return fail(res,400,'invalid_request')
      const {data:request,error} = await db.from('uniflow_oauth_requests')
        .select('*,uniflow_oauth_clients(name)').eq('id',id).gt('expires_at',new Date().toISOString()).is('consumed_at',null).is('code_hash',null).maybeSingle()
      if (error) throw error
      if (!request) return fail(res,400,'expired_request')
      if (body.decision === 'details') return res.json({
        name:request.uniflow_oauth_clients.name, redirectHost:new URL(request.redirect_uri).host, scopes:request.scopes
      })
      if (body.decision !== 'approve' && body.decision !== 'deny') return fail(res,400,'invalid_request')
      const code = random()
      const changes = body.decision === 'approve'
        ? {extended_access:body.extended===true && body.allowWrite===true && request.scopes.includes('workspace:write'),scopes:request.scopes.filter((scope:string)=>scope!=='workspace:write'||body.allowWrite===true),code_hash:tokenHash(code),user_id:auth.user.id,code_expires_at:new Date(Date.now()+300000).toISOString()}
        : {consumed_at:new Date().toISOString()}
      const {data:updated,error:updateError} = await db.from('uniflow_oauth_requests').update(changes)
        .eq('id',id).is('consumed_at',null).is('code_hash',null).gt('expires_at',new Date().toISOString()).select('id').maybeSingle()
      if (updateError) throw updateError
      if (!updated) return fail(res,400,'expired_request')
      return res.json({redirect:redirectResult(request.redirect_uri,request.state,
        body.decision === 'approve' ? {code} : {error:'access_denied'})})
    }
    if (action === 'token' && req.method === 'POST') {
      if (!await rate(req,'token')) return fail(res,429,'rate_limit_exceeded')
      const body = readBody(req)
      let id = clientId(body.client_id), secret = typeof body.client_secret === 'string' ? body.client_secret : ''
      let method = secret ? 'client_secret_post' : 'none'
      const header = req.headers.authorization
      if (typeof header === 'string' && /^Basic /i.test(header)) {
        const decoded = Buffer.from(header.slice(6),'base64').toString('utf8')
        const colon = decoded.indexOf(':')
        if (colon < 0 || secret) return fail(res,401,'invalid_client')
        id = clientId(decodeURIComponent(decoded.slice(0,colon)))
        secret = decodeURIComponent(decoded.slice(colon+1)); method = 'client_secret_basic'
      }
      if (!id) return fail(res,401,'invalid_client')
      const db = mcpDatabase()
      const {data:client,error:ce} = await db.from('uniflow_oauth_clients').select('auth_method,secret_hash').eq('id',id).maybeSingle()
      if (ce) throw ce
      if (!client || client.auth_method !== method || (method !== 'none' && (!client.secret_hash || !equalHash(tokenHash(secret),client.secret_hash)))) return fail(res,401,'invalid_client')
      const grant = String(body.grant_type || '')
      if (!['authorization_code','refresh_token'].includes(grant)) return fail(res,400,'unsupported_grant_type')
      if (body.resource !== undefined && body.resource !== resource) return fail(res,400,'invalid_target')
      const verifier = typeof body.code_verifier === 'string' ? body.code_verifier : ''
      if (grant === 'authorization_code' && !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return fail(res,400,'invalid_grant')
      const credential = grant === 'authorization_code' ? body.code : body.refresh_token
      if (typeof credential !== 'string' || credential.length > 256 || !credential) return fail(res,400,'invalid_grant')
      const access = 'uf_mcp_' + random(), refresh = 'uf_ref_' + random()
      const challenge = createHash('sha256').update(verifier).digest('base64url')
      const {data:scope,error} = await db.rpc('uniflow_oauth_exchange',{
        p_grant:grant,p_credential_hash:tokenHash(credential),p_client:id,
        p_redirect:typeof body.redirect_uri === 'string' ? body.redirect_uri : '',
        p_challenge:challenge,p_resource:resource,p_access_hash:tokenHash(access),
        p_prefix:access.slice(0,15),p_refresh_hash:tokenHash(refresh)
      })
      if (error) throw error
      if (!scope) return fail(res,400,'invalid_grant')
      return res.json({access_token:access,token_type:'Bearer',expires_in:3600,refresh_token:refresh,scope})
    }
    return fail(res,405,'method_not_allowed')
  } catch { return fail(res,503,'server_error') }
}
