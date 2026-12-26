import type { McpGrant } from './access.js'
import { mcpDatabase } from './access.js'
import { selectedAssessment, type AppData, type Assessment } from '../../src/model.js'
import { applyScoreAwards } from '../../src/streaks.js'
import type { StudyTask } from '../../src/learning.js'
import { tools, parseInput, requireInput as check, McpInputError } from './schema.js'
import { deleteRecord, saveAssessment, saveGoal, saveModule, saveSemester, saveTask, type Input } from './records.js'
import { studyPlanView, sessionViews, timerView, setStudyPlan, saveLearningSession, deleteLearningSession, controlStudyTimer } from './study.js'
import { berlinClock, calendarEvents, changeOccurrence, deleteEvent, eventView, recordVisit, saveEvent } from './calendar.js'
export { visibleTools, McpInputError } from './schema.js'

function page<T>(items:T[],i:Input){
  const offset=i.offset??0,end=offset+(i.limit??50)
  return {items:items.slice(offset,end),total:items.length,nextOffset:end<items.length?end:null}
}
function taskView(t:StudyTask){
  const {id,moduleId,title,dueDate,dueTime,completedAt}=t
  return {kind:'task',id,moduleId,title,dueDate,dueTime,completedAt,completed:!!completedAt}
}
function assessmentView(a:Assessment,all:Assessment[]){
  const {id,moduleId,semesterId,title,date,from,to,type,completed,weight,componentId}=a
  return {kind:type,id,moduleId,semesterId,title,date,from,to,componentId,weight,selected:selectedAssessment(a,all),completed:!!completed}
}
function list(name:string,d:AppData,i:Input,visits:boolean){
  if(name==='uniflow_list_study_plan'){
    const {bundles,...rest}=studyPlanView(d,i)
    return {...rest,...page(bundles,i)}
  }
  if(name==='uniflow_list_learning_sessions')return {...page(sessionViews(d,i),i),timer:timerView(d)}
  if(name==='uniflow_list_modules')return page(d.modules.map(({id,degreeId,name,shortName,credits,status,semesterIds,hidden,counted,color})=>
    ({id,degreeId,name,shortName,credits,status,semesterIds,hidden,counted,color})),i)
  if(name==='uniflow_list_semesters')return page(d.semesters.map(({id,degreeId,name,start,end,lectureEnd,archived})=>
    ({id,degreeId,name,start,end,lectureEnd,archived,active:id===d.activeSemesterId})),i)
  if(name==='uniflow_list_goals')return page((d.creditGoals||[]).filter(g=>!i.degreeId||g.degreeId===i.degreeId).map(({id,degreeId,name,targetCredits,moduleIds})=>{
    const assigned=d.modules.filter(m=>m.degreeId===degreeId&&moduleIds.includes(m.id))
    const sum=(...states:string[])=>assigned.reduce((n,m)=>n+(states.includes(m.status)?m.credits:0),0)
    return {id,degreeId,name,targetCredits,moduleIds,earnedCredits:sum('passed','recognized'),currentCredits:sum('current')}
  }),i)
  const matches=(a:{moduleId:string;semesterId?:string})=>(!i.moduleId||a.moduleId===i.moduleId)&&
    (!i.semesterId||(a.semesterId?a.semesterId===i.semesterId:d.modules.some(m=>m.id===a.moduleId&&m.semesterIds.includes(i.semesterId!))))
  if(i.kind==='events')return page(d.offerings.filter(matches).map(eventView),i)
  const tasks=(d.studyTasks||[]).filter(matches).map(taskView)
  if(i.kind==='tasks')return page(tasks,i)
  const assessments=d.assessments.filter(matches).map(a=>assessmentView(a,d.assessments))
  if(name==='uniflow_list_entries')return page(assessments.filter(a=>a.kind===(i.kind==='exams'?'exam':'homework')),i)
  const items=[...calendarEvents(d,i,visits),...assessments,...tasks.map(t=>({...t,date:t.dueDate||'',from:t.dueTime}))]
    .filter(row=>row.date>=i.start!&&row.date<=i.end!)
    .sort((a,b)=>a.date.localeCompare(b.date)||(a.from||'').localeCompare(b.from||''))
  return page(items,i)
}
function change(name:string,d:AppData,i:Input){
  switch(name){
    case 'uniflow_set_study_plan':return setStudyPlan(d,i)
    case 'uniflow_save_learning_session':return saveLearningSession(d,i)
    case 'uniflow_delete_learning_session':return deleteLearningSession(d,i)
    case 'uniflow_study_timer':return controlStudyTimer(d,i)
    case 'uniflow_save_module':return saveModule(d,i)
    case 'uniflow_save_semester':return saveSemester(d,i)
    case 'uniflow_save_goal':return saveGoal(d,i)
    case 'uniflow_save_task':return saveTask(d,i)
    case 'uniflow_save_assessment':return saveAssessment(d,i)
    case 'uniflow_save_event':return saveEvent(d,i)
    case 'uniflow_change_occurrence':return changeOccurrence(d,i)
    case 'uniflow_record_visit':return recordVisit(d,i)
    case 'uniflow_delete':return i.kind==='event'?deleteEvent(d,i):deleteRecord(d,i)
    default:throw new McpInputError('Unknown action.')
  }
}
export async function callMcpTool(grant:McpGrant,name:string,args:unknown){
  const tool=tools.find(t=>t.name===name)
  check(tool&&grant.scopes.includes(tool.scope),'Unknown tool or missing permission. Reconnect for planning access.')
  const input:Input=parseInput(tool,args)
  const db=mcpDatabase()
  const {data,error}=await db.from('private_workspaces').select('payload,updated_at').eq('user_id',grant.user_id).maybeSingle()
  if(error)throw error
  const d=data?.payload as AppData
  check(d?.version===2&&[d.degrees,d.semesters,d.modules,d.offerings,d.assessments].every(Array.isArray),'Open UniFlow and sync your workspace first.')
  const previous=d.lastUpdate??0,canWrite=grant.scopes.includes('workspace:write')
  if(tool.scope==='workspace:read')return {revision:previous,activeDegreeId:d.activeDegreeId,activeSemesterId:d.activeSemesterId,canWrite,
    ...list(name,d,input,canWrite)}
  const next=structuredClone(d)
  if(tool.scope==='workspace:propose'){
    if(input.kind==='task'){
      check(input.to===undefined&&input.from===undefined,'Draft tasks accept a date only.')
      saveTask(next,{...input,dueDate:input.date})
    }else if(input.kind==='event')saveEvent(next,input)
    else saveAssessment(next,input)
    return {saved:false,draft:input,revision:previous}
  }
  check(canWrite&&grant.scopes.includes('workspace:read'),'Planning permission required.')
  check(input.revision===previous,'Workspace changed. List current records and reconsider the change.')
  check(!d.alternatives?.length,'Open UniFlow to migrate legacy alternatives before editing.')
  const id=change(name,next,input)
  const revision=Math.max(Date.now(),previous+1)
  const payload={...applyScoreAwards(d,next,berlinClock().date),lastUpdate:revision,plannerRevision:revision}
  const {data:saved,error:saveError}=await db.rpc('uniflow_mcp_commit',{
    p_token:grant.id,p_owner:grant.user_id,p_updated:data!.updated_at,p_previous:previous,p_payload:payload
  })
  if(saveError)throw saveError
  check(saved===true,'Concurrent update or revoked connection. Read the current state before trying again.')
  return {saved:true,id,revision,action:name,kind:input.kind,origin:input.origin,scope:input.scope}
}
