/** A consistent ease-in/out for revealing content, cancelled by user input. */
export function easeScrollTo(element:HTMLElement,top:number,duration=480){
  const start=element.scrollTop
  const target=Math.max(0,Math.min(top,element.scrollHeight-element.clientHeight))
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    element.scrollTo({top:target,behavior:'instant'})
    return()=>{}
  }
  let frame=0
  const began=performance.now()
  const cancel=()=>{
    window.cancelAnimationFrame(frame)
    window.removeEventListener('wheel',cancel)
    window.removeEventListener('touchstart',cancel)
    window.removeEventListener('pointerdown',cancel)
    window.removeEventListener('keydown',cancel)
  }
  const step=(now:number)=>{
    const progress=Math.min(1,(now-began)/duration)
    const eased=progress<.5?4*progress**3:1-(-2*progress+2)**3/2
    element.scrollTo({top:start+(target-start)*eased,behavior:'instant'})
    if(progress<1)frame=window.requestAnimationFrame(step)
    else cancel()
  }
  window.addEventListener('wheel',cancel,{passive:true})
  window.addEventListener('touchstart',cancel,{passive:true})
  window.addEventListener('pointerdown',cancel,{passive:true})
  window.addEventListener('keydown',cancel)
  frame=window.requestAnimationFrame(step)
  return cancel
}
