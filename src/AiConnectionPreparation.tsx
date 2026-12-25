import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Check, Copy, Plug, Trash2 } from 'lucide-react'
import { supabase } from './supabase'
import './ai-connections.css'

type Scope = 'workspace:read' | 'workspace:propose'
type Connection = {
  id: string
  label: string
  token_prefix: string
  scopes: Scope[]
  created_at: string
  expires_at: string
  last_used_at: string | null
  revoked_at: string | null
}

async function connectionRequest(method: 'GET' | 'POST' | 'DELETE', body?: unknown) {
  if (!supabase) throw new Error('Supabase ist noch nicht verbunden.')
  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Bitte melde dich erneut an.')
  const response = await fetch('/api/mcp-access', {
    method,
    headers: {
      Authorization: 'Bearer ' + data.session.access_token,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: 'no-store'
  })
  if (!response.ok) {
    if (response.status === 401) throw new Error('Bitte melde dich erneut an.')
    if (response.status === 404 || response.status === 503)
      throw new Error('Die KI-Verwaltung ist noch nicht eingerichtet. Prüfe das Server-Deployment und die Supabase-Migration.')
    throw new Error('Die Verbindung konnte nicht verwaltet werden (HTTP ' + response.status + ').')
  }
  return response.json() as Promise<Record<string, unknown>>
}

const dateLabel = (date: string) => new Date(date).toLocaleDateString('de-DE')

export default function AiConnectionPreparation() {
  const [connections, setConnections] = useState<Connection[]>([])
  const [label, setLabel] = useState('')
  const [days, setDays] = useState(30)
  const [propose, setPropose] = useState(false)
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState('')
  const [revokeId, setRevokeId] = useState('')
  const endpoint = new URL('/api/mcp', window.location.origin).href

  const reload = useCallback(async () => {
    const result = await connectionRequest('GET')
    setConnections(Array.isArray(result.connections) ? result.connections as Connection[] : [])
  }, [])

  useEffect(() => {
    let active = true
    void connectionRequest('GET').then(result => {
      if (active) setConnections(Array.isArray(result.connections) ? result.connections as Connection[] : [])
    }).catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : 'Verbindungen konnten nicht geladen werden.')
    })
    return () => { active = false }
  }, [])

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !label.trim()) return
    setBusy(true); setError(''); setSecret(''); setCopied('')
    try {
      const result = await connectionRequest('POST', {
        label: label.trim(),
        scopes: propose ? ['workspace:read', 'workspace:propose'] : ['workspace:read'],
        expiresInDays: days
      })
      if (typeof result.token !== 'string') throw new Error('Der Server hat keinen Zugriffsschlüssel zurückgegeben.')
      setSecret(result.token)
      setLabel('')
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Verbindung konnte nicht erstellt werden.')
    } finally { setBusy(false) }
  }

  async function revoke(id: string) {
    if (busy) return
    setBusy(true); setError('')
    try {
      await connectionRequest('DELETE', { id })
      setRevokeId(''); setSecret(''); setCopied('')
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Zugriff konnte nicht widerrufen werden.')
    } finally { setBusy(false) }
  }

  async function copy(value: string, name: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(name); setError('')
    } catch { setError('Kopieren ist hier nicht möglich. Bitte markiere den Text manuell.') }
  }

  return <section className="settings-section ai-connections">
    <h2><Plug size={18}/> Deine KI verbinden</h2>
    <p className="quiet-copy">Erstelle einen eigenen Zugriffsschlüssel für einen kompatiblen MCP-Client mit Bearer-Authentifizierung. Clients mit OAuth-Anmeldung werden derzeit nicht unterstützt.</p>
    <label>Schnittstellenadresse
      <input data-ui="field-1" readOnly value={endpoint} onFocus={event => event.currentTarget.select()}/>
    </label>
    <button data-ui="button-8" type="button" onClick={() => void copy(endpoint, 'endpoint')}>
      {copied === 'endpoint' ? <Check size={16}/> : <Copy size={16}/>} Adresse kopieren
    </button>
    <form onSubmit={event => void create(event)}>
      <h3>Verbindung erstellen</h3>
      <label>Name der Verbindung
        <input data-ui="field-1" value={label} maxLength={80} required placeholder="z. B. Mein KI-Client" onChange={event => setLabel(event.target.value)}/>
      </label>
      <label>Gültigkeit in Tagen
        <input data-ui="field-1" type="number" min={1} max={90} required value={days} onChange={event => setDays(Number(event.target.value))}/>
      </label>
      <label className="ai-scope"><input type="checkbox" checked={propose} onChange={event => setPropose(event.target.checked)}/> Auch unspeicherte Eintragsentwürfe erlauben</label>
      <p className="quiet-copy">Leserechte für Module, Semester und Termine sind enthalten. Private Notizen und Noten werden nicht übertragen. Entwürfe werden nicht gespeichert.</p>
      <button data-ui="button-1" type="submit" disabled={busy || !label.trim()}>Schlüssel erstellen</button>
    </form>
    {secret && <div className="ai-secret" role="status">
      <strong>Schlüssel jetzt kopieren</strong>
      <p className="quiet-copy">Er wird nur einmal angezeigt. Hinterlege ihn im Client als Bearer-Schlüssel und teile ihn nicht öffentlich.</p>
      <input data-ui="field-1" readOnly value={secret} onFocus={event => event.currentTarget.select()}/>
      <button data-ui="button-8" type="button" onClick={() => void copy(secret, 'secret')}>
        {copied === 'secret' ? <Check size={16}/> : <Copy size={16}/>} Schlüssel kopieren
      </button>
      <button data-ui="button-2" type="button" onClick={() => { setSecret(''); setCopied('') }}>Ausblenden</button>
    </div>}
    <h3>Deine Verbindungen</h3>
    {connections.length === 0 && <p className="quiet-copy">Keine Verbindungen vorhanden.</p>}
    {connections.map(item => <div className="ai-connection-row" key={item.id}>
      <strong>{item.label}</strong>
      <small>{item.revoked_at ? 'Widerrufen' : new Date(item.expires_at).getTime() <= Date.now() ? 'Abgelaufen' : 'Gültig bis ' + dateLabel(item.expires_at)} · {item.scopes.includes('workspace:propose') ? 'Lesen und Entwürfe' : 'Lesen'}</small>
      {!item.revoked_at && (revokeId === item.id
        ? <div><p>Zugriff für diese Verbindung widerrufen?</p>
          <button data-ui="button-2" type="button" disabled={busy} onClick={() => void revoke(item.id)}>Widerrufen</button>
          <button data-ui="button-2" type="button" onClick={() => setRevokeId('')}>Abbrechen</button></div>
        : <button data-ui="button-2" type="button" disabled={busy} onClick={() => setRevokeId(item.id)}><Trash2 size={16}/> Zugriff widerrufen</button>)}
    </div>)}
    {error && <p className="auth-error" role="alert">{error}</p>}
  </section>
}
