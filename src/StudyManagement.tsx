import {useEffect,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft,Pencil,Plus,Trash2} from 'lucide-react'
import {semesterFromStart,uid,type AppData,type CreditGoal,type Semester,type StudyModule} from './model'
import UniflowPicker from './UniflowPicker'

export type WorkspaceChange=(update:(data:AppData)=>AppData)=>void
export function SemesterAssignment({module,data,onChange,onMutate}:{module:StudyModule;data:AppData;onChange:(module:StudyModule)=>void;onMutate:WorkspaceChange}){
  const [creating,setCreating]=useState(false),[year,setYear]=useState(String(new Date().getFullYear())),[season,setSeason]=useState('winter')
  const current=data.semesters.find(item=>item.id===data.activeSemesterId)
  if(module.status==='current')return <label>Semester<input data-ui="field-1" readOnly value={current?.name||'Aktuell ausgewähltes Semester'}/></label>
  return <div className="study-semester"><label>{module.status==='passed'?'Abgeschlossen im Semester':'Semester'}<UniflowPicker label="Semester zuordnen" value={module.semesterIds[0]||''} onChange={id=>onChange({...module,semesterIds:id?[id]:[]})} options={[{value:'',label:'Keine Angabe'},...data.semesters.filter(item=>item.degreeId===module.degreeId).sort((a,b)=>b.start.localeCompare(a.start)).map(item=>({value:item.id,label:item.name}))]}/></label><button data-ui="button-2" type="button" onClick={()=>setCreating(value=>!value)}>+ Anderes Semester</button>{creating&&<div className="study-semester-create"><UniflowPicker label="Semesterart" value={season} onChange={setSeason} options={[{value:'winter',label:'Wintersemester'},{value:'summer',label:'Sommersemester'}]}/><label>Startjahr<input data-ui="field-1" type="number" min="1900" max="2200" value={year} onChange={event=>setYear(event.target.value)}/></label><button data-ui="button-2" type="button" onClick={()=>{const parsed=Number(year);if(!Number.isInteger(parsed)||parsed<1900||parsed>2200)return;const dates=semesterFromStart(`${parsed}-${season==='winter'?'10':'04'}-01`);const existing=data.semesters.find(item=>item.degreeId===module.degreeId&&item.start===dates.start);const next:Semester=existing||{...dates,id:uid(),degreeId:module.degreeId,archived:false};onMutate(workspace=>({...workspace,semesters:workspace.semesters.some(item=>item.id===next.id)?workspace.semesters:[...workspace.semesters,next]}));onChange({...module,semesterIds:[next.id]});setCreating(false)}}>Semester übernehmen</button></div>}</div>
}

function GoalEditorPage({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  const panel=useRef<HTMLElement>(null)
  const close=useRef(onClose)
  close.current=onClose
  useEffect(()=>{
    const previousFocus=document.activeElement as HTMLElement|null
    const overflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    panel.current?.querySelector<HTMLInputElement>('input')?.focus()
    const back=(event:Event)=>{
      if(document.querySelector('.uf-picker-backdrop'))return
      const detail=(event as CustomEvent<{handled:boolean}>).detail
      if(detail?.handled)return
      if(detail)detail.handled=true
      close.current()
    }
    const key=(event:KeyboardEvent)=>{
      if(document.querySelector('.uf-picker-backdrop'))return
      if(event.key==='Escape'){event.stopPropagation();close.current()}
      if(event.key==='Tab'){
        const fields=Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),[tabindex="0"]')||[]).filter(item=>item.getClientRects().length)
        const first=fields[0],last=fields[fields.length-1]
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
      }
    }
    window.addEventListener('uniflow-back',back,true)
    window.addEventListener('keydown',key)
    return()=>{document.body.style.overflow=overflow;window.removeEventListener('uniflow-back',back,true);window.removeEventListener('keydown',key);previousFocus?.focus()}
  },[])
  return createPortal(<section ref={panel} className="goal-editor-page" role="dialog" aria-modal="true" aria-label={title}><header><button data-ui="glass-icon" type="button" aria-label="Zurück zu den Zielen" onClick={onClose}><ArrowLeft size={20}/></button><h1>{title}</h1></header><div className="goal-editor-content profile-goals">{children}</div></section>,document.body)
}

