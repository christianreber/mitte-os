// Der Browser kann noch eine frühere, lokal geschätzte Zeit mitsenden.
// Bestehende Zeiten bleiben unverändert, auch bei einer Textkorrektur.
const listen=['beitraege','kommentare','verlauf','fassungen']
export function bisherigeZeiten(wert,alt) {
  if (!alt) return
  for (const feld of listen) {
    if (!Array.isArray(wert[feld])) continue
    for (const [i,v] of (alt[feld]||[]).entries()) {
      if (typeof wert[feld][i]?.zeit==='number') wert[feld][i].zeit=v.zeit
    }
  }
  if (alt.hilfe && typeof wert.hilfe?.zeit==='number') wert.hilfe.zeit=alt.hilfe.zeit
  const neuerEintrag=listen.some(k=>(wert[k]?.length||0)>(alt[k]?.length||0))
  if (!neuerEintrag && typeof wert.zeit==='number' && Math.abs(alt.zeit-wert.zeit)<60000) wert.zeit=alt.zeit
}

export function zeitVergeben(e,alt,jetzt=Date.now()) {
  const zeiten=[]
  function setzen(o,feld='',i=0) {
    if (o.zeit!==jetzt) zeiten.push([feld,i,o.zeit,jetzt])
    o.zeit=jetzt
  }
  let neu=!alt
  for (const feld of listen) {
    for (let i=alt?.[feld]?.length||0;i<(e[feld]?.length||0);i++) {
      setzen(e[feld][i],feld,i)
      neu=true
    }
  }
  if (e.hilfe && !alt?.hilfe) setzen(e.hilfe,'hilfe')
  if (e.zeit && neu) setzen(e)
  return zeiten
}
