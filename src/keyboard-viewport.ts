/** Shared viewport contract for every portalled dialog, including nested pickers. */
export function installKeyboardViewport(){
  const viewport=window.visualViewport,root=document.documentElement
  let frame=0,timer=0
  const reveal=()=>{
    const active=document.activeElement
    if(active instanceof HTMLElement&&active.matches('input:not([type="checkbox"]):not([type="file"]),textarea,[contenteditable="true"]')&&active.closest('[role="dialog"],.sheet,.mlh-sheet'))active.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'})
  }
  const update=()=>{
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>{
      root.style.setProperty('--dialog-viewport-height',`${viewport?.height??window.innerHeight}px`)
      root.style.setProperty('--dialog-viewport-top',`${viewport?.offsetTop??0}px`)
      root.dataset.keyboardOpen=String((viewport?.height??window.innerHeight)<window.innerHeight-120)
      clearTimeout(timer);timer=window.setTimeout(reveal,120)
    })
  }
  viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update)
  window.addEventListener('resize',update);document.addEventListener('focusin',update);document.addEventListener('focusout',update)
  update()
  return()=>{cancelAnimationFrame(frame);clearTimeout(timer);viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);window.removeEventListener('resize',update);document.removeEventListener('focusin',update);document.removeEventListener('focusout',update)}
}
