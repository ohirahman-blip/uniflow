import {useEffect,useState} from 'react'

/** Shared visibility threshold for page headings and their utility buttons. */
export function useHeaderScrollHidden(enabled=true){
  const [hidden,setHidden]=useState(false)
  useEffect(()=>{
    if(!enabled)return
    const update=()=>setHidden(window.scrollY>24)
    update();window.addEventListener('scroll',update,{passive:true})
    return()=>window.removeEventListener('scroll',update)
  },[enabled])
  return enabled&&hidden
}
