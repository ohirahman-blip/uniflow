import { randomUUID } from 'node:crypto'
import type { AppData } from '../../src/model.js'
import type { LearningSession } from '../../src/learning.js'
import { buildStudyPlan, studyPreferences } from '../../src/adaptive-study-plan.js'
import { timerElapsed } from '../../src/study-timer.js'
import { SCORE_RULES, makeScoreEvent, numberedLessons, upsertScoreEvent } from '../../src/score.js'
import { berlinClock } from './calendar.js'
import { find, type Input } from './records.js'
import { requireInput as check } from './schema.js'

export function timerView(d:AppData) {
  const timer=d.studyTimer
  return timer?{...timer,elapsedMs:timerElapsed(timer),running:timer.runningSince!==null}:null
}
export function studyPlanView(d:AppData,i:Input) {
  check(i.start&&i.end&&i.start<=i.end&&Date.parse(i.end)-Date.parse(i.start)<=61*86400000,'Choose 1–62 days.')
  const today=berlinClock().date,plan=buildStudyPlan(d,today)
  return {bundles:plan.bundles.filter(b=>b.date>=i.start!&&b.date<=i.end!),preferences:studyPreferences(d),
    notices:plan.notices,timer:timerView(d)}
}
export function sessionViews(d:AppData,i:Input) {
  check(!i.start||!i.end||i.start<=i.end,'Start must precede end.')
  return (d.learningSessions||[]).filter(s=>(!i.moduleId||s.moduleId===i.moduleId)&&
    (!i.start||s.date>=i.start)&&(!i.end||s.date<=i.end))
    .sort((a,b)=>b.date.localeCompare(a.date)||b.updatedAt.localeCompare(a.updatedAt))
    .map(({id,moduleId,date,duration,kind,rating,lessonKey,lessonKeys,planId,scheduledKey,startedAt,endedAt,elapsedSeconds})=>
      ({id,moduleId,date,duration,kind,rating,lessonKey,lessonKeys,planId,scheduledKey,startedAt,endedAt,elapsedSeconds}))
}
export function setStudyPlan(d:AppData,i:Input) {
  const keys=['enabled','weekdays','windowStart','windowEnd','windowEndOpen','excludedDates'] as const
  check(keys.some(k=>i[k]!==undefined),'Provide at least one plan preference.')
  const prefs=studyPreferences(d)
  const next={...prefs,...Object.fromEntries(keys.filter(k=>i[k]!==undefined).map(k=>[k,i[k]]))}
  if(i.windowEnd!==undefined&&i.windowEndOpen===undefined)next.windowEndOpen=i.windowEnd===1440
  const end=next.windowEndOpen?1440:next.windowEnd
  check(end>=next.windowStart+30,'The study window must be at least 30 minutes.')
  d.studySchedule=next
  return 'studySchedule'
}
function writeSession(d:AppData,session:LearningSession) {
  const sessions=d.learningSessions||[],old=sessions.find(s=>s.id===session.id)
  d.learningSessions=old?sessions.map(s=>s.id===session.id?session:s):[...sessions,session]
  const eventId='study-minutes:'+session.id
  const prior=(d.scoreEvents||[]).find(e=>e.id===eventId)
  d.scoreEvents=upsertScoreEvent(d.scoreEvents,makeScoreEvent({
    id:eventId,moduleId:session.moduleId,type:'study-minutes',basePoints:session.duration*SCORE_RULES.minute,
    occurredAt:prior?.occurredAt||session.endedAt||new Date().toISOString(),sourceId:session.id,
    groupId:prior?.groupId||'study:'+session.id,label:session.duration+' Min. gelernt',multiplier:prior?.multiplier||1
  }))
  return session.id
}
export function saveLearningSession(d:AppData,i:Input) {
  const old=i.id?find(d.learningSessions||[],i.id):undefined
  const moduleId=find(d.modules,i.moduleId??old?.moduleId).id
  const date=i.date??old?.date,duration=i.duration??old?.duration
  check(date&&duration&&duration>0&&duration<=1440,'Provide a date and duration in minutes.')
  const keys=i.lessonKeys??(old?.lessonKeys||(old?.lessonKey?[old.lessonKey]:[]))
  if(keys.length){
    const valid=new Set(d.semesters.flatMap(semester=>numberedLessons(d,semester,moduleId).map(l=>l.key)))
    check(keys.every(key=>valid.has(key)),'Lesson keys must belong to this module.')
  }
  const session:LearningSession={...old,id:old?.id||randomUUID(),moduleId,date,duration,
    kind:i.sessionKind??old?.kind??'review',rating:i.sessionRating??old?.rating??'partial',
    lessonKeys:keys,lessonKey:undefined,updatedAt:new Date().toISOString(),
    ...(old?.elapsedSeconds!==undefined&&i.duration!==undefined?{elapsedSeconds:Math.round(duration*60)}:{})}
  return writeSession(d,session)
}
export function deleteLearningSession(d:AppData,i:Input) {
  const session=find(d.learningSessions||[],i.id),now=new Date().toISOString()
  d.learningSessions=(d.learningSessions||[]).filter(s=>s.id!==session.id)
  d.scoreEvents=(d.scoreEvents||[]).map(e=>e.type==='study-minutes'&&e.sourceId===session.id?{...e,reversedAt:now}:e)
  return session.id
}
export function controlStudyTimer(d:AppData,i:Input) {
  const timer=d.studyTimer,now=Date.now()
  if(i.action==='start'){
    check(!timer,'A timer already exists. Finish or discard it first.')
    const moduleId=find(d.modules,i.moduleId).id
    const id=randomUUID()
    d.studyTimer={id,moduleId,startedAt:new Date(now).toISOString(),runningSince:now,elapsedMs:0,targetMinutes:i.targetMinutes??60}
    return id
  }
  check(timer&&i.id===timer.id,'Provide the current timer ID.')
  if(i.action==='pause'){
    check(timer.runningSince!==null,'Timer is already paused.')
    d.studyTimer={...timer,elapsedMs:timerElapsed(timer,now),runningSince:null}
  }else if(i.action==='resume'){
    check(timer.runningSince===null,'Timer is already running.')
    d.studyTimer={...timer,runningSince:now}
  }else if(i.action==='discard')d.studyTimer=undefined
  else if(i.action==='finish'){
    check(i.sessionRating,'Choose a session rating before finishing.')
    const elapsed=timerElapsed(timer,now),duration=Math.max(.01,Math.round(elapsed/600)/100)
    check(duration<=1440,'Session exceeds 24 hours. Save a manual session instead.')
    const existing=(d.learningSessions||[]).find(s=>s.timerId===timer.id)
    if(existing){d.studyTimer=undefined;return existing.id}
    const id=randomUUID(),endedAt=new Date(now).toISOString()
    writeSession(d,{id,moduleId:timer.moduleId,date:berlinClock().date,duration,kind:'review',rating:i.sessionRating,
      timerId:timer.id,startedAt:timer.startedAt,endedAt,elapsedSeconds:Math.round(elapsed/1000),updatedAt:endedAt})
    d.studyTimer=undefined
    return id
  }else check(false,'Unknown timer action.')
  return timer.id
}