export function GoalManager({data,onMutate}:{data:AppData;onMutate:WorkspaceChange}){
  const [draft,setDraft]=useState<CreditGoal|null>(null)
  const [pendingDelete,setPendingDelete]=useState<string|null>(null)
  const save=()=>{if(!draft||!draft.name.trim()||!Number.isFinite(draft.targetCredits)||draft.targetCredits<=0)return;onMutate(workspace=>({...workspace,creditGoals:[...(workspace.creditGoals||[]).filter(item=>item.id!==draft.id),{...draft,name:draft.name.trim()}]}));setDraft(null)}
  if(draft)return <GoalEditorPage title={(data.creditGoals||[]).some(goal=>goal.id===draft.id)?'Ziel bearbeiten':'Neues Ziel'} onClose={()=>setDraft(null)}><form className="study-goal-form" onSubmit={event=>{event.preventDefault();save()}}><label>Zielname<input data-ui="field-1" autoFocus value={draft.name} onChange={event=>setDraft({...draft,name:event.target.value})} placeholder="z. B. Grundlagen abschließen" required/></label><label>Leistungspunkte<input data-ui="field-1" type="number" min="0.5" step="0.5" value={draft.targetCredits||''} onChange={event=>setDraft({...draft,targetCredits:Number(event.target.value)})} required/></label><fieldset><legend>Diese Module zählen zum Ziel</legend>{data.modules.filter(item=>item.degreeId===draft.degreeId).map(module=><label className="goal-module-choice" key={module.id}><input data-ui="select-3" type="checkbox" checked={draft.moduleIds.includes(module.id)} onChange={event=>setDraft({...draft,moduleIds:event.target.checked?[...draft.moduleIds,module.id]:draft.moduleIds.filter(id=>id!==module.id)})}/><span><strong>{module.name}</strong><small>{module.credits} LP</small></span></label>)}</fieldset><div className="goal-form-actions"><button data-ui="button-1" type="submit">Ziel speichern</button><button data-ui="button-2" type="button" onClick={()=>setDraft(null)}>Abbrechen</button></div></form></GoalEditorPage>
  return <div className="profile-goals">{data.degrees.map(degree=>{const earned=data.modules.filter(module=>module.degreeId===degree.id&&module.counted&&['passed','recognized'].includes(module.status)).reduce((sum,module)=>sum+module.credits,0);return <article className="goal-summary" key={degree.id}><h2>{degree.name}</h2><strong>{earned}<small> / {degree.targetCredits} LP</small></strong><progress value={earned} max={degree.targetCredits||1}/></article>})}{(data.creditGoals||[]).map(goal=>{const earned=data.modules.filter(module=>goal.moduleIds.includes(module.id)&&module.counted&&['passed','recognized'].includes(module.status)).reduce((sum,module)=>sum+module.credits,0),editing=()=>{setPendingDelete(null);setDraft({...goal,moduleIds:[...goal.moduleIds]})};return <article className="goal-custom" key={goal.id}><button data-ui="special-6" className="goal-main" onClick={editing} aria-label={`${goal.name} bearbeiten`}><h2>{goal.name}</h2><strong>{earned}<small> / {goal.targetCredits} LP</small></strong><progress value={earned} max={goal.targetCredits||1}/></button><div className="goal-actions"><button data-ui="button-2" onClick={editing} aria-label={`${goal.name} bearbeiten`} title="Bearbeiten"><Pencil size={15}/></button><button data-ui="button-5" className="goal-delete" onClick={()=>setPendingDelete(current=>current===goal.id?null:goal.id)} aria-label={`${goal.name} löschen`} aria-expanded={pendingDelete===goal.id} title="Löschen"><Trash2 size={15}/></button></div>{pendingDelete===goal.id&&<div className="goal-delete-confirm"><span>Ziel wirklich löschen?</span><button data-ui="button-2" onClick={()=>setPendingDelete(null)}>Behalten</button><button data-ui="button-2" onClick={()=>{onMutate(workspace=>({...workspace,creditGoals:(workspace.creditGoals||[]).filter(item=>item.id!==goal.id)}));setPendingDelete(null);if(draft?.id===goal.id)setDraft(null)}}>Löschen</button></div>}</article>})}<button data-ui="button-2" className="goal-add" onClick={()=>{setPendingDelete(null);setDraft({id:uid(),degreeId:data.activeDegreeId,name:'',targetCredits:30,moduleIds:data.modules.filter(item=>item.degreeId===data.activeDegreeId).map(item=>item.id)})}}><Plus size={16}/><span>Eigenes Ziel</span></button></div>
}
