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
  tool('list_modules',read,'List modules, credits, status and semester assignments. No grades, notes or covers.',page),
  tool('list_semesters',read,'List semesters, degree IDs and current selection.',page),
  tool('list_goals',read,'List credit goals with assigned modules and earned/current credits.',{...page,degreeId:id}),
  tool('list_entries',read,'List series definitions, exam attempts, homework or tasks. For actual dates and alternatives use list_calendar.',
    {...page,kind:choice('events','exams','homework','tasks'),moduleId:id,semesterId:id},['kind']),
  tool('list_calendar',read,'Expand up to 62 inclusive local days with exam dates, deadlines, tasks, event origins, cancellations, inactive alternatives and overlaps. Visit ratings require planning access.',
    {...page,start:date,end:date,moduleId:id,semesterId:id},['start','end']),
  tool('prepare_entry','workspace:propose','Validate an unsaved draft. Use a save tool to persist it.',
    {...entry,kind:choice('event','exam','homework','task')},['kind','moduleId','title']),
  tool('list_study_plan',read,'Read generated study bundles for an inclusive date range (up to 62 days), plan preferences and the current timer. The plan is generated from today onward.',
    {...page,start:date,end:date},['start','end']),
  tool('list_learning_sessions',read,'List saved learning sessions and the current study timer. Dates are local Berlin dates.',
    {...page,moduleId:id,start:date,end:date}),
  tool('set_study_plan',write,'Update study-plan preferences. Weekdays use Monday=0 through Sunday=6. Window bounds are minutes after midnight.',
    {revision,enabled:flag,weekdays:{type:'array',items:integer(0,6),maxItems:7,uniqueItems:true},windowStart:integer(0,1410),windowEnd:integer(30,1440),windowEndOpen:flag,excludedDates:{type:'array',items:date,maxItems:300,uniqueItems:true}}),
  tool('save_learning_session',write,save+'Create with moduleId, date and duration in minutes. Edit saved sessions by id. Optional kind, rating and lesson keys.',
    {...ref,moduleId:id,date,duration:{type:'number',minimum:0.01,maximum:1440},sessionKind:choice('review','exam'),sessionRating:choice('understood','partial','struggling'),lessonKeys:ids}),
  tool('delete_learning_session',write,'Delete a saved learning session and reverse its study-minute points. Confirm the exact session first.',
    ref,['id']),
  tool('study_timer',write,'Control the shared study timer. Start requires moduleId; pause, resume, finish and discard require timer id. Finish saves a session with the supplied rating. Discard removes the timer without saving.',
    {...ref,action:choice('start','pause','resume','finish','discard'),moduleId:id,targetMinutes:integer(1,1440),sessionRating:choice('understood','partial','struggling')},['action']),
  tool('save_semester',write,save+'Create with name, start, lectureEnd, end. Defaults to active degree. Activate with activate:true.',
    {...ref,degreeId:id,name:str(),start:date,end:date,lectureEnd:date,archived:flag,activate:flag}),
  tool('save_module',write,save+'Create with name and credits. semesterIds replaces assignments. No grade edits.',
    {...ref,degreeId:id,name:str(),shortName:str(30),credits:{type:'number',minimum:0,maximum:999},status:choice('open','planned','current','passed','failed','recognized'),
      counted:flag,hidden:flag,semesterIds:ids,color:{...str(7),pattern:'^#[a-fA-F0-9]{6}$'}}),
  tool('save_goal',write,save+'Create a credit goal with name and targetCredits. moduleIds replaces its module list.',
    {...ref,degreeId:id,name:str(),targetCredits:integer(1,10000),moduleIds:ids}),
  tool('save_task',write,save+'Create with moduleId and title. completed marks done or reopens. Empty dueDate or dueTime clears it.',
    {...ref,moduleId:id,title:str(),dueDate:due,dueTime:from,completed:flag}),
  tool('save_assessment',write,save+'Create with kind, moduleId, title and date (optional for homework). from is the deadline time for homework. Empty date/time clears an optional field. completed marks done or reopens. alternativeOf links a new exam to another attempt. choose:true selects this exam.',
    {...ref,...entry,kind:choice('exam','homework'),alternativeOf:id,choose:flag,completed:flag,weight:{type:'number',minimum:0,maximum:100}},['kind']),
  tool('save_event',write,save+'Edit the whole series. Create with moduleId, title, date, from. Each new alternativeOf references a source event. sameGroup:true adds a slot to that same option. For exceptions or group switches use change_occurrence.',
    {...ref,...entry,date,category:str(100),room:str(200,0),organizer:str(200,0),onlineLink:str(1500,0),importance:choice('low','normal','high'),recurrence:choice('once','weekly','biweekly'),endDate:date,alternativeOf:id,sameGroup:flag,selected:flag}),
  tool('change_occurrence',write,'Default scope single. Move to date/from/to, cancel (Ausfall), restore a cancellation, undo a single exception, pause/resume selection, or switch to a listed targetEventId and targetOrigin. keepBoth retains both. A future switch affects matching weeks.',
    {...occurrence,action:choice('move','cancel','restore','undo','pause','resume','switch'),scope,date,from,to,targetEventId:id,targetOrigin:date,keepBoth:flag},['eventId','origin','action']),
  tool('record_visit',write,'Record actual attendance and/or understanding after class starts. Distinct from calendar selection. clear removes the check-in. Rating none clears understanding only.',
    {...occurrence,attended:flag,rating:choice('understood','partial','struggling','none'),clear:flag},['eventId','origin']),
  tool('delete',write,'Permanently delete one identified item. For event series specify scope: single, future (both require origin), or entire. For a cancellation use change_occurrence. Semester deletion requires moving or removing linked entries first. Confirm the exact deletion with the user.',
    {...ref,kind:choice('semester','module','goal','event','exam','homework','task'),scope:choice('single','future','entire'),origin:date},['kind','id'])
]
export const visibleTools=(scopes:McpScope[])=>tools.filter(t=>scopes.includes(t.scope)).map(({scope:_,...t})=>t)
function validate(field:Field,value:unknown,key:string):unknown {
  const error='Invalid '+key+'.'
  if(field.type==='array'){
    requireInput(Array.isArray(value)&&value.length<=field.maxItems!,error)
    const result=value.map(v=>validate(field.items!,v,key))
    requireInput(new Set(result).size===result.length,error)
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
  const parsed:Record<string,unknown>={}
  for(const [key,value] of Object.entries(args)){
    requireInput(Object.prototype.hasOwnProperty.call(properties,key),'Unknown argument: '+key)
    parsed[key]=validate(properties[key],value,key)
  }
  for(const key of required)requireInput(parsed[key]!==undefined,'Missing '+key+'.')
  return parsed
}
