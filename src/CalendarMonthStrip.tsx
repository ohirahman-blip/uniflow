import type {CSSProperties} from 'react'
import {CalendarDays} from 'lucide-react'
import {calendarMonthDates} from './calendar-month'
import {addDays,formatDate,fromDate,today,weekStart,type Assessment,type CalendarView} from './model'

/** One date grid: the selected week reveals its surrounding weeks in place. */
export default function CalendarMonthStrip({month,selected,expanded,mode,assessments,onToggle,onSelect,onAssessments}:{month:string;selected:string;expanded:boolean;mode:CalendarView;assessments:Assessment[];onToggle:()=>void;onSelect:(date:string)=>void;onAssessments:(date:string)=>void}){
  const first=month.slice(0,7)+'-01',start=fromDate(first)
  const days=new Date(start.getFullYear(),start.getMonth()+1,0).getDate()
  const rows=Math.ceil((((start.getDay()+6)%7)+days)/7)
  const dates=calendarMonthDates(month).slice(0,rows*7)
  const row=Math.max(0,Math.floor(dates.indexOf(weekStart(selected))/7))
  return <section className={'calendar-inline-weeks'+(expanded?' is-expanded':'')} style={{'--calendar-week-row':row,'--calendar-month-rows':rows} as CSSProperties} aria-label={expanded?'Monatsauswahl':'Wochenauswahl'}>
    <button data-ui="week-month" type="button" className="calendar-inline-month" aria-expanded={expanded} aria-controls="calendar-inline-dates" onClick={onToggle}><strong>{formatDate(first,{month:'short'})}</strong><span>{formatDate(first,{year:'2-digit'})}</span></button>
    <div className="calendar-inline-labels" aria-hidden="true">{['Mo','Di','Mi','Do','Fr','Sa','So'].map(day=><span key={day}>{day}</span>)}</div>
    <div className="calendar-inline-clip" id="calendar-inline-dates"><div className="calendar-inline-grid">{dates.map((date,index)=>{
      const visible=expanded||Math.floor(index/7)===row
      const entries=assessments.filter(item=>item.date===date)
      const pressed=mode!=='week'&&(date===selected||(mode==='two'&&date===addDays(selected,1)))
      return <div key={date} className={'calendar-inline-day'+(date.slice(0,7)!==first.slice(0,7)?' is-other-month':'')} aria-hidden={!visible} inert={!visible}>
        <button data-ui="select-6" type="button" aria-label={formatDate(date,{weekday:'long',day:'numeric',month:'long'})} aria-current={date===today()?'date':undefined} aria-pressed={pressed} onClick={()=>onSelect(date)}>{Number(date.slice(-2))}</button>
        {entries.length>0&&<button data-ui="week-marker" type="button" aria-label={`${entries.length} Prüfungen oder Abgaben am ${formatDate(date,{day:'numeric',month:'long'})}`} onClick={()=>onAssessments(date)}><CalendarDays size={10}/></button>}
      </div>
    })}</div></div>
  </section>
}
