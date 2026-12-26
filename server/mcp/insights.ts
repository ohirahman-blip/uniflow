import { addDays, weekStart, occurrencesOn, isAssessment, type AppData } from '../../src/model.js'
import { lessonKeyForOccurrence } from '../../src/learning.js'
import { scoreTotal, numberedLessons } from '../../src/score.js'
import { streakCount } from '../../src/streaks.js'
import { lessonProgressMap } from '../../src/lesson-progress.js'
import { studyPreferences, lessonDifficultyFor, pendingReviewKeys } from '../../src/adaptive-study-plan.js'
import { berlinClock } from './calendar.js'
import { find, type Input } from './records.js'
import { requireInput as check } from './schema.js'

export function degrees(d:AppData){
  return d.degrees.map(degree=>{
    const counted=d.modules.filter(m=>m.degreeId===degree.id&&m.counted&&['passed','recognized'].includes(m.status))
    let credits=0,weighted=0
    for(const m of counted){
      const grade=Number((m.grade||'').trim().replace(',','.'))
      if(grade>=1&&grade<=5&&m.credits>0){credits+=m.credits;weighted+=m.credits*grade}
    }
    const {id,name,university,level,targetCredits,studyStartSemester}=degree
    return {id,name,university,level,targetCredits,studyStartSemester,active:id===d.activeDegreeId,
      earnedCredits:counted.reduce((n,m)=>n+m.credits,0),gradedCredits:credits,
      weightedAverage:credits?Math.round(weighted/credits*100)/100:null}
  })
}
export function lessons(d:AppData,i:Input){
  const exam=i.examId?find(d.assessments,i.examId):undefined
  if(exam)check(exam.type==='exam'&&(!i.moduleId||i.moduleId===exam.moduleId)&&(!i.semesterId||i.semesterId===exam.semesterId),'Mismatched exam.')
  const semester=find(d.semesters,exam?.semesterId??i.semesterId??d.activeSemesterId)
  const prefs=studyPreferences(d),pending=pendingReviewKeys(d,prefs),progress=lessonProgressMap(d)
  const visits=new Map((d.learningCheckins||[]).map(c=>[c.key,c]))
  const topics=new Map((d.lessonTopics||[]).map(t=>[t.key,t.title]))
  return numberedLessons(d,semester,exam?.moduleId??i.moduleId)
    .filter(l=>!exam?.date||l.occurrence.date<exam.date)
    .map(({key,moduleId,occurrence,label})=>{
      const c=visits.get(key)
      return {key,moduleId,label,date:occurrence.date,origin:occurrence.origin,eventId:occurrence.offering.id,
        topic:topics.get(key),difficulty:lessonDifficultyFor(prefs,key),reviewPending:pending.has(key),
        included:exam?!prefs.excludedByExam[exam.id]?.includes(key):undefined,
        progress:progress.get(key)??{green:0,yellow:0,label:'Noch nicht gelernt'},
        attended:c?(c.attended??c.rating!=='absent'):null,
        understanding:c&&c.understandingSelected!==false&&c.rating!=='absent'?c.rating:null}
    })
}
const berlinDate=(timestamp:string)=>new Date(timestamp).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})
export function activity(d:AppData,i:Input){
  check(!i.start||!i.end||i.start<=i.end,'Invalid date range.')
  return (d.scoreEvents||[]).filter(e=>!i.moduleId||e.moduleId===i.moduleId).map(e=>{
    const {id,moduleId,type,basePoints,multiplier,points,occurredAt,sourceId,groupId,reversedAt,label}=e
    return {id,moduleId,type,basePoints,multiplier,points,occurredAt,sourceId,groupId,reversedAt,label,date:berlinDate(occurredAt)}
  }).filter(e=>(!i.start||e.date>=i.start)&&(!i.end||e.date<=i.end)).sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt))
}
export function statistics(d:AppData,i:Input){
  const today=berlinClock().date,start=weekStart(i.date??today)
  const teaching=d.offerings.filter(o=>!o.personal&&!isAssessment(o.category)&&o.category!=='Freies Lernen'&&(!i.moduleId||i.moduleId===o.moduleId))
  const visits=new Map((d.learningCheckins||[]).map(c=>[c.key,c]))
  const modules=d.modules.filter(m=>!i.moduleId||m.id===i.moduleId).map(m=>({moduleId:m.id,score:scoreTotal(d.scoreEvents,m.id)}))
  const days=Array.from({length:7},(_,n)=>{
    const date=addDays(start,n)
    const events=occurrencesOn(teaching,date).filter(o=>!o.cancelled)
    const attended=events.filter(o=>{const c=visits.get(lessonKeyForOccurrence(o));return c&&(c.attended??c.rating!=='absent')}).length
    const minutes=(d.learningSessions||[]).filter(s=>s.date===date&&(!i.moduleId||s.moduleId===i.moduleId)).reduce((n,s)=>n+s.duration,0)
    return {date,events:events.length,attended,minutes,state:!events.length?'free':date>today?'future':attended?'complete':'open'}
  })
  const past=days.filter(day=>day.date<=today&&day.events>0)
  return {today,modules,totalScore:modules.reduce((n,m)=>n+m.score,0),streak:streakCount(d.streakDays,today),
    dailyScoreGoal:d.dailyScoreGoal??null,todayPoints:activity(d,{moduleId:i.moduleId,start:today,end:today}).filter(e=>!e.reversedAt).reduce((n,e)=>n+e.points,0),
    week:{start,days,minutes:days.reduce((n,a)=>n+a.minutes,0),universityDays:past.length,visitedDays:past.filter(a=>a.attended).length,
      eventsThroughToday:past.reduce((n,a)=>n+a.events,0),attended:past.reduce((n,a)=>n+a.attended,0)}}
}
