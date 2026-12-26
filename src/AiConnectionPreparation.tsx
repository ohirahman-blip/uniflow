import { useEffect, useState } from 'react'
import { Check, Copy, Plug } from 'lucide-react'
import { supabase } from './supabase'
import './ai-connections.css'

type Connection = { id:string; label:string; scopes:string[]; extended_access?:boolean; revoked_at:string|null }
async function request(method:'GET'|'DELETE', id?:string) {
  if (!supabase) throw new Error('Supabase ist noch nicht verbunden.')
  const {data} = await supabase.auth.getSession()
  if (!data.session) throw new Error('Bitte melde dich erneut an.')
  const response = await fetch('/api/mcp-access', {
    method, headers:{Authorization:'Bearer '+data.session.access_token,...(id ? {'Content-Type':'application/json'} : {})},
    ...(id ? {body:JSON.stringify({id})} : {}), cache:'no-store'
  })
  if (!response.ok) throw new Error('Verbindungen konnten nicht geladen oder geändert werden.')
  return response.json() as Promise<{connections?:Connection[]}>
}
export default function AiConnectionPreparation() {
  const [connections,setConnections] = useState<Connection[]>([])
  const [copied,setCopied] = useState(false)
  const [error,setError] = useState('')
  const [confirm,setConfirm] = useState('')
  const [busy,setBusy] = useState(false)
  const endpoint = new URL('/api/mcp',window.location.origin).href
  useEffect(() => {
    let active = true
    void request('GET').then(data => {if (active) setConnections(data.connections || [])})
      .catch(cause => {if (active) setError(cause.message)})
    return () => {active = false}
  }, [])
  async function copy() {
    try {await navigator.clipboard.writeText(endpoint);setCopied(true);setError('')}
    catch {setError('Bitte markiere die Adresse und kopiere sie manuell.')}
  }
  async function revoke(id:string) {
    setBusy(true);setError('')
    try {
      await request('DELETE',id)
      const data = await request('GET')
      setConnections(data.connections || []);setConfirm('')
    } catch (cause) {setError(cause instanceof Error ? cause.message : 'Widerruf fehlgeschlagen.')}
    finally {setBusy(false)}
  }
  return <section className="settings-section ai-connections">
    <h2><Plug size={18}/> Deine KI verbinden</h2>
    <p className="quiet-copy">Kopiere die Adresse und füge sie in ChatGPT oder Claude als benutzerdefinierten MCP-Connector hinzu. Anschließend meldest du dich bei UniFlow an und wählst für Schreibzugriff „Lesen und Bearbeiten erlauben“. Bestehende Lesezugänge dafür im KI-Client neu verbinden und die Werkzeugliste aktualisieren.</p>
    <label>MCP-Adresse<input data-ui="field-1" readOnly value={endpoint} onFocus={event => event.currentTarget.select()}/></label>
    <button data-ui="button-1" type="button" onClick={() => void copy()}>{copied ? <Check size={16}/> : <Copy size={16}/>} {copied ? 'Adresse kopiert' : 'Adresse kopieren'}</button>
    <h3>Deine Verbindungen</h3>
    {!connections.some(c=>!c.revoked_at) && <p className="quiet-copy">Keine aktiven Zugänge vorhanden.</p>}
    {connections.filter(c=>!c.revoked_at).map(c=><div className="ai-connection-row" key={c.id}>
      <div><strong>{c.label}</strong><br/><small>{c.scopes.includes('workspace:write')?(c.extended_access?'Lesen und Bearbeiten · inkl. Noten und Notizen':'Bisherige Planungsrechte · für alle Funktionen neu verbinden'):c.scopes.includes('workspace:propose')?'Entwürfe ohne Speichern':'Nur lesen'}</small></div>
      {confirm===c.id ? <div><p>Zugriff widerrufen?</p><button data-ui="button-2" disabled={busy} onClick={()=>void revoke(c.id)}>Widerrufen</button><button data-ui="button-2" onClick={()=>setConfirm('')}>Abbrechen</button></div>
        : <button data-ui="button-2" onClick={()=>setConfirm(c.id)}>Zugriff widerrufen</button>}
    </div>)}
    {error && <p role="alert" className="auth-error">{error}</p>}
  </section>
}
