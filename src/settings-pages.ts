import {Children,isValidElement,type ReactNode} from 'react'
import {Bell,BookOpenCheck,CalendarDays,CalendarRange,Database,GraduationCap,Palette,Plug,ShieldCheck,Sparkles,Target,UserRound,Volume2} from 'lucide-react'

export const settingsPages={
  profile:{title:'Profil',icon:UserRound},
  degree:{title:'Studium',icon:GraduationCap},
  admin:{title:'Administration',icon:ShieldCheck},
  ai:{title:'KI-Modus',icon:Sparkles},
  data:{title:'Deine Daten',icon:Database},
  connection:{title:'Deine KI verbinden',icon:Plug},
  semesters:{title:'Semester',icon:CalendarRange},
  credits:{title:'LP-Ziel',icon:Target},
  plan:{title:'Lernplan',icon:BookOpenCheck},
  calendar:{title:'Stundenplan',icon:CalendarDays},
  appearance:{title:'Darstellung',icon:Palette},
  sound:{title:'Sound',icon:Volume2},
  notifications:{title:'Mitteilungen',icon:Bell}
} as const
export type SettingsPageId=keyof typeof settingsPages
export type SettingsPageEntry={id:SettingsPageId;content:ReactNode}

/** Use the existing settings controls as page content without copying their state. */
export function collectSettingsPages(content:ReactNode):SettingsPageEntry[]{
  const entries:SettingsPageEntry[]=[]
  const visit=(nodes:ReactNode)=>Children.forEach(nodes,node=>{
    if(!isValidElement<{children?:ReactNode;'data-settings-page'?:SettingsPageId}>(node))return
    const id=node.props['data-settings-page']
    if(id&&id in settingsPages)entries.push({id,content:node})
    else if(node.props.children)visit(node.props.children)
  })
  visit(content)
  return entries
}
