import {useHeaderScrollHidden} from './useHeaderScrollHidden'
import {Flame,Settings} from 'lucide-react'
import {streakCount} from './streaks'
export default function StudyUtilities({days,onProfile,onStreak,name,degree,showStreak=false,hideOnScroll=true}:{showStreak?:boolean;hideOnScroll?:boolean;days?:string[];onProfile:()=>void;onStreak:()=>void;name?:string;degree?:string}){
  const hidden=useHeaderScrollHidden(hideOnScroll&&!name)
  const streak=streakCount(days)
  return <div inert={!name&&hidden} className={'mlh-utility'+(name?' sidebar-identity':'')+(!name&&hidden?' is-scroll-hidden':'')}><button data-ui="glass-icon" onClick={onProfile} aria-label="Einstellungen" title="Einstellungen"><Settings size={21}/>{name&&<span className="sidebar-identity-text"><strong>{name}</strong><small>{degree}</small></span>}</button>{showStreak&&<button data-ui="special-4" className={'mlh-streak'+(streak>=7?' is-purple':'')} onClick={onStreak} aria-label={`${streak} Tage Streak`}><Flame size={22}/><strong>{streak}</strong>{streak>=7&&<small>1,5×</small>}</button>}</div>
}
