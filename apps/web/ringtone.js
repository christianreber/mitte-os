// Generates both tones in the browser. Without a prior click on the page, the browser stays
// silent.
const ringtone=(()=>{
  function note(context,target,height,beginning,duration,loud) {
    const sound=context.createOscillator(),level=context.createGain()
    sound.frequency.value=height
    level.gain.setValueAtTime(0,beginning)
    level.gain.linearRampToValueAtTime(loud,beginning+.02)
    level.gain.setValueAtTime(loud,beginning+duration-.08)
    level.gain.linearRampToValueAtTime(0,beginning+duration)
    sound.connect(level).connect(target)
    sound.start(beginning)
    sound.stop(beginning+duration)
  }
  // Schedule everything in advance because browsers throttle repeated calls in the
  // background.
  function plan(context,incoming) {
    const now=context.currentTime+.05
    for (let t=0;t<45;t+=incoming?3:5) {
      if (incoming) [659,784,988,784].forEach((height,i)=>note(context,context.destination,height,now+t+i*.2,.28,.09))
      else note(context,context.destination,425,now+t,1,.03)
    }
  }
  // Returns the function for stopping. With multiple tabs, only one rings.
  return function launch(incoming) {
    let context,approve
    const end=new Promise(resolve=>{approve=resolve})
    let ended=false
    try {
      context=new AudioContext()
      context.resume().then(async()=>{
        if (ended) return
        if (!incoming || !navigator.locks) return plan(context,incoming)
        await navigator.locks.request('mitte-klingelton',{ifAvailable:true},lock=>{
          if (!lock || ended) return
          plan(context,true)
          return end
        })
      }).catch(()=>{})
    } catch { /* Without audio output, the visible notice remains. */ }
    return ()=>{
      if (ended) return
      ended=true
      approve()
      context?.close().catch(()=>{})
    }
  }
})()
