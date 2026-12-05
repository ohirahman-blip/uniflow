/** Only constrain a dialog while the software keyboard actually covers it. */
export function installKeyboardViewport(){
  const viewport=window.visualViewport,root=document.documentElement
  let baseline=window.innerHeight,frame=0,revealTimer=0
  const settleTimers=new Set<number>()
  const input=()=>document.activeElement instanceof HTMLElement&&document.activeElement.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="file"]),textarea,[contenteditable="true"]')?document.activeElement:null
  const reset=()=>{delete root.dataset.keyboardOpen;root.style.removeProperty('--dialog-viewport-height');root.style.removeProperty('--dialog-viewport-top')}
  const update=()=>{
    cancelAnimationFrame(frame)
    frame=requestAnimationFrame(()=>{
      const active=input(),height=viewport?.height??window.innerHeight
      baseline=Math.max(baseline,window.innerHeight)
      const open=!!active&&!!viewport&&viewport.scale<=1.05&&baseline-height>120
      clearTimeout(revealTimer)
      if(!open){reset();if(!active)baseline=window.innerHeight;return}
      root.dataset.keyboardOpen='true'
      root.style.setProperty('--dialog-viewport-height',`${height}px`)
      root.style.setProperty('--dialog-viewport-top',`${viewport.offsetTop}px`)
      revealTimer=window.setTimeout(()=>{if(input()===active&&active.closest('[role="dialog"],.sheet,.mlh-sheet'))active.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'})},100)
    })
  }
  const focusChange=()=>{update();for(const delay of [180,450]){const timer=window.setTimeout(()=>{settleTimers.delete(timer);update()},delay);settleTimers.add(timer)}}
  const rotate=()=>{baseline=window.innerHeight;reset();focusChange()}
  viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update)
  window.addEventListener('resize',update);window.addEventListener('orientationchange',rotate)
  document.addEventListener('focusin',focusChange);document.addEventListener('focusout',focusChange)
  update()
  return()=>{cancelAnimationFrame(frame);clearTimeout(revealTimer);settleTimers.forEach(clearTimeout);reset();viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);window.removeEventListener('resize',update);window.removeEventListener('orientationchange',rotate);document.removeEventListener('focusin',focusChange);document.removeEventListener('focusout',focusChange)}
}
