import { randomUUID } from 'node:crypto'
import { addDays, dateString, fromDate, minutes, occurrencesOn, selectedAssessment, type AppData } from '../../src/model.js'
import { numberedLessons } from '../../src/score.js'
import { buildStudyPlan, studyPreferences } from '../../src/adaptive-study-plan.js'
import { saveEvent, berlinClock } from './calendar.js'
import { find, saveModule, saveTask, deleteRecord, type Input } from './records.js'
import { requireInput as check } from './schema.js'

export function degreeChange(d:AppData,i:Input,remove=false){
  const old=i.id?find(d.degrees,i.id):undefined
  if(remove){
    check(old&&old.id!==d.activeDegreeId,'Activate another degree first.')
    check(![...d.modules,...d.semesters,...d.creditGoals||[]].some(row=>row.degreeId===old.id),'Degree is not empty.')
    d.degrees=d.degrees.filter(row=>row.id!==old.id)
    return old.id
  }
  const id=old?.id??randomUUID(),name=i.name??old?.name,level=i.level??old?.level
  const university=i.university??old?.university,targetCredits=i.targetCredits??old?.targetCredits
  check(name&&level&&university!==undefined&&targetCredits,'Provide degree name, university, level and targetCredits.')
  const degree={...old,id,name,level,university,targetCredits,studyStartSemester:i.studyStartSemester??old?.studyStartSemester}
  d.degrees=old?d.degrees.map(row=>row.id===id?degree:row):[...d.degrees,degree]
  if(i.activate){
    const semester=find(d.semesters,i.semesterId)
    check(!semester.archived&&semester.degreeId===id,'Select a semester for this degree.')
    d.activeDegreeId=id;d.activeSemesterId=semester.id
  }
  return id
}
export function moduleChange(d:AppData,i:Input){
  const grade=i.grade?.replace(',','.')
  if(grade)check(/^[1-5](?:\.\d{1,2})?$/.test(grade)&&Number(grade)<=5,'Use a grade from 1 to 5 or clear with an empty string.')
  let coverImage=i.coverImage
  if(i.copyCoverFrom){
    check(coverImage===undefined,'Choose only one image source.')
    coverImage=find(d.modules,i.copyCoverFrom).coverImage
    check(coverImage,'Source module has no cover.')
  }
  if(coverImage){
    const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(coverImage)
    check(match&&coverImage.length<=220000,'Use a JPEG, PNG or WebP data URI up to 220000 characters.')
    const bytes=Buffer.from(match[2],'base64')
    check(bytes.length>=16&&bytes.toString('base64')===match[2]&&(
      match[1]==='jpeg'?bytes.subarray(0,3).toString('hex')==='ffd8ff':
      match[1]==='png'?bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a':
      bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'),'Invalid image.')
  }
  return saveModule(d,{...i,grade,coverImage})
}
export function taskSeries(d:AppData,i:Input,remove=false){
  if(i.id){
    const task=find(d.studyTasks||[],i.id)
    check(task.seriesId&&i.scope,'Specify series task and scope.')
    check(!i.repeat&&!i.endDate&&!i.dueDate,'Change an individual date with save_task. Create a new series for a new pattern.')
    const group=(d.studyTasks||[]).filter(t=>t.seriesId===task.seriesId&&
      (i.scope==='single'?t.id===i.id:i.scope==='entire'||(t.dueDate||'')>=(task.dueDate||'')))
    for(const t of group){
      if(remove)deleteRecord(d,{kind:'task',id:t.id})
      else saveTask(d,{...i,id:t.id})
    }
    return task.seriesId
  }
  check(!remove&&!i.scope&&i.title&&i.moduleId&&i.repeat&&i.dueDate&&i.endDate&&i.dueDate<=i.endDate,'Provide moduleId, title, first dueDate, repeat and endDate.')
  const seriesId=randomUUID(),start=fromDate(i.dueDate)
  let date=i.dueDate
  for(let n=1;date<=i.endDate;n++){
    check(n<=366,'Max 366 occurrences per series.')
    const id=saveTask(d,{...i,dueDate:date})
    Object.assign(find(d.studyTasks||[],id),{seriesId,repeat:i.repeat})
    if(i.repeat==='monthly'){
      const next=new Date(start)
      next.setMonth(start.getMonth()+n+1,0)
      next.setDate(Math.min(start.getDate(),next.getDate()))
      date=dateString(next)
    }else date=addDays(date,i.repeat==='daily'?1:i.repeat==='weekly'?7:14)
  }
  return seriesId
}
function lessonFor(d:AppData,key:string){
  const lesson=d.semesters.flatMap(s=>numberedLessons(d,s)).find(l=>l.key===key)
  check(lesson,'Use a lessonKey from list_lessons.')
  return lesson
}
export function setLesson(d:AppData,i:Input){
  const l=lessonFor(d,i.lessonKey!),prefs=studyPreferences(d)
  const {key,moduleId,contentId,occurrence}=l
  check(i.difficulty||i.review!==undefined||i.included!==undefined||i.title!==undefined,'Specify a lesson change.')
  if(i.difficulty)prefs.lessonDifficulty[key]=i.difficulty
  if(i.review===true)prefs.reviewAfter[key]=new Date().toISOString()
  if(i.review===false)delete prefs.reviewAfter[key]
  if(i.included!==undefined){
    const exam=find(d.assessments,i.examId)
    check(exam.type==='exam'&&exam.moduleId===moduleId&&exam.semesterId===occurrence.offering.semesterId&&(!exam.date||occurrence.date<exam.date),'Lesson does not belong to exam.')
    const excluded=new Set(prefs.excludedByExam[exam.id]||[])
    if(i.included)excluded.delete(key)
    else excluded.add(key)
    prefs.excludedByExam[exam.id]=[...excluded]
  }
  if(i.title!==undefined){
    d.lessonTopics=(d.lessonTopics||[]).filter(t=>t.key!==key)
    if(i.title)d.lessonTopics.push({key,moduleId,contentId,date:occurrence.date,title:i.title,updatedAt:new Date().toISOString()})
  }
  d.studySchedule=prefs
  return key
}
export function studyBlock(d:AppData,i:Input){
  const old=i.id?find(d.offerings,i.id):undefined
  check(!old||old.studyBlock,'Use a fixed block event ID.')
  const moduleId=find(d.modules,i.moduleId??old?.moduleId).id
  const date=i.date??old?.date,from=i.from??old?.from,to=i.to??old?.to
  const lessonKey=i.lessonKey??old?.studyBlock?.lessonKey,target=i.target??old?.studyBlock?.target
  const examId=i.examId??old?.studyBlock?.examId
  const today=berlinClock().date
  check(date&&date>=today&&from&&to&&to>from,'Choose a current or future date and a same-day time range.')
  const lesson=lessonKey?lessonFor(d,lessonKey):undefined
  if(lesson)check(lesson.moduleId===moduleId&&lesson.occurrence.date<=date,'Choose a lesson of this module already held by that date.')
  if(target){
    check(lesson&&examId,'Moving a suggested block requires lessonKey, target and examId.')
    if(!old)check(buildStudyPlan(d,today).bundles.some(b=>!b.completed&&!b.fixed&&b.moduleId===moduleId&&b.items.some(item=>item.key===lessonKey&&item.target===target&&(item.examId??b.examId)===examId)),'Select an existing automatic block.')
    else check(target===old.studyBlock?.target&&lessonKey===old.studyBlock?.lessonKey&&examId===old.studyBlock?.examId,'Delete the pin before choosing a different unit.')
  }
  if(examId){
    const exam=find(d.assessments,examId)
    check(exam.type==='exam'&&exam.moduleId===moduleId&&(!exam.date||date<exam.date),'Block must precede the matching exam.')
  }
  check(!occurrencesOn(d.offerings,date).some(o=>o.offering.id!==old?.id&&!o.cancelled&&o.from<to&&from<o.to),'Conflicts with a calendar event.')
  check(!d.assessments.some(a=>a.type==='exam'&&a.date===date&&!a.completed&&selectedAssessment(a,d.assessments)&&(!a.from||!a.to||(a.from<to&&from<a.to))),'Conflicts with an exam.')
  const limit=studyPreferences(d).maxMinutesPerDay
  if(limit){
    const used=occurrencesOn(d.offerings,date).filter(o=>o.offering.studyBlock&&o.offering.id!==old?.id&&!o.cancelled).reduce((n,o)=>n+minutes(o.to)-minutes(o.from),0)
    check(used+minutes(to)-minutes(from)<=limit,'Daily study limit exceeded.')
  }
  const id=saveEvent(d,{...i,moduleId,date,from,to,category:'Freies Lernen',title:i.title??old?.contentLabel??lesson?.label??'Lernblock',
    semesterId:i.semesterId??old?.semesterId??lesson?.occurrence.offering.semesterId,recurrence:'once'})
  find(d.offerings,id).studyBlock={lessonKey,target,examId}
  return id
}
