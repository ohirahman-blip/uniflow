import {useSwipeToDismiss} from './useSwipeToDismiss'
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft,ChevronRight,GraduationCap,Layers2,Plus,Settings,UserRound,X} from 'lucide-react'
import AiConnectionPreparation from './AiConnectionPreparation'
import {collectSettingsPages,settingsPages,type SettingsPageId,type SettingsPageEntry} from './settings-pages'
import UniflowPicker from './UniflowPicker'
import {semesterNumber,type AppData,type StudyModule} from './model'
type Section='modules'|'settings'|'account'|'study'
type ModuleSort='semester'|'semester-desc'|'name'
export default function ProfileOverlay({initialSection='home',data,accountSettings,studySettings,onClose,onModule,onProfileChange,onCreateModule}:{initialSection?:'home'|'modules';data:AppData;onCreateModule:()=>void;accountSettings:ReactNode;studySettings:ReactNode;onClose:()=>void;onModule:(module:StudyModule)=>void;onProfileChange:(name:string)=>void}){
  const [section,setSection]=useState<Section>(initialSection==='modules'?'modules':'settings')
  const [settingsPage,setSettingsPage]=useState<SettingsPageId|null>(null)
  const [moduleStatus,setModuleStatus]=useState<'all'|StudyModule['status']>('all')
  const [moduleSemester,setModuleSemester]=useState('all')
  const [moduleSort,setModuleSort]=useState<ModuleSort>('semester')
  const panel=useRef<HTMLElement>(null)
  const activeDegree=data.degrees.find(item=>item.id===data.activeDegreeId)
  const accountPages:SettingsPageEntry[]=[
    {id:'profile',content:<section className="settings-section"><label className="profile-name"><span>Dein Name</span><input data-ui="field-1" value={data.profile} onChange={event=>onProfileChange(event.target.value)} placeholder="Dein Name"/></label></section>},
    ...collectSettingsPages(accountSettings),
    {id:'connection',content:<AiConnectionPreparation/>}
  ]
  const studyPages=collectSettingsPages(studySettings)
  const currentSettingsPage=(section==='account'?accountPages:studyPages).find(item=>item.id===settingsPage)
  const pageInfo=currentSettingsPage?settingsPages[currentSettingsPage.id]:null
  const PageIcon=pageInfo?.icon
  const goBack=()=>{
    if(settingsPage){setSettingsPage(null);return}
    setSection(section==='modules'?'study':'settings')
  }
  const renderSettingsMenu=(entries:SettingsPageEntry[])=><nav className="settings-page-menu" aria-label="Einstellungen auswählen">{entries.map(entry=>{const {title,icon:Icon}=settingsPages[entry.id];return <button data-ui="settings-category" key={entry.id} type="button" onClick={()=>setSettingsPage(entry.id)}><Icon size={19}/><span>{title}</span><ChevronRight size={15}/></button>})}</nav>
  const degreeSemesters=useMemo(()=>data.semesters.filter(item=>item.degreeId===data.activeDegreeId).sort((a,b)=>a.start.localeCompare(b.start)),[data.activeDegreeId,data.semesters])
  const activeStudyStart=activeDegree?.studyStartSemester||degreeSemesters[0]?.start
  const modulesByDegree=useMemo(()=>data.degrees.map(degree=>{
    const semesterStart=(module:StudyModule)=>module.semesterIds.map(id=>data.semesters.find(item=>item.id===id)?.start).filter((value):value is string=>!!value).sort()[0]||''
    const compareSemester=(a:StudyModule,b:StudyModule)=>{const left=semesterStart(a),right=semesterStart(b);if(!left)return right?1:a.name.localeCompare(b.name,'de');if(!right)return -1;const order=left.localeCompare(right);return (moduleSort==='semester-desc'?-order:order)||a.name.localeCompare(b.name,'de')}
    const modules=data.modules.filter(module=>module.degreeId===degree.id)
      .filter(module=>moduleStatus==='all'||module.status===moduleStatus)
      .filter(module=>moduleSemester==='all'||module.semesterIds.includes(moduleSemester))
      .sort((a,b)=>moduleSort==='name'?a.name.localeCompare(b.name,'de'):compareSemester(a,b))
    return {degree,modules}
  }).filter(group=>group.modules.length),[data.degrees,data.modules,data.semesters,moduleSemester,moduleSort,moduleStatus])
  useEffect(()=>{panel.current?.querySelector('.profile-body')?.scrollTo({top:0});panel.current?.querySelector<HTMLButtonElement>('header button')?.focus()},[section,settingsPage])
  useEffect(()=>{
    const back=(event:Event)=>{
      const detail=(event as CustomEvent<{handled:boolean}>).detail
      if(detail?.handled||document.querySelector('.sheet-backdrop,.uf-picker-backdrop,.module-event-overlay'))return
      if(detail)detail.handled=true
      if(settingsPage)setSettingsPage(null)
      else if(section!=='settings')setSection(section==='modules'?'study':'settings')
      else onClose()
    }
    window.addEventListener('uniflow-back',back,true)
    return()=>window.removeEventListener('uniflow-back',back,true)
  },[settingsPage,section,onClose])
  useSwipeToDismiss(panel,onClose)
  useEffect(()=>{
    const previousFocus=document.activeElement as HTMLElement|null
    panel.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const close=(event:KeyboardEvent)=>{
      if(document.querySelector('.sheet-backdrop,.uf-picker-backdrop,.module-event-overlay'))return
      if(event.key==='Escape'){event.stopPropagation();const detail={handled:false};window.dispatchEvent(new CustomEvent('uniflow-back',{detail}));if(!detail.handled)onClose()}
      if(event.key==='Tab'&&panel.current){
        const fields=Array.from(panel.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]')).filter(element=>element.getClientRects().length>0)
        const first=fields[0],last=fields[fields.length-1]
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
      }
    }
    window.addEventListener('keydown',close)
    const overflow=document.body.style.overflow;document.body.style.overflow='hidden'
    return()=>{window.removeEventListener('keydown',close);document.body.style.overflow=overflow;previousFocus?.focus()}
  },[onClose])
  return createPortal(<div className="profile-backdrop" onPointerDown={event=>{if(event.target===event.currentTarget)onClose()}}><section ref={panel} className="profile-panel" role="dialog" aria-modal="true" aria-label={pageInfo?.title||(section==='modules'?'Module':section==='account'?'Konto':section==='study'?'Module & Semester':'Einstellungen')}>
    <header>{section!=='settings'?<button data-ui="glass-icon" type="button" aria-label="Zurück" onClick={goBack}><ArrowLeft size={20}/></button>:<Settings size={20}/>}<h1>{PageIcon&&<PageIcon size={19} aria-hidden="true"/>}{pageInfo?.title||(section==='modules'?'Module':section==='account'?'Konto':section==='study'?'Module & Semester':'Einstellungen')}</h1><button data-ui="glass-icon" type="button" aria-label="Einstellungen schließen" onClick={onClose}><X size={20}/></button></header>
    <div className="profile-body">
    {section==='settings'&&<nav className="settings-page-menu" aria-label="Einstellungsbereiche">{([{id:'account',icon:UserRound,label:'Konto'},{id:'study',icon:Layers2,label:'Module & Semester'}] as const).map(item=><button data-ui="settings-category" type="button" key={item.id} onClick={()=>{setSettingsPage(null);setSection(item.id)}}><item.icon size={19}/><span>{item.label}</span><ChevronRight size={15}/></button>)}</nav>}
    {currentSettingsPage&&<div key={currentSettingsPage.id} className="settings-screen settings-subpage settings-detail-page">{currentSettingsPage.content}</div>}
    {section==='account'&&!currentSettingsPage&&renderSettingsMenu(accountPages)}
    {section==='study'&&!currentSettingsPage&&<><nav className="settings-page-menu" aria-label="Modulverwaltung"><button data-ui="settings-category" type="button" onClick={()=>setSection('modules')}><Layers2 size={19}/><span>Module</span><ChevronRight size={15}/></button></nav>{renderSettingsMenu(studyPages)}</>}
    {section==='modules'&&<div className="profile-modules">
      <div className="profile-module-toolbar">
        <div className="profile-module-filter-row" aria-label="Module sortieren und filtern">
          <UniflowPicker label="Status filtern" value={moduleStatus} onChange={value=>setModuleStatus(value as typeof moduleStatus)} options={[{value:'all',label:'Alle Status'},{value:'current',label:'Aktuell'},{value:'planned',label:'Geplant'},{value:'open',label:'Offen'},{value:'passed',label:'Bestanden'},{value:'failed',label:'Nicht bestanden'},{value:'recognized',label:'Anerkannt'}]}/>
          <UniflowPicker label="Semester filtern" value={moduleSemester} onChange={setModuleSemester} options={[{value:'all',label:'Alle Semester'},...degreeSemesters.map(item=>{const number=semesterNumber(activeStudyStart,item.start);return {value:item.id,label:number?`${number}. Fachsemester · ${item.name}`:item.name}})]}/>
          <UniflowPicker label="Module sortieren" value={moduleSort} onChange={value=>setModuleSort(value as ModuleSort)} options={[{value:'semester',label:'Semester aufsteigend'},{value:'semester-desc',label:'Semester absteigend'},{value:'name',label:'Name A–Z'}]}/>
        </div>
        <button data-ui="special-6" type="button" className="profile-module-add" aria-label="Modul hinzufügen" title="Modul hinzufügen" onClick={onCreateModule}><Plus size={18}/></button>
      </div>
      {modulesByDegree.map(({degree,modules})=>{const studyStart=degree.studyStartSemester||data.semesters.filter(item=>item.degreeId===degree.id).map(item=>item.start).sort()[0];return <section key={degree.id}><h2><GraduationCap size={16}/>{degree.name}</h2>{modules.map(module=>{const semesters=module.semesterIds.map(id=>{const semester=data.semesters.find(item=>item.id===id);if(!semester)return null;const number=semesterNumber(studyStart,semester.start);return number?`${number}. Semester · ${semester.name}`:semester.name}).filter((value):value is string=>!!value).join(' · ');return <button data-ui="special-6" key={module.id} onClick={()=>onModule(module)}><span><strong>{module.name}</strong><small>{semesters||'Ohne Semester'} · {module.credits} LP</small><small>{module.status==='passed'?'Bestanden':module.status==='recognized'?'Anerkannt':module.status==='failed'?'Nicht bestanden':module.status==='planned'?'Geplant':'Aktuell'}{module.grade?` · Note ${module.grade}`:''}</small></span></button>})}</section>})}
      {modulesByDegree.length===0&&<p className="profile-modules-empty">Keine Module für diese Auswahl.</p>}
    </div>}
</div>
  </section></div>,document.body)
}
