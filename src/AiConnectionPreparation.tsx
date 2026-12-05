import {useState} from 'react'
import {Check,ChevronDown,Copy,Plug} from 'lucide-react'

/** Setup information only. Never asks for provider keys or claims an active connection. */
export default function AiConnectionPreparation(){
  const [open,setOpen]=useState(false),[copied,setCopied]=useState(false),[error,setError]=useState('')
  const endpoint=new URL('/api/mcp',window.location.origin).href
  return <section className="settings-section ai-connection-preparation"><h2>Deine KI verbinden</h2><p className="quiet-copy">ChatGPT, dot oder einen anderen Chatbot mit UniFlow verbinden. Die Schnittstelle ist vorbereitet und noch nicht freigeschaltet.</p><button data-ui="settings-destination" type="button" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><Plug size={20}/><span><strong>Einrichtung vorbereiten</strong><small>Noch keine Verbindung aktiv</small></span><ChevronDown size={17}/></button>{open&&<div className="ai-connection-details"><label>Schnittstellenadresse<input data-ui="field-1" readOnly value={endpoint} onFocus={event=>event.currentTarget.select()}/></label><button data-ui="button-8" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(endpoint);setCopied(true);setError('')}catch{setError('Bitte die Adresse im Feld markieren und kopieren.')}}}>{copied?<Check size={16}/>:<Copy size={16}/>}Adresse kopieren</button><p className="quiet-copy">Zur Freischaltung fehlen die Datenbankeinrichtung, die Server-Konfiguration und ein passendes Anmeldeverfahren für deinen Chatbot. Änderungen an deinem Kalender über die KI sind noch nicht aktiviert.</p>{error&&<p role="status">{error}</p>}</div>}</section>
}
