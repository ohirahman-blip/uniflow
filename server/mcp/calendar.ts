import { randomUUID } from 'node:crypto'
import { addDays, candidateOccurrencesOn, chooseOffering, deleteOffering, inferOfferingCategory,
  isAssessment, linkedCandidates, moveOccurrence, occurrenceAtOrigin, offeringAlternativeId,
  setOfferingAttendance, undoSingleChoice, type AppData, type Offering, type Occurrence } from '../../src/model.js'
import { lessonKeyForOccurrence } from '../../src/learning.js'
import { attendancePoints, makeScoreEvent, understandingPoints, upsertScoreEvent } from '../../src/score.js'
import { binding, find, times, type Input } from './records.js'
import { requireInput as check } from './schema.js'

export const berlinClock=()=>{
  const now=new Date(),timeZone='Europe/Berlin'
  return {date:now.toLocaleDateString('sv-SE',{timeZone}),time:now.toLocaleTimeString('de-DE',{timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}
}
const content=(o:Offering)=>o.contentId||o.familyId||o.id
const active=(occ:Occurrence)=>!occ.cancelled&&(occ.offering.overrides?.[occ.origin]?.selected??occ.offering.selected)
const getOccurrence=(o:Offering,origin?:string)=>{
  const occ=origin&&occurrenceAtOrigin(o,origin,true,true)
  check(occ,'Use the original occurrence date (origin) returned by list_calendar.')
  return occ
}
export function eventView(o:Offering,extended=false){
  const {id,semesterId,moduleId,name,category,contentLabel,date,from,to,recurrence,endDate,room,organizer,selected,importance}=o
  return {...(extended?{onlineLink:o.onlineLink,personal:o.personal,studyBlock:o.studyBlock}:{}),id,semesterId,moduleId,name,category,contentLabel,date,from,to,recurrence,endDate,room,organizer,selected,importance,
    contentId:content(o),alternativeId:offeringAlternativeId(o),exceptionOrigins:Object.keys(o.overrides||{}),scheduleChanges:o.scheduleChanges}
}
export function calendarEvents(d:AppData,i:Input,visits:boolean,extended=false){
  const start=i.start!,end=i.end!
  check(start<=end&&Date.parse(end)-Date.parse(start)<=61*86400000,'Choose 1–62 days.')
  const events=d.offerings.filter(o=>!i.semesterId||o.semesterId===i.semesterId)
  const rows=[]
  for(let day=start,n=0;day<=end&&n<62;n++,day=addDays(day,1)){
    for(const occ of candidateOccurrencesOn(events,day,true,true)){
      const o=occ.offering
      if(i.moduleId&&o.moduleId!==i.moduleId)continue
      const override=o.overrides?.[occ.origin]
      const visit=visits?d.learningCheckins?.find(c=>c.key===lessonKeyForOccurrence(occ)):undefined
      const alternatives=linkedCandidates(events.filter(other=>other.semesterId===o.semesterId),occ)
        .map(({occ:other,kind})=>({kind,targetEventId:other.offering.id,targetOrigin:other.origin,date:other.date,from:other.from,
          to:other.endTimeUnknown?'':other.to,selected:active(other),room:other.offering.room,moduleId:other.offering.moduleId}))
      rows.push({...(extended?{onlineLink:o.onlineLink,personal:o.personal,studyBlock:o.studyBlock}:{}),kind:'event',eventId:o.id,origin:occ.origin,date:occ.date,from:occ.from,to:occ.endTimeUnknown?'':occ.to,
        moduleId:o.moduleId,semesterId:o.semesterId,title:o.contentLabel||o.name,category:o.category,room:o.room,organizer:o.organizer,
        selected:active(occ),cancelled:occ.cancelled,exception:override?.reason,scope:override?.scope,changed:occ.isOverride,
        alternatives,visit:visit?{attended:visit.attended??visit.rating!=='absent',rating:visit.understandingSelected===false||visit.rating==='absent'?null:visit.rating,date:visit.date}:undefined})
    }
  }
  return rows
}
export function saveEvent(d:AppData,i:Input){
  const old=i.id?find(d.offerings,i.id):undefined,source=i.alternativeOf?find(d.offerings,i.alternativeOf):undefined
  check(!source?.personal&&!source?.studyBlock,'Use a normal course as alternative source.')
  check(!source||!old,'Use alternativeOf only when creating a linked group.')
  check(!i.sameGroup||source,'sameGroup requires alternativeOf.')
  check(!old?.studyBlock||i.category==='Freies Lernen'&&i.recurrence==='once'&&i.moduleId===old.moduleId,'Edit a fixed block via save_study_block.')
  const personal=i.personal??old?.personal??false
  check(!old||personal===!!old.personal,'Cannot change between a personal and a module event.')
  check(!personal||(!i.moduleId&&!source&&!i.sameGroup),'Personal events are not linked to modules.')
  const {module,semester}=personal
    ? {module:{id:'',name:i.title??old?.name??'Privat'},semester:find(d.semesters,i.semesterId??old?.semesterId??d.activeSemesterId)}
    : binding(d,i,old??source)
  if(source)check(source.moduleId===module.id&&source.semesterId===semester.id,'Alternatives must share a module and semester.')
  const date=i.date??old?.date,from=i.from??old?.from,to=i.to??old?.to??''
  const title=i.title??old?.contentLabel??old?.name??source?.contentLabel??source?.name
  check(date&&from&&title,'Provide title, date and start time.')
  times(date,from,to)
  const category=personal?'Privat':i.category??old?.category??source?.category??inferOfferingCategory(title)
  check(!isAssessment(category),'Use save_assessment for exams and homework.')
  const recurrence=i.recurrence??old?.recurrence??'once'
  const endDate=recurrence==='once'?date:i.endDate??(old?.recurrence!=='once'?old?.endDate:undefined)??semester.lectureEnd
  check(recurrence!=='once'||!i.endDate||i.endDate===date,'A single event ends on its own date.')
  check(date>=semester.start&&date<=endDate&&endDate<=semester.end,'Event outside the semester or invalid end date.')
  if(old){
    const relink=old.moduleId!==module.id||old.semesterId!==semester.id
    if(relink)check(!d.offerings.some(o=>o.id!==old.id&&content(o)===content(old)),'Cannot split linked groups.')
    if(relink||date!==old.date||recurrence!==old.recurrence||endDate<old.endDate){
      check(!Object.keys(old.overrides||{}).length&&!old.scheduleChanges?.length,'Series has exceptions. Move occurrences or undo exceptions first.')
      check(!d.learningCheckins?.some(c=>c.contentId===content(old)&&c.moduleId===old.moduleId),'Cannot rebase a series with recorded visits.')
    }
  }
  if(i.onlineLink)check(/^https?:\/\/[^\s]+$/i.test(i.onlineLink),'Use an HTTP(S) link.')
  const id=i.id??randomUUID()
  const next:Offering={...old,personal,id,semesterId:semester.id,moduleId:module.id,name:module.name,category,date,endDate,from,to,recurrence,
    overrides:old?.overrides??{},room:i.room??old?.room??'',onlineLink:i.onlineLink??old?.onlineLink??'',organizer:i.organizer??old?.organizer??'',
    contentLabel:title,contentId:source?content(source):old?content(old):id,
    alternativeId:source&&i.sameGroup?offeringAlternativeId(source):old?offeringAlternativeId(old):id,
    selected:i.selected??old?.selected??(source?(i.sameGroup?source.selected:false):true),importance:i.importance??old?.importance??source?.importance??'normal'}
  if(old)d.offerings=d.offerings.map(o=>o.id===id?next:o)
  else d.offerings.push(next)
  return id
}
export function changeOccurrence(d:AppData,i:Input){
  const o=find(d.offerings,i.eventId),occ=getOccurrence(o,i.origin),origin=occ.origin
  const scope=i.scope==='future'?'future':'single'
  const prev=o.overrides?.[origin]
  check(i.action==='switch'||(!i.targetEventId&&!i.targetOrigin&&i.keepBoth===undefined),'Targets require switch.')
  check(i.action==='move'||(i.date===undefined&&i.from===undefined&&i.to===undefined),'Only move accepts date and times.')
  if(i.action==='undo'||i.action==='restore'){
    check(scope==='single'&&prev?.scope==='single','Select an existing single exception.')
    check(i.action==='undo'||occ.cancelled,'This occurrence is not cancelled.')
    d.offerings=undoSingleChoice(d.offerings,occ)
    return o.id
  }
  check(!occ.cancelled,'Restore the cancelled event first.')
  if(i.action==='switch'){
    const target=linkedCandidates(d.offerings.filter(other=>other.semesterId===o.semesterId),occ)
      .find(x=>x.occ.offering.id===i.targetEventId&&x.occ.origin===i.targetOrigin)
    check(target&&active(occ),'Choose an active source and a listed alternative.')
    // Keep unrelated courses visible even if the new group overlaps them.
    const switched=chooseOffering(d.offerings,occ,target.occ,scope,i.keepBoth)
    d.offerings=switched.map((item,k)=>{
      const involved=[o,target.occ.offering].some(seed=>seed.moduleId===item.moduleId&&seed.semesterId===item.semesterId&&
        content(seed)===content(item)&&offeringAlternativeId(seed)===offeringAlternativeId(item))
      return involved?item:d.offerings[k]
    })
  }else if(i.action==='pause'||i.action==='resume'){
    d.offerings=setOfferingAttendance(d.offerings,occ,scope,i.action==='resume')
  }else if(i.action==='cancel'){
    const overrides={...o.overrides}
    for(let day=origin,n=0;n<210&&day<=o.endDate;n++,day=addDays(day,o.recurrence==='biweekly'?14:7)){
      const before=overrides[day]
      if(!before?.cancelled)overrides[day]={...before,cancelled:true,scope:'single',reason:'removal',changeId:randomUUID(),previous:before??null}
      if(scope==='single'||o.recurrence==='once')break
    }
    o.overrides=overrides
  }else{
    const date=i.date??occ.date,from=i.from??occ.from,to=i.to??(occ.endTimeUnknown?'':occ.to)
    check(from&&(i.date||i.from||i.to!==undefined),'Provide date or changed times.')
    times(date,from,to)
    const semester=find(d.semesters,o.semesterId)
    check(semester.start<=date&&date<=semester.end,'Move must be within semester.')
    const moved=moveOccurrence(d.offerings,o.id,origin,date,from,to,scope)
    const item=find(moved,o.id)
    if(scope==='single'||o.recurrence==='once'){
      item.overrides[origin]={...item.overrides[origin],changeId:randomUUID(),previous:prev??null}
    }else if(prev){
      item.overrides={...item.overrides,[origin]:{...prev,date,from,to}}
    }
    d.offerings=moved
  }
  return o.id
}
export function deleteEvent(d:AppData,i:Input){
  const o=find(d.offerings,i.id)
  check(i.scope,'Specify single, future or entire.')
  if(i.scope==='entire'){
    check(!i.origin,'Omit origin for entire series.')
    d.offerings=d.offerings.filter(x=>x.id!==o.id)
  }else{
    const occ=getOccurrence(o,i.origin)
    d.offerings=deleteOffering(d.offerings,occ,i.scope)
    if(i.scope==='future'){
      const retained=d.offerings.find(x=>x.id===o.id)
      if(retained)retained.scheduleChanges=retained.scheduleChanges?.filter(c=>c.fromOrigin<occ.origin)
    }
  }
  return o.id
}
export function recordVisit(d:AppData,i:Input){
  const o=find(d.offerings,i.eventId),occ=getOccurrence(o,i.origin),clock=berlinClock()
  check(!o.personal&&!o.studyBlock&&o.moduleId&&o.category!=='Freies Lernen','Choose a teaching event.')
  const key=lessonKeyForOccurrence(occ),now=new Date().toISOString()
  const old=d.learningCheckins?.find(c=>c.key===key)
  check(i.clear?i.attended===undefined&&i.rating===undefined:i.attended!==undefined||i.rating!==undefined,'Specify attendance or rating, or clear alone.')
  if(!i.clear){
    check(active(occ),'Choose an active, non-cancelled occurrence first.')
    check(occ.date<clock.date||(occ.date===clock.date&&occ.from<=clock.time),'Cannot record a future visit.')
  }
  const attended=i.attended??old?.attended??(old?old.rating!=='absent':false)
  const rating=i.rating==='none'?undefined:i.rating??(old?.understandingSelected!==false&&old?.rating!=='absent'?old?.rating:undefined)
  d.learningCheckins=(d.learningCheckins||[]).filter(c=>c.key!==key)
  if(!i.clear)d.learningCheckins.push({key,moduleId:o.moduleId,contentId:content(o),date:occ.date,attended,
    understandingSelected:!!rating,rating:rating??(attended?'partial':'absent'),updatedAt:now})
  for(const type of ['attendance','checkin'] as const){
    const id=type+':'+key,prior=d.scoreEvents?.find(e=>e.id===id)
    const basePoints=type==='attendance'?(attended?attendancePoints(o.category):0):understandingPoints(rating)
    if(i.clear||!basePoints){
      if(prior&&!prior.reversedAt)d.scoreEvents=upsertScoreEvent(d.scoreEvents,{...prior,reversedAt:now})
    }else d.scoreEvents=upsertScoreEvent(d.scoreEvents,makeScoreEvent({id,type,basePoints,moduleId:o.moduleId,
      occurredAt:prior?.occurredAt??now,sourceId:key,label:type==='attendance'?o.category+' besucht':'Verständnis eingetragen'}))
  }
  return o.id
}
