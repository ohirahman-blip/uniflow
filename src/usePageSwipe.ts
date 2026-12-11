import {useEffect,useRef} from 'react'

const pages=['overview','dashboard','calendar','friends'] as const
type SwipePage=typeof pages[number]

export function usePageSwipe(page:string,enabled:boolean,onNavigate:(page:SwipePage)=>void){
  const navigate=useRef(onNavigate)
  const suppressClickUntil=useRef(0)
  navigate.current=onNavigate
  useEffect(()=>{
    if(!enabled||!pages.some(item=>item===page))return
    let gesture:{x:number;y:number;dx:number;locked:boolean;stage:HTMLElement}|null=null
    const reset=()=>{
      gesture?.stage.style.removeProperty('--page-swipe-offset')
      gesture?.stage.classList.remove('is-page-dragging')
      gesture=null
    }
    const start=(event:TouchEvent)=>{
      reset()
      const target=event.target instanceof Element?event.target:null,touch=event.touches[0]
      if(event.touches.length!==1||!touch||touch.clientX<=28||!target)return
      if(document.querySelector('[aria-modal="true"],.sheet-backdrop,.module-event-overlay,.wallet-context-menu'))return
      if(!target.closest('.app-main,.mobile-navigation')||target.closest('input,textarea,select,[contenteditable="true"],.mlh-module-rail,.uf-picker-popover'))return
      // The timetable and week strip keep their own horizontal navigation.
      // Main tabs can still be swiped on the bottom navigation while in Plan.
      if(target.closest('.calendar-page'))return
      const stage=document.querySelector<HTMLElement>('.uf-page-stage')
      if(stage)gesture={x:touch.clientX,y:touch.clientY,dx:0,locked:false,stage}
    }
    const move=(event:TouchEvent)=>{
      if(!gesture)return
      if(event.touches.length!==1){reset();return}
      const dx=event.touches[0].clientX-gesture.x,dy=event.touches[0].clientY-gesture.y
      if(!gesture.locked){
        if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){reset();return}
        if(Math.abs(dx)<14||Math.abs(dx)<Math.abs(dy)*1.3)return
        gesture.locked=true
        gesture.stage.classList.add('is-page-dragging')
      }
      if(event.cancelable)event.preventDefault()
      const index=pages.indexOf(page as SwipePage),hasNext=dx<0?index<pages.length-1:index>0
      gesture.dx=dx
      gesture.stage.style.setProperty('--page-swipe-offset',`${dx*(hasNext ? .65 : .18)}px`)
    }
    const end=()=>{
      if(!gesture)return
      const {dx,locked}=gesture,index=pages.indexOf(page as SwipePage)
      const next=pages[index+(dx<0?1:-1)]
      reset()
      if(!locked)return
      suppressClickUntil.current=Date.now()+400
      if(next&&Math.abs(dx)>=Math.min(80,window.innerWidth*.18))navigate.current(next)
    }
    const click=(event:MouseEvent)=>{if(Date.now()<suppressClickUntil.current){event.preventDefault();event.stopPropagation()}}
    window.addEventListener('touchstart',start,{passive:true})
    window.addEventListener('touchmove',move,{passive:false})
    window.addEventListener('touchend',end,{passive:true})
    window.addEventListener('touchcancel',reset,{passive:true})
    window.addEventListener('click',click,true)
    return()=>{reset();window.removeEventListener('touchstart',start);window.removeEventListener('touchmove',move);window.removeEventListener('touchend',end);window.removeEventListener('touchcancel',reset);window.removeEventListener('click',click,true)}
  },[page,enabled])
}
