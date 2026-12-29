import assert from 'node:assert/strict'

// Misst sichtbaren Text gegen die Farbe, die tatsächlich dahinter liegt.
export function schwacheTexte(grenze=4.5) {
  const flaeche=Object.assign(document.createElement('canvas'),{width:1,height:1}).getContext('2d',{willReadFrequently:true})
  const rgba=farbe=>{
    flaeche.clearRect(0,0,1,1)
    flaeche.fillStyle=farbe
    flaeche.fillRect(0,0,1,1)
    const [r,g,b,a]=flaeche.getImageData(0,0,1,1).data
    return [r,g,b,a/255]
  }
  const mischen=(oben,unten)=>[0,1,2].map(i=>oben[i]*oben[3]+unten[i]*(1-oben[3]))
  const helligkeit=farbe=>farbe.map(w=>(w/=255)<=.04045?w/12.92:((w+.055)/1.055)**2.4)
    .reduce((summe,w,i)=>summe+w*[.2126,.7152,.0722][i],0)
  const funde=new Set()
  const texte=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
  while (texte.nextNode()) {
    const el=texte.currentNode.parentElement
    if (!texte.currentNode.data.trim() || !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue
    if (el.closest(':disabled,video,iframe,svg,option,script,style')) continue
    const lagen=[]
    let grund,uebergang=false
    for (let e=el;e;e=e.parentElement) {
      const stil=getComputedStyle(e)
      if (stil.backgroundImage!=='none') uebergang=true
      const farbe=rgba(stil.backgroundColor)
      if (farbe[3]===1) { grund=farbe.slice(0,3); break }
      if (farbe[3]) lagen.push(farbe)
    }
    if (uebergang) continue
    grund=lagen.reduceRight((unten,oben)=>mischen(oben,unten),grund ?? [255,255,255])
    const vorn=mischen(rgba(getComputedStyle(el).color),grund)
    const [hell,dunkel]=[helligkeit(vorn),helligkeit(grund)].sort((a,b)=>b-a)
    const kontrast=(hell+.05)/(dunkel+.05)
    if (!(kontrast>=grenze)) funde.add(`${el.localName}.${el.className} „${texte.currentNode.data.trim().slice(0,30)}“ ${kontrast.toFixed(2)}`)
  }
  return [...funde]
}

// Schaltet eine geöffnete Ansicht kurz auf dunkel. Eingaben und Dialoge bleiben dabei stehen.
export async function dunkelLesbar(seite,ort) {
  const vorher=await seite.evaluate(()=>{
    const {farbschema}=document.documentElement.dataset
    document.documentElement.dataset.farbschema='dunkel'
    return farbschema
  })
  // Übergänge abwarten, sonst zählt eine Zwischenfarbe.
  await seite.evaluate(()=>Promise.allSettled(document.getAnimations().map(a=>a.finished)))
  const schwach=await seite.evaluate(schwacheTexte)
  await seite.evaluate(farbschema=>{ document.documentElement.dataset.farbschema=farbschema },vorher)
  assert.deepEqual(schwach,[],ort+': Text mit zu wenig Kontrast in der dunklen Darstellung')
}
