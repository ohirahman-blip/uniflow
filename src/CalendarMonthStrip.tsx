import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react'
import {CalendarDays} from 'lucide-react'
import {calendarMonthDates} from './calendar-month'
import {addDays,formatDate,fromDate,today,weekStart,type Assessment,type CalendarView} from './model'

/** One date grid: the selected week reveals its surrounding weeks in place. */
export default function CalendarMonthStrip({month,selected,expanded,mode,assessments,onToggle,onSelect,onAssessments}:{month:string;selected:string;expanded:boolean;mode:CalendarView;assessments:Assessment[];onToggle:()=>void;onSelect:(date:string)=>void;onAssessments:(date:string)=>void}){
  const previous=useRef(selected),timer=useRef(0)
  const [slide,setSlide]=useState<{selected:string;direction:'next'|'previous'}|null>(null)
  useLayoutEffect(()=>{
    const old=previous.current;previous.current=selected
    clearTimeout(timer.current)
    if(expanded){setSlide(null);return}
    if(weekStart(old)!==weekStart(selected)){
      setSlide({selected:old,direction:selected>old?'next':'previous'})
      timer.current=window.setTimeout(()=>setSlide(null),360)
    }else setSlide(null)
  },[selected,expanded])
  useEffect(()=>()=>clearTimeout(timer.current),[])
  const first=month.slice(0,7)+'-01',start=fromDate(first)
  const days=new Date(start.getFullYear(),start.getMonth()+1,0).getDate()
  const rows=Math.ceil((((start.getDay()+6)%7)+days)/7)
  const dates=calendarMonthDates(month).slice(0,rows*7)
  const row=Math.max(0,Math.floor(dates.indexOf(weekStart(selected))/7))
  return <section className={'calendar-inline-weeks'+(expanded?' is-expanded':'')} style={{'--calendar-week-row':row,'--calendar-month-rows':rows} as CSSProperties} aria-label={expanded?'Monatsauswahl':'Wochenauswahl'}>
    <button data-ui="week-month" type="button" className="calendar-inline-month" aria-expanded={expanded} aria-controls="calendar-inline-dates" onClick={onToggle}><strong>{formatDate(first,{month:'short'})}</strong><span>{formatDate(first,{year:'2-digit'})}</span></button>
    <div className="calendar-inline-labels" aria-hidden="true">{['Mo','Di','Mi','Do','Fr','Sa','So'].map(day=><span key={day}>{day}</span>)}</div>
    <div className="calendar-inline-clip" id="calendar-inline-dates">
    {!expanded&&slide&&<div className={'calendar-inline-outgoing slide-'+slide.direction} aria-hidden="true">{Array.from({length:7},(_,i)=>{const date=addDays(weekStart(slide.selected),i);return <span key={date} className={(date===today()?'is-today ':'')+(mode!=='week'&&(date===slide.selected||(mode==='two'&&date===addDays(slide.selected,1)))?'is-selected':'')}>{Number(date.slice(-2))}</span>})}</div>}
    <div key={weekStart(selected)} className={'calendar-inline-current'+(!expanded&&slide?' slide-'+slide.direction:'')}><div className="calendar-inline-grid">{dates.map((date,index)=>{
      const visible=expanded||Math.floor(index/7)===row
      const entries=assessments.filter(item=>item.date===date)
      const pressed=mode!=='week'&&(date===selected||(mode==='two'&&date===addDays(selected,1)))
      return <div key={date} className={'calendar-inline-day'+(date.slice(0,7)!==first.slice(0,7)?' is-other-month':'')} aria-hidden={!visible} inert={!visible}>
        <button data-ui="select-6" type="button" aria-label={formatDate(date,{weekday:'long',day:'numeric',month:'long'})} aria-current={date===today()?'date':undefined} aria-pressed={pressed} onClick={()=>onSelect(date)}>{Number(date.slice(-2))}</button>
        {entries.length>0&&<button data-ui="week-marker" type="button" aria-label={`${entries.length} Prüfungen oder Abgaben am ${formatDate(date,{day:'numeric',month:'long'})}`} onClick={()=>onAssessments(date)}><CalendarDays size={10}/></button>}
      </div>
    })}</div></div></div>
  </section>
}
