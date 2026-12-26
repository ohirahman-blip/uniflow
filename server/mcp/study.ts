import { randomUUID } from 'node:crypto'
import type { AppData } from '../../src/model.js'
import type { LearningSession } from '../../src/learning.js'
import { buildStudyPlan, studyPreferences } from '../../src/adaptive-study-plan.js'
import { timerElapsed } from '../../src/study-timer.js'
import { SCORE_RULES, learnedPoints, makeScoreEvent, numberedLessons, upsertScoreEvent } from '../../src/score.js'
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
  const keys=['maxMinutesPerDay','enabled','weekdays','windowStart','windowEnd','windowEndOpen','excludedDates'] as const
  check(keys.some(k=>i[k]!==undefined),'Provide at least one plan preference.')
  const prefs=studyPreferences(d)
  const next={...prefs,...Object.fromEntries(keys.filter(k=>i[k]!==undefined).map(k=>[k,i[k]]))}
  if(i.windowEnd!==undefined&&i.windowEndOpen===undefined)next.windowEndOpen=i.windowEnd===1440
  const end=next.windowEndOpen?1440:next.windowEnd
  check(end>=next.windowStart+30,'The study window must be at least 30 minutes.')
  d.studySchedule=next
  return 'studySchedule'
}
function linkBlock(d:AppData,id:string|undefined,moduleId:string,sessionId:string){
  if(!id)return
  const block=find(d.offerings,id)
  check(block.studyBlock&&block.moduleId===moduleId,'Select a fixed block for the session module.')
  check(!d.learningSessions?.some(s=>s.id!==sessionId&&s.scheduledKey===id),'Block already logged.')
  return block.studyBlock.lessonKey
}
// Transfer a lesson award to a surviving session when a link is removed.
function syncContent(d:AppData,keys:string[]){
  if(!keys.length)return
  const lessons=new Map(d.semesters.flatMap(s=>numberedLessons(d,s)).map(l=>[l.key,l]))
  for(const key of new Set(keys)){
    const id='content-learned:'+key,prior=d.scoreEvents?.find(e=>e.id===id)
    const matching=(d.learningSessions||[]).filter(s=>s.lessonKey===key||s.lessonKeys?.includes(key))
    if(prior&&!prior.reversedAt&&matching.some(s=>d.scoreEvents?.some(e=>e.id==='study-minutes:'+s.id&&e.groupId===prior.groupId)))continue
    const owner=matching[0],lesson=lessons.get(key)
    if(!owner){
      if(prior&&!prior.reversedAt)prior.reversedAt=new Date().toISOString()
      continue
    }
    if(!lesson)continue
    const minutes=d.scoreEvents?.find(e=>e.id==='study-minutes:'+owner.id)
    d.scoreEvents=upsertScoreEvent(d.scoreEvents,makeScoreEvent({id,moduleId:owner.moduleId,type:'content-learned',
      basePoints:learnedPoints(lesson.category),sourceId:key,label:lesson.label+' gelernt',
      occurredAt:minutes?.occurredAt||owner.updatedAt,groupId:minutes?.groupId||'study:'+owner.id}))
  }
}
function writeSession(d:AppData,session:LearningSession) {
  const sessions=d.learningSessions||[],old=sessions.find(s=>s.id===session.id)
  const blockKey=session.scheduledKey&&session.scheduledKey===old?.scheduledKey?undefined:linkBlock(d,session.scheduledKey,session.moduleId,session.id)
  if(blockKey)session.lessonKeys=[...new Set([...(session.lessonKeys||[]),blockKey])]
  if(session.lessonKeys?.length){
    const valid=new Set(d.semesters.flatMap(s=>numberedLessons(d,s,session.moduleId).map(l=>l.key)))
    check(session.lessonKeys.every(k=>valid.has(k)),'Lesson keys must belong to this module.')
  }
  d.learningSessions=old?sessions.map(s=>s.id===session.id?session:s):[...sessions,session]
  const eventId='study-minutes:'+session.id
  const prior=(d.scoreEvents||[]).find(e=>e.id===eventId)
  d.scoreEvents=upsertScoreEvent(d.scoreEvents,makeScoreEvent({
    id:eventId,moduleId:session.moduleId,type:'study-minutes',basePoints:session.duration*SCORE_RULES.minute,
    occurredAt:prior?.occurredAt||session.endedAt||new Date().toISOString(),sourceId:session.id,
    groupId:prior?.groupId||'study:'+session.id,label:session.duration+' Min. gelernt',multiplier:prior?.multiplier||1
  }))
  syncContent(d,[...(old?.lessonKeys||[]),...(old?.lessonKey?[old.lessonKey]:[]),...(session.lessonKeys||[])])
  return session.id
}
export function saveLearningSession(d:AppData,i:Input) {
  const old=i.id?find(d.learningSessions||[],i.id):undefined
  const moduleId=find(d.modules,i.moduleId??old?.moduleId).id
  const date=i.date??old?.date,duration=i.duration??old?.duration
  check(date&&duration&&duration>0&&duration<=1440,'Provide a date and duration in minutes.')
  const keys=i.lessonKeys??(old?.lessonKeys||(old?.lessonKey?[old.lessonKey]:[]))
  const session:LearningSession={...old,scheduledKey:i.scheduledKey??old?.scheduledKey,id:old?.id||randomUUID(),moduleId,date,duration,
    kind:i.sessionKind??old?.kind??'review',rating:i.sessionRating??old?.rating??'partial',
    lessonKeys:keys,lessonKey:undefined,updatedAt:new Date().toISOString(),
    ...(old?.elapsedSeconds!==undefined&&i.duration!==undefined?{elapsedSeconds:Math.round(duration*60)}:{})}
  return writeSession(d,session)
}
export function deleteLearningSession(d:AppData,i:Input) {
  const session=find(d.learningSessions||[],i.id),now=new Date().toISOString()
  d.learningSessions=(d.learningSessions||[]).filter(s=>s.id!==session.id)
  d.scoreEvents=(d.scoreEvents||[]).map(e=>e.type==='study-minutes'&&e.sourceId===session.id?{...e,reversedAt:now}:e)
  syncContent(d,[...(session.lessonKeys||[]),...(session.lessonKey?[session.lessonKey]:[])])
  return session.id
}
export function controlStudyTimer(d:AppData,i:Input) {
  const timer=d.studyTimer,now=Date.now()
  check(i.action==='finish'||(!i.scheduledKey&&!i.lessonKeys&&!i.sessionKind),'Specify lesson keys, scheduledKey or session kind on finish.')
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
    writeSession(d,{id,moduleId:timer.moduleId,date:berlinClock().date,duration,kind:i.sessionKind??'review',lessonKeys:i.lessonKeys,scheduledKey:i.scheduledKey,rating:i.sessionRating,
      timerId:timer.id,startedAt:timer.startedAt,endedAt,elapsedSeconds:Math.round(elapsed/1000),updatedAt:endedAt})
    d.studyTimer=undefined
    return id
  }else check(false,'Unknown timer action.')
  return timer.id
}
