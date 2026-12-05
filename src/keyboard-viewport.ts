/** Only constrain a dialog while the software keyboard actually covers it. */
export function installKeyboardViewport(){
  const viewport=window.visualViewport,root=document.documentElement
  let baseline=window.innerHeight,frame=0,revealTimer=0
  let adjusted:HTMLElement|null=null,filled:HTMLElement|null=null
  const settleTimers=new Set<number>()
  const input=()=>document.activeElement instanceof HTMLElement&&document.activeElement.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="file"]),textarea,[contenteditable="true"]')?document.activeElement:null
  const clearFill=()=>{if(adjusted)delete adjusted.dataset.keyboardAdjusted;if(filled)delete filled.dataset.keyboardFill;adjusted=null;filled=null;for(const name of ['left','top','width','height','color'])root.style.removeProperty('--dialog-fill-'+name)}
  const reset=()=>{delete root.dataset.keyboardOpen;root.style.removeProperty('--dialog-viewport-height');root.style.removeProperty('--dialog-viewport-top');clearFill()}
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
      const dialog=active.closest<HTMLElement>('[role="dialog"],.sheet,.mlh-sheet')
      const backdrop=dialog?.closest<HTMLElement>('.sheet-backdrop,.mlh-overlay,.uf-picker-backdrop,.profile-backdrop,.overview-attendance-overlay')
      if(dialog&&backdrop){
        if(adjusted!==dialog||filled!==backdrop)clearFill()
        adjusted=dialog;filled=backdrop
        dialog.dataset.keyboardAdjusted='true';backdrop.dataset.keyboardFill='true'
        const rect=dialog.getBoundingClientRect(),outer=backdrop.getBoundingClientRect(),top=Math.min(rect.bottom,viewport.offsetTop+height)
        root.style.setProperty('--dialog-fill-left',`${rect.left-outer.left}px`)
        root.style.setProperty('--dialog-fill-top',`${top-outer.top-1}px`)
        root.style.setProperty('--dialog-fill-width',`${rect.width}px`)
        root.style.setProperty('--dialog-fill-height',`${Math.max(32,baseline-top+32)}px`)
        root.style.setProperty('--dialog-fill-color',getComputedStyle(dialog).backgroundColor)
      }else clearFill()
      revealTimer=window.setTimeout(()=>{if(input()===active&&active.closest('[role="dialog"],.sheet,.mlh-sheet'))active.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'})},100)
    })
  }
  const focusChange=()=>{update();for(const delay of [180,450]){const timer=window.setTimeout(()=>{settleTimers.delete(timer);update()},delay);settleTimers.add(timer)}}
  const rotate=()=>{baseline=window.innerHeight;reset();focusChange()}
  viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update)
  window.addEventListener('resize',update);window.addEventListener('orientationchange',rotate)
  document.addEventListener('focusin',focusChange);document.addEventListener('focusout',focusChange);document.addEventListener('input',update)
  update()
  return()=>{cancelAnimationFrame(frame);clearTimeout(revealTimer);settleTimers.forEach(clearTimeout);reset();viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);window.removeEventListener('resize',update);window.removeEventListener('orientationchange',rotate);document.removeEventListener('focusin',focusChange);document.removeEventListener('focusout',focusChange);document.removeEventListener('input',update)}
}
