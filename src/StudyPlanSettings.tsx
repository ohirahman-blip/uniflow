import {useState} from 'react'
import {X} from 'lucide-react'
import {formatDate,today} from './model'
import UniflowPicker from './UniflowPicker'
import type {StudySchedulePreferences} from './adaptive-study-plan'
const clock=(value:number)=>String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0')
export default function StudyPlanSettings({preferences,onChange}:{preferences:StudySchedulePreferences;onChange:(value:StudySchedulePreferences)=>void}){
  const [day,setDay]=useState('')
  return <section className="settings-section study-plan-settings">
    <h2>Lernplan</h2><div className="setting-line"><span>Automatisch planen</span><button data-ui="select-4" type="button" role="switch" aria-label="Automatischen Lernplan aktivieren" aria-checked={preferences.enabled} className={'settings-ai-toggle'+(preferences.enabled?' is-on':'')} onClick={()=>onChange({...preferences,enabled:!preferences.enabled})}><span/></button></div>
    <p className="quiet-copy">Vollständige Lernblöcke und Wiederholungen werden frühzeitig auf deine Lerntage verteilt. Automatische Uhrzeiten sind Vorschläge. Feste Blöcke bleiben im Kalender.</p>
    {preferences.enabled&&<>
      <label>Maximale Lernzeit pro Tag in Minuten (optional)<input type="number" min={0} max={1440} placeholder="Unbegrenzt" value={preferences.maxMinutesPerDay||''} onChange={event=>onChange({...preferences,maxMinutesPerDay:Math.min(1440,Math.max(0,Math.floor(Number(event.target.value))))})}/></label>
      <fieldset><legend>Lerntage</legend><div className="study-plan-weekdays">{['Mo','Di','Mi','Do','Fr','Sa','So'].map((label,index)=><button data-ui="select-1" key={label} type="button" aria-pressed={preferences.weekdays.includes(index)} onClick={()=>onChange({...preferences,weekdays:preferences.weekdays.includes(index)?preferences.weekdays.filter(day=>day!==index):[...preferences.weekdays,index].sort()})}>{label}</button>)}</div></fieldset>
      {!preferences.weekdays.length&&<p className="study-plan-warning">Bitte mindestens einen Lerntag auswählen.</p>}
      <div className="study-plan-time-window"><label><span>Frühestens</span><UniflowPicker kind="time" label="Früheste Lernzeit" maxMinutes={preferences.windowEndOpen?1410:Math.min(1410,1440-(preferences.windowEnd-preferences.windowStart))} value={clock(preferences.windowStart)} onChange={value=>{const [h,m]=value.split(':').map(Number),start=h*60+m;onChange({...preferences,windowStart:start,windowEnd:preferences.windowEndOpen?1440:start+(preferences.windowEnd-preferences.windowStart)})}}/></label><label><span>Spätestens · optional</span><UniflowPicker kind="time" label="Späteste Lernzeit" allowEmpty maxMinutes={1440} value={preferences.windowEndOpen?'':clock(preferences.windowEnd)} onChange={value=>{const [h,m]=value.split(':').map(Number);onChange({...preferences,windowEndOpen:!value,windowEnd:value?Math.max(preferences.windowStart+30,Math.min(1440,h*60+m)):1440})}}/></label></div>

      <p className="quiet-copy">Nur in diesem Zeitfenster werden freie Lücken berücksichtigt, mit Puffer um deine Termine.</p>
      <div className="study-plan-day-off"><label><span>Einzelnen Tag freihalten</span><UniflowPicker kind="date" label="Lernfreien Tag auswählen" min={today()} value={day} onChange={setDay}/></label><button data-ui="button-2" type="button" disabled={!day} onClick={()=>{if(day)onChange({...preferences,excludedDates:[...new Set([...preferences.excludedDates,day])].sort()});setDay('')}}>Freihalten</button></div>
      <div className="study-plan-days-off">{preferences.excludedDates.filter(date=>date>=today()).map(date=><button data-ui="button-6" type="button" key={date} onClick={()=>onChange({...preferences,excludedDates:preferences.excludedDates.filter(day=>day!==date)})} aria-label={formatDate(date)+' wieder als Lerntag freigeben'}>{formatDate(date,{day:'numeric',month:'short'})}<X size={13}/></button>)}</div>
    </>}
  </section>
}
