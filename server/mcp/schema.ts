import type { McpScope } from './access.js'

export class McpInputError extends Error {}
export function requireInput(condition: unknown, message: string): asserts condition {
  if (!condition) throw new McpInputError(message)
}
type Field = {
  type: 'string'|'integer'|'number'|'boolean'|'array'
  description?: string
  enum?: string[]
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  items?: Field
  maxItems?: number
  uniqueItems?: boolean
  pattern?: string
}
const str=(maxLength=200,minLength=1):Field=>({type:'string',minLength,maxLength})
const choice=(...values:string[]):Field=>({type:'string',enum:values})
const integer=(minimum:number,maximum=Number.MAX_SAFE_INTEGER):Field=>({type:'integer',minimum,maximum})
const flag:Field={type:'boolean'}
const id=str(100), ids:Field={type:'array',items:id,uniqueItems:true,maxItems:300}
const date:Field={...str(10),pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'}
const from:Field={...str(5,0),pattern:'^(([01][0-9]|2[0-3]):[0-5][0-9])?$'}
const to:Field={...from,pattern:'^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)?$'}
const due:Field={...date,minLength:0,pattern:'^([0-9]{4}-[0-9]{2}-[0-9]{2})?$'}
const detail={includePrivate:flag}
const note=str(5000,0)
const lessonKey=str(500)
const keys:Field={type:'array',items:lessonKey,maxItems:300,uniqueItems:true}
const page={offset:integer(0),limit:integer(1,100)}
const revision={...integer(0),description:'Latest revision from any list or saved result. Re-read after a conflict.'}
const ref={id,revision}
const entry={moduleId:id,semesterId:id,title:str(),date:due,from,to}
const scope=choice('single','future')
const occurrence={revision,eventId:id,origin:{...date,description:'Original recurrence date from list_calendar, even if moved.'}}
const read='workspace:read',write='workspace:write'
function tool(short:string,scope:McpScope,description:string,properties:Record<string,Field>,required:string[]=[]) {
  const mutates=scope===write
  return {name:'uniflow_'+short,scope,description,
    inputSchema:{type:'object',properties,required:mutates?['revision',...required]:required,additionalProperties:false},
    annotations:{readOnlyHint:!mutates,destructiveHint:mutates,idempotentHint:!mutates,openWorldHint:false}}
}
const save='Omit id to create, supply id to patch only provided fields. '
export const tools=[
  tool('list_modules',read,'List modules, credits, status and semester assignments. Set includePrivate for grades after extended consent. Cover contents are never returned.',{...page,...detail}),
  tool('list_semesters',read,'List semesters, degree IDs and current selection.',page),
  tool('list_goals',read,'List credit goals with assigned modules and earned/current credits.',{...page,degreeId:id}),
  tool('list_entries',read,'List series definitions, exam attempts, homework or tasks. For actual dates and alternatives use list_calendar. Use includePrivate for notes and meeting URLs.',
    {...page,...detail,kind:choice('events','exams','homework','tasks'),moduleId:id,semesterId:id},['kind']),
  tool('list_calendar',read,'Expand up to 62 inclusive local days with exam dates, deadlines, tasks, event origins, cancellations, inactive alternatives and overlaps. Visit ratings require planning access. Set includePrivate for meeting URLs.',
    {...page,...detail,start:date,end:date,moduleId:id,semesterId:id},['start','end']),
  tool('prepare_entry','workspace:propose','Validate an unsaved draft. Use a save tool to persist it.',
    {...entry,kind:choice('event','exam','homework','task')},['kind','moduleId','title']),
  tool('list_study_plan',read,'Read generated study bundles for an inclusive date range (up to 62 days), plan preferences and the current timer. The plan is generated from today onward.',
    {...page,start:date,end:date},['start','end']),
  tool('list_learning_sessions',read,'List saved learning sessions and the current study timer. Dates are local Berlin dates.',
    {...page,moduleId:id,start:date,end:date}),
  tool('set_study_plan',write,'Update study-plan preferences. Weekdays use Monday=0 through Sunday=6. Window bounds are minutes after midnight. Optional maxMinutesPerDay limits automatic blocks (0 removes the cap).',
    {revision,enabled:flag,weekdays:{type:'array',items:integer(0,6),maxItems:7,uniqueItems:true},windowStart:integer(0,1410),windowEnd:integer(30,1440),windowEndOpen:flag,maxMinutesPerDay:integer(0,1440),excludedDates:{type:'array',items:date,maxItems:300,uniqueItems:true}}),
  tool('save_learning_session',write,save+'Create with moduleId, date and duration in minutes. Edit saved sessions by id. Optional kind, rating, lesson keys and scheduledKey (fixed calendar block ID).',
    {...ref,scheduledKey:id,moduleId:id,date,duration:{type:'number',minimum:0.01,maximum:1440},sessionKind:choice('review','exam'),sessionRating:choice('understood','partial','struggling'),lessonKeys:keys}),
  tool('delete_learning_session',write,'Delete a saved learning session and reverse its study-minute points. Confirm the exact session first.',
    ref,['id']),
  tool('study_timer',write,'Control the shared study timer. Start requires moduleId; pause, resume, finish and discard require timer id. Finish saves a session with the supplied rating. Provide lessonKeys, sessionKind or scheduledKey when finishing. Discard removes the timer without saving.',
    {...ref,scheduledKey:id,lessonKeys:keys,sessionKind:choice('review','exam'),action:choice('start','pause','resume','finish','discard'),moduleId:id,targetMinutes:integer(1,1440),sessionRating:choice('understood','partial','struggling')},['action']),
  tool('save_semester',write,save+'Create with name, start, lectureEnd, end. Defaults to active degree. Activate with activate:true.',
    {...ref,degreeId:id,name:str(),start:date,end:date,lectureEnd:date,archived:flag,activate:flag}),
  tool('save_module',write,save+'Create with name and credits. semesterIds replaces assignments. Extended access supports grade (1–5 or empty), coverImage (JPEG, PNG or WebP data URI, empty clears) or copyCoverFrom module ID.',
    {...ref,grade:str(16,0),coverImage:str(220000,0),copyCoverFrom:id,degreeId:id,name:str(),shortName:str(30),credits:{type:'number',minimum:0,maximum:999},status:choice('open','planned','current','passed','failed','recognized'),
      counted:flag,hidden:flag,semesterIds:ids,color:{...str(7),pattern:'^#[a-fA-F0-9]{6}$'}}),
  tool('save_goal',write,save+'Create a credit goal with name and targetCredits. moduleIds replaces its module list.',
    {...ref,degreeId:id,name:str(),targetCredits:integer(1,10000),moduleIds:ids}),
  tool('save_task',write,save+'Create with moduleId and title. completed marks done or reopens. Empty dueDate or dueTime clears it.',
    {...ref,note,moduleId:id,title:str(),dueDate:due,dueTime:from,completed:flag}),
  tool('save_assessment',write,save+'Create with kind, moduleId, title and date (optional for homework). from is the deadline time for homework. Empty date/time clears an optional field. completed marks done or reopens. alternativeOf links a new exam to another attempt. choose:true selects this exam.',
    {...ref,note,...entry,kind:choice('exam','homework'),alternativeOf:id,choose:flag,completed:flag,weight:{type:'number',minimum:0,maximum:100}},['kind']),
  tool('save_event',write,save+'Edit the whole series. Create with moduleId, title, date, from. Each new alternativeOf references a source event. sameGroup:true adds a slot to that same option. For exceptions or group switches use change_occurrence. For a personal event set personal=true and omit moduleId.',
    {...ref,personal:flag,...entry,date,category:str(100),room:str(200,0),organizer:str(200,0),onlineLink:str(1500,0),importance:choice('low','normal','high'),recurrence:choice('once','weekly','biweekly'),endDate:date,alternativeOf:id,sameGroup:flag,selected:flag}),
  tool('change_occurrence',write,'Default scope single. Move to date/from/to, cancel (Ausfall), restore a cancellation, undo a single exception, pause/resume selection, or switch to a listed targetEventId and targetOrigin. keepBoth retains both. A future switch affects matching weeks.',
    {...occurrence,action:choice('move','cancel','restore','undo','pause','resume','switch'),scope,date,from,to,targetEventId:id,targetOrigin:date,keepBoth:flag},['eventId','origin','action']),
  tool('record_visit',write,'Record actual attendance and/or understanding after class starts. Distinct from calendar selection. clear removes the check-in. Rating none clears understanding only.',
    {...occurrence,attended:flag,rating:choice('understood','partial','struggling','none'),clear:flag},['eventId','origin']),
  tool('delete',write,'Permanently delete one identified item. For event series specify scope: single, future (both require origin), or entire. For a cancellation use change_occurrence. Semester deletion requires moving or removing linked entries first. Confirm the exact deletion with the user.',
    {...ref,kind:choice('semester','module','goal','event','exam','homework','task'),scope:choice('single','future','entire'),origin:date},['kind','id'])
]
export const extraTools=[
  tool('list_degrees',read,'Degree details, counted credits and credit-weighted grade averages for passed or recognized modules.',page),
  tool('save_degree',write,save+'Create with name, level, university, targetCredits. Activate with an unarchived semesterId.',
    {...ref,name:str(),level:str(80),university:str(),targetCredits:integer(1,10000),studyStartSemester:str(80,0),activate:flag,semesterId:id}),
  tool('delete_degree',write,'Delete a confirmed empty, inactive degree.',ref,['id']),
  tool('list_lessons',read,'All lessons with topic, attendance, understanding, progress, difficulty, pending reviews and exam scope. Defaults to active semester.',
    {...page,moduleId:id,semesterId:id,examId:id}),
  tool('set_lesson',write,'Set difficulty, review=true to repeat, review=false to clear, title to rename a topic or empty to clear. Set included with examId for exam scope.',
    {revision,lessonKey,difficulty:choice('easy','medium','hard'),review:flag,included:flag,examId:id,title:str(240,0)},['lessonKey']),
  tool('save_study_block',write,save+'Create with moduleId, date, from, to. To move an automatic item, specify its lessonKey, target and examId. Fixed blocks are calendar events. Delete via delete kind event scope entire.',
    {...ref,lessonKey,target:integer(2,4),examId:id,semesterId:id,moduleId:id,title:str(),date,from,to}),
  tool('save_task_series',write,'Create independent recurring tasks with an inclusive endDate. For updates specify an existing task id and scope single, future or entire. Use save_task for an individual completion.',
    {...ref,moduleId:id,title:str(),dueDate:date,dueTime:from,endDate:date,repeat:choice('daily','weekly','biweekly','monthly'),note,scope:choice('single','future','entire')}),
  tool('delete_task_series',write,'Confirm task and extent before removing occurrences from a task series.',{...ref,scope:choice('single','future','entire')},['id','scope']),
  tool('get_statistics',read,'Module scores, daily goal, streak, learning minutes, attendance and Uni-Routine for a Berlin week. Defaults to current week.',{moduleId:id,date}),
  tool('list_activity',read,'Paginated score history including reversals. Filter by module and Berlin dates.',{...page,moduleId:id,start:date,end:date}),
  tool('set_daily_goal',write,'Set daily score target in points.',{revision,dailyScoreGoal:integer(1,100000)},['dailyScoreGoal']),
  tool('batch',write,'Atomically run 1–40 changes in order. Each operations entry is a JSON string {"tool":"uniflow_save_task","args":{...}} without revision. Use dryRun=true to preview. Confirm deletions and series scope. No nested batches or undo.',
    {revision,dryRun:flag,operations:{type:'array',items:str(260000),maxItems:40}},['operations']),
  tool('undo_batch',write,'Undo only the last confirmed batch on this connection, within 30 minutes and before any other save. Supply its exact revision.',{revision})
]
export const availableTools=(extended=false)=>extended?[...tools,...extraTools]:tools
// A full planner can also preview an entry without saving it.
export const permits=(scopes:McpScope[],scope:McpScope,extended=false)=>scopes.includes(scope)||
  (extended&&scope==='workspace:propose'&&scopes.includes('workspace:write')&&scopes.includes('workspace:read'))
export const visibleTools=(scopes:McpScope[],extended=false)=>availableTools(extended&&scopes.includes('workspace:write')).filter(t=>permits(scopes,t.scope,extended)).map(({scope:_,...t})=>t)
function validate(field:Field,value:unknown,key:string):unknown {
  const error='Invalid '+key+'.'
  if(field.type==='array'){
    requireInput(Array.isArray(value)&&value.length<=field.maxItems!,error)
    const result=value.map(v=>validate(field.items!,v,key))
    if(field.uniqueItems)requireInput(new Set(result).size===result.length,error)
    return result
  }
  if(field.type==='string'){
    requireInput(typeof value==='string',error)
    const s=value.trim()
    requireInput(s.length>=(field.minLength??0)&&s.length<=(field.maxLength??200)&&!s.includes('\0'),error)
    if(field.enum)requireInput(field.enum.includes(s),error)
    if(field.pattern)requireInput(new RegExp(field.pattern).test(s),error)
    if(s&&field.pattern?.includes('[0-9]{4}')){
      const time=Date.parse(s+'T12:00:00Z')
      requireInput(Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===s,error)
    }
    return s
  }
  if(field.type==='boolean')requireInput(typeof value==='boolean',error)
  else requireInput(typeof value==='number'&&Number.isFinite(value)&&value>=field.minimum!&&value<=field.maximum!&&(field.type!=='integer'||Number.isSafeInteger(value)),error)
  return value
}
export function parseInput(tool:typeof tools[number],args:unknown){
  requireInput(args&&typeof args==='object'&&!Array.isArray(args),'Arguments must be an object.')
  const {properties,required}=tool.inputSchema
  const parsed:Record<string,unknown>=Object.create(null)
  for(const [key,value] of Object.entries(args)){
    requireInput(Object.prototype.hasOwnProperty.call(properties,key),'Unknown argument: '+key)
    parsed[key]=validate(properties[key],value,key)
  }
  for(const key of required)requireInput(parsed[key]!==undefined,'Missing '+key+'.')
  return parsed
}
