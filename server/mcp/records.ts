import { randomUUID } from 'node:crypto'
import { acronym, assessmentComponentKey, colors, examVisibilityEnd, rebalanceAssessmentWeights, selectedAssessment, upsertAssessment, type AppData, type Assessment, type Offering, type Semester, type StudyModule } from '../../src/model.js'
import { SCORE_RULES, makeScoreEvent, upsertScoreEvent } from '../../src/score.js'
import type { LearningRating, StudyTask } from '../../src/learning.js'
import { requireInput as check } from './schema.js'

// Only values parsed by the allowlisted tool schema reach this layer.
export type Input={
  scheduledKey?:string;grade?:string;coverImage?:string;copyCoverFrom?:string;note?:string;personal?:boolean
  university?:string;level?:string;studyStartSemester?:string;dailyScoreGoal?:number
  examId?:string;lessonKey?:string;difficulty?:'easy'|'medium'|'hard';included?:boolean;review?:boolean
  target?:number;maxMinutesPerDay?:number; repeat?:'daily'|'weekly'|'biweekly'|'monthly'
  operations?:string[];dryRun?:boolean;includePrivate?:boolean;extended?:boolean
  id?:string; revision?:number; degreeId?:string; semesterId?:string; moduleId?:string
  moduleIds?:string[]; semesterIds?:string[]; title?:string; name?:string; shortName?:string
  credits?:number; targetCredits?:number; hidden?:boolean; counted?:boolean; status?:StudyModule['status']; color?:string
  start?:string; end?:string; lectureEnd?:string; archived?:boolean; activate?:boolean
  date?:string; from?:string; to?:string; dueDate?:string; dueTime?:string; completed?:boolean
  kind?:string; choose?:boolean; weight?:number; alternativeOf?:string; sameGroup?:boolean
  endDate?:string; category?:string; room?:string; organizer?:string; onlineLink?:string; selected?:boolean
  recurrence?:Offering['recurrence']; importance?:Offering['importance']; eventId?:string; origin?:string
  targetEventId?:string; targetOrigin?:string; keepBoth?:boolean; action?:string; scope?:'single'|'future'|'entire'
  attended?:boolean; rating?:Exclude<LearningRating,'absent'>|'none'; clear?:boolean
  offset?:number; limit?:number; duration?:number; sessionKind?:'review'|'exam'; sessionRating?:Exclude<LearningRating,'absent'>; lessonKeys?:string[]
  enabled?:boolean; weekdays?:number[]; windowStart?:number; windowEnd?:number; windowEndOpen?:boolean; excludedDates?:string[]; targetMinutes?:number
}
export function find<T extends {id:string}>(rows:T[],id?:string):T{
  const item=rows.find(row=>row.id===id)
  check(id&&item,'Unknown or missing ID. List records first.')
  return item
}
function replace<T extends {id:string}>(rows:T[],next:T){
  const index=rows.findIndex(row=>row.id===next.id)
  if(index<0)rows.push(next)
  else rows[index]=next
  return next.id
}
function degree(d:AppData,i:Input,old?:{degreeId:string}){
  const id=find(d.degrees,i.degreeId??old?.degreeId??d.activeDegreeId).id
  check(!old||old.degreeId===id,'Cannot change degree.')
  return id
}
export function binding(d:AppData,i:Input,base?:Offering|Assessment){
  const module=find(d.modules,i.moduleId??base?.moduleId)
  const semester=find(d.semesters,i.semesterId??base?.semesterId??d.activeSemesterId)
  check(module.degreeId===semester.degreeId,'Module and semester must belong to one degree.')
  check((base?.moduleId===module.id&&base.semesterId===semester.id)||module.semesterIds.includes(semester.id),'Assign this semester to the module with save_module first.')
  return {module,semester}
}
export function times(date:string,from?:string,to?:string){
  check(!from||date,'A time needs a date.')
  check(!to||(from&&to>from),'End must be after start on the same day.')
}
export function saveSemester(d:AppData,i:Input){
  const old=i.id?find(d.semesters,i.id):undefined
  const degreeId=degree(d,i,old),name=i.name??old?.name,start=i.start??old?.start,end=i.end??old?.end,lectureEnd=i.lectureEnd??old?.lectureEnd
  check(name&&start&&end&&lectureEnd&&start<=lectureEnd&&lectureEnd<=end&&start<end,'Provide name and start ≤ lectureEnd ≤ end.')
  check(Date.parse(end)-Date.parse(start)<=366*86400000,'A semester may span at most one year.')
  check(!d.semesters.some(s=>s.id!==i.id&&s.degreeId===degreeId&&s.start===start),'A semester with this start already exists.')
  const next:Semester={...old,id:i.id??randomUUID(),degreeId,name,start,end,lectureEnd,archived:i.archived??old?.archived??false}
  if(old&&(old.start!==start||old.end!==end)){
    check(!d.offerings.some(o=>o.semesterId===old.id&&(o.date<start||o.endDate>end)),'Move affected events into the semester first.')
    check(!d.assessments.some(a=>a.semesterId===old.id&&a.date&&(a.date<start||a.date>examVisibilityEnd(next))),'Assessment outside new semester.')
  }
  if(i.activate){
    check(!next.archived,'Unarchive the semester before activation.')
    d.activeSemesterId=next.id
    d.activeDegreeId=degreeId
  }
  check(!next.archived||d.activeSemesterId!==next.id,'Activate another semester before archiving this one.')
  return replace(d.semesters,next)
}
export function saveModule(d:AppData,i:Input){
  const old=i.id?find(d.modules,i.id):undefined
  const degreeId=degree(d,i,old),name=i.name??old?.name,credits=i.credits??old?.credits
  check(name&&credits!==undefined,'Module name and credits required.')
  const semesterIds=i.semesterIds??old?.semesterIds??(degreeId===d.activeDegreeId&&d.activeSemesterId?[d.activeSemesterId]:[])
  for(const id of semesterIds)check(find(d.semesters,id).degreeId===degreeId,'Wrong semester degree.')
  if(old&&i.semesterIds)check(![...d.assessments,...d.offerings].some(a=>a.moduleId===old.id&&!semesterIds.includes(a.semesterId)),'Cannot detach a semester with scheduled entries.')
  const id=i.id??randomUUID()
  const next:StudyModule={...old,grade:i.grade??old?.grade??'',coverImage:i.coverImage===undefined?old?.coverImage:i.coverImage||undefined,id,degreeId,name,credits,semesterIds,shortName:i.shortName??old?.shortName??acronym(name),
    color:i.color??old?.color??colors[d.modules.length%colors.length],hidden:i.hidden??old?.hidden??false,
    counted:i.counted??old?.counted??true,status:i.status??old?.status??(semesterIds.includes(d.activeSemesterId)?'current':'planned')}
  if(old&&name!==old.name)d.offerings=d.offerings.map(o=>o.moduleId===id&&o.name===old.name?{...o,name}:o)
  if(!old)d.scoreEvents=upsertScoreEvent(d.scoreEvents,makeScoreEvent({id:'module-created:'+id,moduleId:id,type:'module-created',basePoints:SCORE_RULES.moduleCreated,occurredAt:new Date().toISOString(),sourceId:id,label:'Startbonus'}))
  return replace(d.modules,next)
}
export function saveGoal(d:AppData,i:Input){
  const goals=(d.creditGoals??=[]),old=i.id?find(goals,i.id):undefined
  const degreeId=degree(d,i,old),name=i.name??old?.name,targetCredits=i.targetCredits??old?.targetCredits,moduleIds=i.moduleIds??old?.moduleIds??[]
  check(name&&targetCredits,'Provide goal name and targetCredits.')
  for(const id of moduleIds)check(find(d.modules,id).degreeId===degreeId,'Goal modules must belong to the same degree.')
  return replace(goals,{...old,id:i.id??randomUUID(),degreeId,name,targetCredits,moduleIds})
}
export function saveTask(d:AppData,i:Input){
  const tasks=(d.studyTasks??=[]),old=i.id?find(tasks,i.id):undefined
  const moduleId=find(d.modules,i.moduleId??old?.moduleId).id,title=i.title??old?.title
  check(title,'Task title required.')
  const now=new Date().toISOString(),id=i.id??randomUUID(),dueDate=(i.dueDate??old?.dueDate)||undefined
  const dueTime=(i.dueTime??(dueDate?old?.dueTime:undefined))||undefined
  times(dueDate||'',dueTime)
  const completedAt=i.completed===false?undefined:old?.completedAt??(i.completed?now:undefined)
  const task:StudyTask={...old,note:i.note??old?.note,id,moduleId,title,dueDate,dueTime,points:old?.points??SCORE_RULES.todoCompleted,createdAt:old?.createdAt??now,updatedAt:now,completedAt}
  if(completedAt||old?.completedAt)d.scoreEvents=upsertScoreEvent(d.scoreEvents,makeScoreEvent({id:'todo:'+id,moduleId,type:'todo-completed',
    basePoints:task.points,occurredAt:completedAt??old?.completedAt??now,sourceId:id,label:title,reversedAt:completedAt?undefined:now}))
  return replace(tasks,task)
}
export function saveAssessment(d:AppData,i:Input){
  const old=i.id?find(d.assessments,i.id):undefined,source=i.alternativeOf?find(d.assessments,i.alternativeOf):undefined
  const type=i.kind
  check(type==='exam'||type==='homework','Choose exam or homework.')
  check(!old||old.type===type,'Wrong assessment type.')
  check(!source||(!old&&source.type==='exam'&&type==='exam'),'Link only new exam attempts.')
  const {module,semester}=binding(d,i,old??source)
  if(source)check(source.moduleId===module.id&&source.semesterId===semester.id,'Exam alternatives must share module and semester.')
  if(old&&(old.moduleId!==module.id||old.semesterId!==semester.id)){
    check(!d.assessments.some(a=>a.id!==old.id&&assessmentComponentKey(a)===assessmentComponentKey(old)),'Cannot split linked exam attempts.')
  }
  const title=i.title??old?.title??source?.title,date=i.date??old?.date??''
  check(title&&(type==='homework'||date),'Title and exam date required.')
  check((old&&old.date===date&&old.semesterId===semester.id)||!date||(date>=semester.start&&date<=examVisibilityEnd(semester)),'Date outside semester and exam period.')
  const from=(i.from??(date?old?.from:undefined))||undefined,to=(i.to??(from?old?.to:undefined))||undefined
  times(date,from,to)
  check(type==='exam'||(!to&&!i.choose),'Homework accepts only a deadline.')
  const id=i.id??randomUUID()
  const next:Assessment={...old,notes:i.note??old?.notes,id,type,moduleId:module.id,semesterId:semester.id,title,date,from,to,
    completed:i.completed??old?.completed??false,componentId:old?.componentId??source?.componentId??source?.id,
    weight:i.weight??old?.weight??source?.weight}
  const previous=d.assessments
  if(old&&old.title===title&&old.moduleId===module.id&&old.semesterId===semester.id&&!i.choose&&i.weight===undefined){
    return replace(d.assessments,next)
  }
  d.assessments=upsertAssessment(previous,next)
  const key=assessmentComponentKey(find(d.assessments,id))
  if(type==='exam'){
    const group=d.assessments.filter(a=>assessmentComponentKey(a)===key)
    const chosen=i.choose?id:group.find(a=>a.id!==id&&previous.some(p=>p.id===a.id&&selectedAssessment(p,previous)))?.id
      ??group.find(a=>a.selected)?.id??group[0].id
    d.assessments=d.assessments.map(a=>assessmentComponentKey(a)===key?{...a,selected:a.id===chosen}:a)
  }
  if(i.weight!==undefined)d.assessments=rebalanceAssessmentWeights(d.assessments,module.id,key,i.weight)
  return id
}
export function deleteRecord(d:AppData,i:Input){
  const now=new Date().toISOString(),id=i.id!
  check(!i.scope&&!i.origin,'Only event deletion takes scope or origin.')
  if(i.kind==='semester'){
    const semester=find(d.semesters,id)
    check(![...d.assessments,...d.offerings].some(a=>a.semesterId===id),'Move or delete linked events and assessments first.')
    if(d.activeSemesterId===id){
      const other=d.semesters.find(s=>s.degreeId===semester.degreeId&&s.id!==id&&!s.archived)
      check(other,'Create or unarchive a replacement semester first.')
      d.activeSemesterId=other.id
    }
    d.semesters=d.semesters.filter(s=>s.id!==id)
    d.modules=d.modules.map(m=>({...m,semesterIds:m.semesterIds.filter(s=>s!==id)}))
  }else if(i.kind==='module'){
    find(d.modules,id)
    const linked=[...d.offerings,...d.assessments,...d.studyTasks||[],...d.learningCheckins||[],...d.learningSessions||[],...d.learningPlans||[],...d.lessonTopics||[]]
    check(!linked.some(x=>x.moduleId===id)&&d.studyTimer?.moduleId!==id,'Module has linked records. Hide it or remove links first.')
    d.modules=d.modules.filter(m=>m.id!==id)
    d.creditGoals=d.creditGoals?.map(g=>({...g,moduleIds:g.moduleIds.filter(m=>m!==id)}))
    d.scoreEvents=d.scoreEvents?.filter(e=>e.moduleId!==id)
  }else if(i.kind==='goal'){
    find(d.creditGoals||[],id)
    d.creditGoals=d.creditGoals?.filter(g=>g.id!==id)
  }else if(i.kind==='task'){
    find(d.studyTasks||[],id)
    d.studyTasks=d.studyTasks?.filter(t=>t.id!==id)
    d.scoreEvents=d.scoreEvents?.map(e=>e.type==='todo-completed'&&e.sourceId===id?{...e,reversedAt:now}:e)
  }else{
    const old=find(d.assessments,id)
    check(old.type===i.kind,'Wrong assessment type.')
    d.assessments=d.assessments.filter(a=>a.id!==id)
    const remaining=d.assessments.filter(a=>assessmentComponentKey(a)===assessmentComponentKey(old))
    if(old.type==='exam'&&remaining.length&&!remaining.some(a=>a.selected)){
      remaining.sort((a,b)=>a.date.localeCompare(b.date))[0].selected=true
    }
  }
  return id
}
