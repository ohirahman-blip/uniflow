import { useEffect, useState, type FormEvent } from 'react'
import { supabase, sendEmailCode, verifyEmailCode } from './supabase'
import './oauth-consent.css'

type Details = { name: string; redirectHost: string; scopes: string[] }
export default function OAuthConsent() {
  const id = new URLSearchParams(window.location.search).get('oauth_request') || ''
  const [signedIn,setSignedIn] = useState(false)
  const [ready,setReady] = useState(false)
  const [email,setEmail] = useState('')
  const [code,setCode] = useState('')
  const [sent,setSent] = useState(false)
  const [details,setDetails] = useState<Details|null>(null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')

  useEffect(() => {
    if (!supabase) { setReady(true); setError('Supabase ist nicht eingerichtet.'); return }
    let active = true
    void supabase.auth.getSession().then(({data}) => {
      if (active) { setSignedIn(!!data.session); setReady(true) }
    })
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) { setSignedIn(!!session); setReady(true) }
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  async function consent(decision: 'details'|'approve'|'deny', allowWrite=false) {
    if (!supabase) throw new Error('Supabase ist nicht eingerichtet.')
    const {data} = await supabase.auth.getSession()
    if (!data.session) throw new Error('Bitte melde dich erneut an.')
    const response = await fetch('/api/oauth/consent', {
      method:'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},
      body:JSON.stringify({id,decision,allowWrite,extended:allowWrite}), cache:'no-store'
    })
    if (!response.ok) throw new Error('Die Anfrage ist abgelaufen oder konnte nicht geladen werden. Starte die Verbindung im KI-Client erneut.')
    return response.json() as Promise<Record<string,unknown>>
  }

  useEffect(() => {
    if (!signedIn) return
    let active = true
    void consent('details').then(data => {
      if (active) setDetails(data as Details)
    }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Anfrage konnte nicht geladen werden.') })
    return () => { active = false }
  }, [signedIn, id])

  async function login(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      if (sent) { await verifyEmailCode(email,code); setSignedIn(true) }
      else { await sendEmailCode(email); setSent(true) }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Anmeldung fehlgeschlagen.') }
    finally { setBusy(false) }
  }
  async function decide(decision: 'approve'|'deny', allowWrite=false) {
    if (busy) return
    setBusy(true); setError('')
    try {
      const result = await consent(decision,allowWrite)
      if (typeof result.redirect !== 'string') throw new Error('Weiterleitung fehlt.')
      window.location.assign(result.redirect)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Freigabe fehlgeschlagen.'); setBusy(false) }
  }
  return <main className="oauth-page"><section className="oauth-card">
    <h1>UniFlow verbinden</h1>
    {!ready && <p>Wird geladen …</p>}
    {ready && !signedIn && supabase && <form onSubmit={event => void login(event)}>
      <p>Melde dich mit deinem UniFlow-Konto an, um die Anfrage anzusehen.</p>
      <label>E-Mail<input type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} disabled={sent}/></label>
      {sent && <label>Anmeldecode<input required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value)}/></label>}
      <button disabled={busy} type="submit">{sent ? 'Anmelden' : 'Code senden'}</button>
      {sent && <button type="button" disabled={busy} onClick={() => {setSent(false);setCode('')}}>E-Mail ändern</button>}
    </form>}
    {signedIn && details && <>
      <p><strong>{details.name}</strong> möchte auf deine UniFlow-Daten zugreifen.</p>
      <p>Weiterleitung an {details.redirectHost}</p>
      <p>Lesen umfasst Module, Semester, Ziele, Stundenplan, Aufgaben, Prüfungen, Lernplan und Lernsessions.</p>
      {details.scopes.includes('workspace:propose') && <p>Entwürfe können ohne Speichern geprüft werden.</p>}
      {details.scopes.includes('workspace:write') ? <>
        <p><strong>Lesen und Bearbeiten</strong> umfasst zusätzlich Noten, Notizen, Online-Links, Studiengänge, Anwesenheit, Lernfortschritt und Punkte. Die KI darf Daten erstellen, ändern und löschen, Modulbilder ersetzen und den Timer steuern.</p>
        <button disabled={busy} onClick={() => void decide('approve',true)}>Lesen und Bearbeiten erlauben</button>
      </> : <p>Diese Anfrage enthält keine Bearbeitungsrechte. Für Änderungen muss der KI-Client beim Verbinden auch workspace:write anfordern.</p>}
      <button disabled={busy} onClick={() => void decide('approve')}>{details.scopes.includes('workspace:propose')?'Lesen und Entwürfe erlauben':details.scopes.includes('workspace:read')?'Nur Lesen erlauben':'Entwürfe erlauben'}</button>
      <button disabled={busy} onClick={() => void decide('deny')}>Ablehnen</button>
    </>}
    {signedIn && !details && !error && <p>Anfrage wird geladen …</p>}
    {error && <p role="alert">{error}</p>}
    <a href="/">Zurück zu UniFlow</a>
  </section></main>
}
