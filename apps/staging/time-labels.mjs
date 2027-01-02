// The browser may still send an earlier, locally estimated time.
// Existing times remain unchanged, even on a text correction.
const lists=['beitraege','kommentare','verlauf','fassungen']
export function previousTimes(value,old) {
  if (!old) return
  for (const field of lists) {
    if (!Array.isArray(value[field])) continue
    for (const [i,v] of (old[field]||[]).entries()) {
      if (typeof value[field][i]?.zeit==='number') value[field][i].zeit=v.zeit
    }
  }
  if (old.hilfe && typeof value.hilfe?.zeit==='number') value.hilfe.zeit=old.hilfe.zeit
  const newEntry=lists.some(k=>(value[k]?.length||0)>(old[k]?.length||0))
  if (!newEntry && typeof value.zeit==='number' && Math.abs(old.zeit-value.zeit)<60000) value.zeit=old.zeit
}

export function assignTime(e,old,now=Date.now()) {
  const times=[]
  function set(o,field='',i=0) {
    if (o.zeit!==now) times.push([field,i,o.zeit,now])
    o.zeit=now
  }
  let fresh=!old
  for (const field of lists) {
    for (let i=old?.[field]?.length||0;i<(e[field]?.length||0);i++) {
      set(e[field][i],field,i)
      fresh=true
    }
  }
  if (e.hilfe && !old?.hilfe) set(e.hilfe,'hilfe')
  if (e.zeit && fresh) set(e)
  return times
}
