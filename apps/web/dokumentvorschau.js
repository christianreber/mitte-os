// Der Titel im Editor steht in einem Attribut. So beeinflusst die Länge
// des Namens die Cursorpositionen vor und hinter dem Block nicht.
const dokumentvorschau=(()=>{
  const titelVon=art=>dateiarten.arten[art].titel
  function block(art,id,name) {
    const titel=titelVon(art)
    name ||= 'Dokument.'+art
    return `<button type="button" class="dokumentblock" data-art="${art}" data-dokument="${id}" data-name="${text(name)}" aria-label="${titel} ansehen · ${text(name)}">
      ${icon('seite',24)}<span data-groesse="${titel}"></span>${icon('vorschau',18)}</button>`.replace(/>\s+</g,'><')
  }
  function einrichten(taste,datei) {
    if (taste.dataset.bereit) return
    taste.dataset.bereit='ja'
    const quelle='/api/bilder/'+taste.dataset.dokument
    const zeile=taste.querySelector('span')
    const {name,art}=taste.dataset,titel=titelVon(art)
    function groesse(bytes) {
      if (!bytes) return
      const mb=bytes>=1024*1024
      const wert=mb?bytes/1024/1024:Math.max(1,Math.round(bytes/1024))
      zeile.dataset.groesse=titel+' · '+wert.toLocaleString('de-DE',{maximumFractionDigits:1})+(mb?' MB':' KB')
      taste.setAttribute('aria-label',titel+' ansehen · '+name+' · '+zeile.dataset.groesse)
    }
    if (datei) groesse(datei.size)
    else fetch(quelle,{method:'HEAD'}).then(r=>{
      if (r.ok && passt(art,r)) groesse(Number(r.headers.get('Content-Length')))
    }).catch(()=>{})
    taste.onclick=e=>{
      e.preventDefault()
      e.stopPropagation()
      anzeigen(art,name,datei,quelle)
    }
  }

  const passt=(art,antwort)=>dateiarten.vonFormat(antwort.headers.get('Content-Type')?.split(';')[0])===art

  // Rahmen, Herunterladen und Schließen sind für alle Dokumente gleich.
  // Danach zeichnet die jeweilige Vorschau in den Abschnitt.
  async function anzeigen(art,name,datei,quelle) {
    const titel=titelVon(art)
    const dialog=document.createElement('dialog')
    dialog.className='medienvorschau dokumentvorschau'
    dialog.dataset.art=art
    dialog.setAttribute('aria-label',titel+'-Vorschau · '+name)
    dialog.innerHTML=`<div><span>${text(name)}</span>
      <a hidden download aria-label="${titel} herunterladen" title="${titel} herunterladen">${icon('herunterladen',20)}</a>
      <button type="button" aria-label="Vorschau schließen" autofocus>${icon('schliessen',20)}</button></div>
      <section><p role="status">${titel} wird geladen …</p></section>`
    const schliessen=dialog.querySelector('button'),laden=dialog.querySelector('a'),abschnitt=dialog.querySelector('section'),status=dialog.querySelector('p')
    const abbruch=new AbortController()
    schliessen.onclick=()=>dialog.close()
    dialog.onclick=e=>{if (e.target===dialog) dialog.close()}
    dialog.addEventListener('close',()=>{
      abbruch.abort()
      if (laden.href) URL.revokeObjectURL(laden.href)
      dialog.remove()
    })
    document.body.append(dialog)
    dialog.showModal()

    function fehler() {
      if (!dialog.open) return
      abschnitt.replaceChildren(status)
      status.hidden=false
      status.textContent=(art==='pdf'?'Dieses PDF':'Diese Datei')+' lässt sich hier nicht anzeigen.'+(laden.hidden?'':' Du kannst '+(art==='pdf'?'es':'sie')+' herunterladen.')
    }
    try {
      if (!datei) {
        const antwort=await fetch(quelle,{signal:abbruch.signal})
        if (!antwort.ok || !passt(art,antwort)) throw new Error()
        datei=await antwort.blob()
      }
      if (!dialog.open) return
      const endung=dateiarten.arten[art].endung||/\.pdf$/i
      laden.download=endung.test(name)?name:name+'.'+art
      laden.href=URL.createObjectURL(new Blob([datei],{type:'application/octet-stream'}))
      laden.hidden=false
      if (art==='md') await markdownZeigen(dialog,abschnitt,datei)
      else await pdfZeigen(dialog,abschnitt,status,name,datei,fehler)
    } catch { fehler() }
  }

  // Dieselbe Darstellung wie bei Beiträgen, ohne HTML und ohne automatisch geladene Bilder.
  async function markdownZeigen(dialog,abschnitt,datei) {
    const inhalt=new TextDecoder('utf-8',{fatal:true}).decode(await datei.arrayBuffer())
    if (!dialog.open) return
    abschnitt.innerHTML=beitraege.dateiLesen(inhalt)
    abschnitt.tabIndex=0
    // Sprungmarken der Datei gehören nicht zur Seite dahinter.
    abschnitt.addEventListener('click',e=>{ if (e.target.closest('a[href^="#"]')) e.preventDefault() })
  }

  async function pdfZeigen(dialog,abschnitt,status,name,datei,fehler) {
    const flaeche=document.createElement('canvas'),fuss=document.createElement('footer')
    flaeche.hidden=fuss.hidden=true
    abschnitt.prepend(flaeche)
    fuss.innerHTML=`<button type="button" aria-label="Vorherige Seite">${icon('rechts',18)}</button>
      <output></output><button type="button" aria-label="Nächste Seite">${icon('rechts',18)}</button>`
    dialog.append(fuss)
    const [zurueck,weiter]=fuss.querySelectorAll('button')
    let auftrag,seite=1,dokument,zeichnung
    dialog.addEventListener('close',()=>{
      zeichnung?.cancel()
      auftrag?.destroy()
    })
    async function zeichnen(nummer) {
      if (zeichnung || !dokument || nummer<1 || nummer>dokument.numPages) return
      seite=nummer
      zurueck.disabled=nummer===1
      weiter.disabled=nummer===dokument.numPages
      fuss.querySelector('output').textContent=nummer+' von '+dokument.numPages
      fuss.hidden=dokument.numPages===1
      status.hidden=false
      flaeche.hidden=true
      status.textContent='Seite wird geladen …'
      try {
        const blatt=await dokument.getPage(nummer)
        if (!dialog.open || nummer!==seite) return
        const {width,height}=blatt.getViewport({scale:1})
        const viewport=blatt.getViewport({scale:Math.min(1600/width,2400/height)})
        flaeche.width=Math.ceil(viewport.width)
        flaeche.height=Math.ceil(viewport.height)
        flaeche.setAttribute('aria-label',name+' · Seite '+nummer)
        zeichnung=blatt.render({canvasContext:flaeche.getContext('2d'),viewport})
        await zeichnung.promise
        status.hidden=true
        flaeche.hidden=false
        flaeche.parentElement.scrollTop=0
        blatt.cleanup()
      } catch { fehler() }
      finally { if (nummer===seite) zeichnung=null }
    }
    zurueck.onclick=()=>zeichnen(seite-1)
    weiter.onclick=()=>zeichnen(seite+1)
    dialog.onkeydown=e=>{
      if (['ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault()
        zeichnen(seite+(e.key==='ArrowRight'?1:-1))
      }
    }
    // Nur die Seiten zeichnen. Keine eingebetteten Aktionen, Formulare oder
    // externen Verweise aktivieren. Der Browser bekommt die Datei als Bytes.
    const [pdf,daten]=await Promise.all([import('/os/pdf.js'),datei.arrayBuffer()])
    if (!dialog.open) return
    pdf.GlobalWorkerOptions.workerSrc='/os/pdf.worker.js'
    auftrag=pdf.getDocument({data:new Uint8Array(daten),enableXfa:false,useWasm:false,
      maxImageSize:25000000,canvasMaxAreaInBytes:32000000})
    dokument=await auftrag.promise
    if (dialog.open) await zeichnen(1)
  }
  return {block,einrichten}
})()
