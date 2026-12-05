import {useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowLeft} from 'lucide-react'

export default function FloatingLearningHeader({moduleId,title,points,onBack,onHistory}:{moduleId:string;title:string;points:number;onBack:()=>void;onHistory:()=>void}){
  const [hidden,setHidden]=useState(false)
  useEffect(()=>{
    const scroller=document.querySelector<HTMLElement>('.mlh-module-open')
    const update=()=>setHidden((scroller?.scrollTop||0)>20)
    update();scroller?.addEventListener('scroll',update,{passive:true})
    return()=>scroller?.removeEventListener('scroll',update)
  },[moduleId])
  return createPortal(<header className="learning-fixed-header"><button data-ui="glass-icon" type="button" aria-label="Zur Modulübersicht" onClick={onBack}><ArrowLeft size={20}/></button><div className={'learning-fixed-copy'+(hidden?' is-hidden':'')} inert={hidden} aria-hidden={hidden}><h1 id="learning-module-title">{title}</h1><button data-ui="score-caption" id="learning-module-score" type="button" onClick={onHistory}>{points.toLocaleString('de-DE')} Punkte</button></div></header>,document.body)
}
