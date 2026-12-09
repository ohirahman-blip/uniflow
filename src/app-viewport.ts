/** Share one layout-viewport height across the app shell and its scroll panes. */
export function installAppViewport(){
  const root=document.documentElement
  let frame=0
  const measure=()=>{
    frame=0
    const height=Math.max(window.innerHeight,root.clientHeight)
    if(height>0)root.style.setProperty('--app-viewport-height',`${height}px`)
  }
  const schedule=()=>{if(!frame)frame=window.requestAnimationFrame(measure)}
  const visible=()=>{if(!document.hidden)schedule()}
  measure()
  window.addEventListener('resize',schedule,{passive:true})
  window.addEventListener('orientationchange',schedule,{passive:true})
  window.addEventListener('pageshow',schedule)
  window.visualViewport?.addEventListener('resize',schedule,{passive:true})
  document.addEventListener('visibilitychange',visible)
  return()=>{
    window.cancelAnimationFrame(frame)
    window.removeEventListener('resize',schedule)
    window.removeEventListener('orientationchange',schedule)
    window.removeEventListener('pageshow',schedule)
    window.visualViewport?.removeEventListener('resize',schedule)
    document.removeEventListener('visibilitychange',visible)
    root.style.removeProperty('--app-viewport-height')
  }
}
