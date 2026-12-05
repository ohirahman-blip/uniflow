import {ChevronLeft,ChevronRight,ChevronUp} from 'lucide-react'
import {calendarMonthDates} from './calendar-month'
import {formatDate,today} from './model'

export default function CalendarMonthStrip({month,selected,onPrevious,onNext,onClose,onSelect}:{month:string;selected:string;onPrevious:()=>void;onNext:()=>void;onClose:()=>void;onSelect:(date:string)=>void}){
  return <section className="calendar-month-strip" aria-label="Monat auswählen">
    <header><button data-ui="button-7" type="button" aria-label="Vorheriger Monat" onClick={onPrevious}><ChevronLeft size={18}/></button><strong>{formatDate(month.slice(0,7)+'-01',{month:'long',year:'numeric'})}</strong><button data-ui="button-7" type="button" aria-label="Nächster Monat" onClick={onNext}><ChevronRight size={18}/></button><button data-ui="button-7" type="button" aria-label="Monatsleiste einklappen" onClick={onClose}><ChevronUp size={18}/></button></header>
    <div className="calendar-month-strip-grid">{['Mo','Di','Mi','Do','Fr','Sa','So'].map(day=><span key={day}>{day}</span>)}{calendarMonthDates(month).map(date=><button data-ui="select-6" type="button" key={date} className={date.slice(0,7)===month.slice(0,7)?'':'other-month'} aria-label={formatDate(date,{weekday:'long',day:'numeric',month:'long'})} aria-current={date===today()?'date':undefined} aria-pressed={date===selected} onClick={()=>onSelect(date)}>{Number(date.slice(-2))}</button>)}</div>
  </section>
}
