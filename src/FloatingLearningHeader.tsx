import {useEffect,useState} from 'react'
import {ArrowLeft} from 'lucide-react'

export default function FloatingLearningHeader({moduleId,title,points,onBack,onHistory}:{moduleId:string;title:string;points:number;onBack:()=>void;onHistory:()=>void}){
  const [sectionTitle,setSectionTitle]=useState(title)
  useEffect(()=>{
    const scroller=document.querySelector<HTMLElement>('.mlh-module-open')
    let frame=0
    const update=()=>{
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>{
        const edge=scroller?.getBoundingClientRect().top||0
        let current=title
        scroller?.querySelectorAll<HTMLElement>('.mlh-next>header h2,.semester-overview-heading h3,[data-learning-heading]').forEach(heading=>{
          if(heading.getBoundingClientRect().top<=edge+36)current=heading.textContent?.trim()||title
        })
        setSectionTitle(current)
      })
    }
    update();scroller?.addEventListener('scroll',update,{passive:true})
    return()=>{cancelAnimationFrame(frame);scroller?.removeEventListener('scroll',update)}
  },[moduleId,title])
  return <header className="learning-fixed-header"><button data-ui="glass-icon" type="button" aria-label="Zur Modulübersicht" onClick={onBack}><ArrowLeft size={20}/></button><div className="learning-fixed-copy"><h1 id="learning-module-title" title={title}>{sectionTitle}</h1><button data-ui="score-caption" id="learning-module-score" type="button" onClick={onHistory}>{points.toLocaleString('de-DE')} Punkte</button></div></header>
}

