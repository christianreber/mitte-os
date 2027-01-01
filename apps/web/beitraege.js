// Gemeinsame Schreibfläche für Artikel, Aufgaben und Gespräche.
const beitraege = (() => {
  // https://www.npmjs.com/package/markdown-it/v/15.0.3, Lizenz in markdown-it/LICENSE.
  const markdown = markdownit({html:false, breaks:true, linkify:true})
  // Markdown-Tabellen erhalten CSS-Klassen statt eingebetteter Stilvorgaben.
  const ausrichtung = {'text-align:left':'links','text-align:center':'mittig','text-align:right':'rechts'}
  markdown.renderer.rules.th_open = markdown.renderer.rules.td_open = (teile, i, optionen, umgebung, renderer) => {
    const zelle = teile[i]
    const stil = zelle.attrIndex('style')
    if (stil>=0) zelle.attrs[stil] = ['class','zelle-'+ausrichtung[zelle.attrGet('style')]]
    return renderer.renderToken(teile, i, optionen)
  }
  // Auch Domains ohne Protokoll erkennen. Ein ausdrücklich gesetztes http:// bleibt erhalten.
  const links = markdown.linkify
  links.set({fuzzyLink:true})
  links.tlds(['app','berlin','cloud','dev','digital','network','online','social','tech','tools','xyz'],true)
  const normalisieren = links.normalize.bind(links)
  links.normalize = treffer => {
    if (!treffer.schema) treffer.url='https://'+treffer.url
    else normalisieren(treffer)
  }
  const bildadresse = new RegExp('^('+dateiarten.namen+'):([a-f0-9]{16})$')
  const {verweis}=dateiarten
  const erlaubt = /^(https?:\/\/|mailto:|\/os\/|#)/i
  markdown.validateLink = url => erlaubt.test(url) || bildadresse.test(url)
  markdown.renderer.rules.image = (teile, i, optionen, umgebung) => {
    const url = teile[i].attrGet('src')
    const titel = text(teile[i].content || 'Bild')
    const lokal = bildadresse.exec(url)
    // Eine angehängte Datei darf keine weiteren Anhänge einbinden.
    if (lokal && umgebung?.ausDatei) return titel
    // Externe Bilder erst laden, wenn jemand den Link ausdrücklich öffnet.
    if (!lokal) return `<a href="${text(url)}" rel="noreferrer">${titel}</a>`
    const [,art,id] = lokal
    if (dateiarten.arten[art].dokument) return dokumentvorschau.block(art,id,teile[i].content)
    if (art==='video') return `<video controls playsinline preload="metadata" data-bild="${id}" aria-label="${titel}"></video>`
    return `<img data-bild="${id}" alt="${titel}" decoding="async" loading="lazy">`
  }
  // Verweise mit @ zeigen den aktuellen Namen oder Titel. Andere Links behalten ihren Text.
  markdown.core.ruler.push('verweise', ({tokens}) => {
    for (const {children} of tokens) children?.forEach((teil, i) => {
      const linktext = children[i+1]?.content
      if (teil.type!=='link_open' || !linktext?.startsWith('@')) return
      const ziel = verweise.anzeige(teil.attrGet('href'), linktext)
      if (!ziel) return
      const ende = children.findIndex((t, n) => n>i && t.type==='link_close')
      children[i+1].content = ziel.titel
      children.splice(i+2, ende-i-2)
      teil.attrSet('class', 'seitenverweis')
      teil.meta = ziel.symbol
    })
  })
  markdown.renderer.rules.link_open = (teile, i, optionen, umgebung, renderer) =>
    renderer.renderToken(teile, i, optionen)+(teile[i].meta ? icon(teile[i].meta, 16) : '')
  // In Aufgaben erscheint die Anrede am Anfang wie im Vorschlag beim Schreiben.
  markdown.core.ruler.push('auftragsmarke', ({src,env,tokens,Token}) => {
    if (!env?.auftrag || !auftragswunsch.marke(src)) return
    const teile = tokens.find(t => t.type==='inline')?.children
    const anrede = teile?.[0]?.type==='text' && /^@[\t ]*mitte/i.exec(teile[0].content)?.[0]
    if (!anrede) return
    teile[0].content = teile[0].content.slice(anrede.length)
    teile.unshift(new Token('auftragsmarke','',0))
  })
  markdown.renderer.rules.auftragsmarke = () => '<span class="auftragsmarke">@mitte</span>'
  function lesen(inhalt='') {
    return `<div class="lesefassung">${markdown.render(inhalt,{auftrag:seite==='aufgabe'})}</div>`
  }
  // Projektziele und Begründungen wurden früher als Klartext gespeichert.
  // Eine alleinstehende Linkdefinition würde in Markdown vollständig verschwinden.
  function beschreibung(inhalt='') {
    const html=markdown.render(inhalt)
    return `<div class="lesefassung">${html.trim()?html:'<p>'+mitLinks(inhalt)+'</p>'}</div>`
  }
  // Angaben am Dateianfang als Block zeigen. Sonst entstünde daraus eine Überschrift.
  function dateiLesen(inhalt) {
    const lesbar=inhalt.replace(/^\uFEFF/,'').replace(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?=\r?\n|$)/,(_t,angaben)=>'~~~~yaml\n'+angaben+'\n~~~~')
    return `<div class="lesefassung">${markdown.render(lesbar,{ausDatei:true})}</div>`
  }
  // Agenten nennen oft Dateien wie README.md. Ohne Protokoll wird daraus kein Link auf eine fremde Domain.
  function agentenLesen(inhalt) {
    links.set({fuzzyLink:false})
    try { return `<div class="lesefassung">${markdown.render(inhalt,{ausDatei:true})}</div>` }
    finally { links.set({fuzzyLink:true}) }
  }
  // In reinen Textfeldern nur die Webadressen verlinken und den übrigen Text unverändert anzeigen.
  function mitLinks(inhalt='') {
    let html='', anfang=0
    for (const treffer of links.match(inhalt) || []) {
      const ziel=markdown.normalizeLink(treffer.url)
      if (!/^https?:\/\//i.test(ziel) || !markdown.validateLink(ziel)) continue
      html+=text(inhalt.slice(anfang,treffer.index))
      html+=`<a class="textlink" href="${text(ziel)}" rel="noreferrer">${text(treffer.raw)}</a>`
      anfang=treffer.lastIndex
    }
    return html+text(inhalt.slice(anfang))
  }
  // Die Suche blendet Bilder und Videos aus. Der Name eines Dokuments bleibt immer lesbar.
  function kurz(inhalt='',platzhalter) {
    return dateiarten.kurz(markdown,inhalt,platzhalter)
  }

  // Bilder aus Entwürfen bleiben bis zum Absenden im Arbeitsspeicher dieses Tabs.
  // Gespeicherte Fassungen verweisen auch in der Historie auf dieselbe Datei.
  const vorlaeufig = new Map()
  // Auch serialisierte Änderungspakete enthalten das Ziel unverändert,
  // während Anführungszeichen im optionalen Titel maskiert sein können.
  function verwendet(inhalt,id) {
    const datei=vorlaeufig.get(id)
    return !!datei && inhalt.includes(dateiarten.vonFormat(datei.type)+':'+id)
  }
  function bildpaket(inhalt) {
    return [...vorlaeufig].filter(([id])=>verwendet(inhalt,id)).map(([id,datei])=>
      new Promise((resolve,reject)=>{
        const leser=new FileReader()
        leser.onerror=()=>reject(leser.error)
        leser.onload=()=>resolve({id,format:datei.type,inhalt:leser.result.split(',')[1]})
        leser.readAsDataURL(datei)
      }))
  }
  function bestaetigen(bilder) {
    for (const {id} of bilder) vorlaeufig.delete(id)
  }
  // Nur Dateien aus diesem Entwurf übernehmen. Fremde Kennungen dürfen keine
  // bereits geöffneten Entwürfe überschreiben oder andere Anhänge mitschicken.
  async function entwurfLaden(grund,bilder,alt='',form) {
    if (!Array.isArray(bilder) || bilder.length>20) throw new Error()
    const neu=new Map()
    let groesse=0
    for (const [,,art,id] of grund.matchAll(verweis)) {
      if (alt.includes(art+':'+id)) continue
      if (neu.get(id)?.art===art) continue
      const b=bilder.find(b=>b.id===id)
      if (!b || dateiarten.vonFormat(b.format)!==art || typeof b.inhalt!=='string') throw new Error()
      const roh=atob(b.inhalt)
      const bytes=new Uint8Array(roh.length)
      for (let i=0;i<roh.length;i++) bytes[i]=roh.charCodeAt(i)
      groesse+=bytes.length
      if (!bytes.length || bytes.length>dateiarten.hoechstens(art) || groesse>25*1024*1024) throw new Error()
      const datei=new Blob([bytes],{type:b.format})
      await dateiarten.pruefen(datei)
      neu.set(id,{id:neuId().replaceAll('-','').slice(0,16),art,datei})
    }
    if (!form.isConnected) throw new Error()
    for (const n of neu.values()) {
      vorlaeufig.set(n.id,n.datei)
      form.entwurfsbilder.add(n)
    }
    return grund.replace(verweis,(treffer,name,art,id)=>{
      if (!neu.has(id)) return treffer
      const start=treffer.indexOf(art+':',name.length+2)+art.length+1
      return treffer.slice(0,start)+neu.get(id).id+treffer.slice(start+id.length)
    })
  }
  const adressen = new Map()
  function bilderAnzeigen() {
    for (const taste of alle('button[data-dokument]')) bildAnzeigen(taste)
    const bilder = alle('[data-bild]')
    const sichtbar = new Set(bilder.map(b => b.dataset.bild))
    for (const [id,adresse] of adressen) {
      if (!sichtbar.has(id)) {
        URL.revokeObjectURL(adresse)
        adressen.delete(id)
      }
    }
    bilder.forEach(bildAnzeigen)
  }
  function bildAnzeigen(bild) {
    if (bild.dataset.dokument) return dokumentvorschau.einrichten(bild,vorlaeufig.get(bild.dataset.dokument))
    if (bild.hasAttribute('src')) return
    const id=bild.dataset.bild
    const datei=vorlaeufig.get(id)
    if (datei && !adressen.has(id)) adressen.set(id,URL.createObjectURL(datei))
    bild.onerror=()=>{
      // Der Editor zählt ein Medium als ein Zeichen, auch wenn die Datei fehlt.
      if (bild.closest('.schreibmedium')) return bild.classList.add('fehlt')
      if (bild.tagName!=='VIDEO') return bild.replaceWith(document.createTextNode(bild.alt+' (Bild nicht verfügbar)'))
      if (!bild.controls) return bild.replaceWith(document.createTextNode('Video'))
      const link=document.createElement('a')
      link.href=bild.src
      link.download='Video'
      link.textContent='Video herunterladen'
      bild.replaceWith(link)
    }
    bild.src=adressen.get(id) || '/api/bilder/'+id
  }
  function anhangAnsehen(taste) {
    const quelle=taste.querySelector('img')
    if (!quelle) return hinweis('Die Datei ist nicht verfügbar.')
    const dialog=document.createElement('dialog')
    dialog.className='medienvorschau'
    const titel=quelle.alt || 'Bild'
    dialog.setAttribute('aria-label',titel)
    dialog.innerHTML=`<div><span>${text(titel)}</span><button type="button" aria-label="Vorschau schließen" autofocus>${icon('schliessen',20)}</button></div>`
    const medium=document.createElement('img')
    medium.alt=titel
    medium.dataset.bild=taste.dataset.ansehen
    dialog.append(medium)
    bildAnzeigen(medium)
    dialog.querySelector('button').onclick=()=>dialog.close()
    dialog.onclick=e=>{if (e.target===dialog) dialog.close()}
    dialog.onclose=()=>dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
  }
  const werkzeuge = {
    fett:'Fett', kursiv:'Kursiv', link:'Link einfügen', liste:'Aufzählung', vorschau:'Markdown-Vorschau'
  }
  // Der gemeinsame Editor. Mit senden steht er kompakt in einer Zeile, etwa für Kommentare.
  // Alle anderen Seiten verwenden dieselbe große Fassung, lang gibt Artikeln mehr Höhe.
  function editor({name='inhalt',bezeichnung,platzhalter=bezeichnung,wert='',pflicht=false,beschreibung='',lang=false,senden='',zeilen=senden?1:5}) {
    // Der erste Zeilenumbruch gehört zur HTML-Schreibweise. So bleiben Leerzeilen am Textanfang erhalten.
    const eingabe = `<textarea name="${name}" aria-label="${text(bezeichnung)}" placeholder="${text(platzhalter)}" ${beschreibung?`aria-describedby="${beschreibung}"`:''} rows="${zeilen}" ${pflicht?'required':''}>\n${text(wert)}</textarea>`
    const dateien = `<input type="file" accept="${dateiarten.auswahl}" aria-label="Dateien anhängen" multiple hidden>`
    const kennung = neuId()
    const leiste = 'formatierung-'+kennung, menue = 'hinzufuegen-'+kennung
    const plus = `<button type="button" class="anhangwahl" popovertarget="${menue}" title="Hinzufügen" aria-label="Hinzufügen">${icon('plus',16)}</button>`
    const anhangmenue = `<div id="${menue}" class="anhangmenue" popover="auto">
      <button type="button" data-format="datei">${icon('seite',16)}<span>Datei anhängen<small>Bild, PDF, Video oder .md</small></span></button>
    </div>`
    const formatierung = `<div id="${leiste}" class="schreibleiste" role="group" aria-label="Mit Markdown formatieren" ${senden?'hidden':''}>
        ${senden?'':plus}
        ${Object.entries(werkzeuge).map(([name,titel]) => `<button type="button" class="symbol" data-format="${name}" title="${titel}" aria-label="${titel}" ${name==='vorschau'?'aria-pressed="false"':''}>
          ${icon(name,16)}
          ${name==='vorschau'?'<span>Vorschau</span>':''}
        </button>`).join('')}
        <button type="button" data-format="markdown" aria-pressed="false" title="Markdown-Quelltext anzeigen" aria-label="Markdown-Quelltext anzeigen">${icon('code',16)}<span>Markdown</span></button>
      </div>`
    const vorschau = '<div class="schreibvorschau" hidden></div>'
    if (!senden) return `<div class="schreibfeld${zeilen>2?' gross':''}${lang?' lang':''}">${dateien}${eingabe}${vorschau}${formatierung}${anhangmenue}</div>`
    return `<div class="schreibfeld kurzbeitrag">
      ${dateien}
      <div class="eingabezeile">
        ${plus}
        ${eingabe}${vorschau}
        <button type="button" class="formatwahl" aria-expanded="false" aria-controls="${leiste}" aria-label="Textformatierung und Vorschau" title="Textformatierung und Vorschau">
          <span>Aa</span>${icon('unten',12)}
        </button>
        ${senden}
      </div>
      ${formatierung}${anhangmenue}
    </div>`
  }
  function menueVerbinden(rahmen) {
    const menue=rahmen.querySelector('.anhangmenue'),plus=rahmen.querySelector('.anhangwahl')
    menue.addEventListener('beforetoggle',e=>{
      if (e.newState!=='open') return
      const r=plus.getBoundingClientRect()
      menue.style.left=Math.max(8,Math.min(r.left,innerWidth-238))+'px'
      const oben=r.bottom+menue.children.length*44+34>innerHeight
      menue.style.top=oben?'auto':r.bottom+5+'px'
      menue.style.bottom=oben?innerHeight-r.top+5+'px':'auto'
    })
    menue.addEventListener('click',e=>{ if (e.target.closest('button')) menue.hidePopover() })
    return menue
  }
  function verbinden(rahmen) {
    const feld = rahmen.querySelector('textarea')
    const entwurf=feld.form?.hasAttribute('data-korrektur') && korrekturen.get(schluessel(feld.form.dataset.korrektur))
    const ticket=seite==='feedback' && !entwurf
    const dateien = rahmen.querySelector('input[type=file]')
    const vorschau = rahmen.querySelector('.schreibvorschau')
    const vorschauKnopf = rahmen.querySelector('[data-format=vorschau]')
    const editor=schreibansicht.verbinden(feld,markdown,bildAnzeigen)
    feld.editor=editor
    umfrageanhaenge.verbinden(rahmen,feld,menueVerbinden(rahmen))
    const formatierung = rahmen.querySelectorAll('[data-format]:not([data-format=vorschau])')
    const formatwahl = rahmen.querySelector('.formatwahl')
    const leiste = rahmen.querySelector('.schreibleiste')
    function werkzeugeZeigen(offen) {
      if (!offen && feld.hidden) umschalten(false)
      leiste.hidden = !offen
      formatwahl.setAttribute('aria-expanded',String(offen))
      if (offen) leiste.scrollIntoView({block:'nearest'})
    }
    function einfuegen(inhalt,auswahl) {
      const anfang = feld.selectionStart
      feld.setRangeText(inhalt,anfang,feld.selectionEnd,'end')
      if (auswahl) feld.setSelectionRange(anfang+auswahl[0],anfang+auswahl[1])
      feld.dispatchEvent(new Event('input',{bubbles:true}))
      editor.fokus()
    }
    function linkEinfuegen(auswahl) {
      const dialog=document.createElement('dialog')
      dialog.className='linkeingabe'
      dialog.setAttribute('aria-label','Link einfügen')
      dialog.innerHTML=`<form method="dialog">
        <label>Linktext<input name="titel" value="${text(auswahl)}" placeholder="Wie soll der Link heißen?"></label>
        <label>Adresse<input name="adresse" placeholder="https://" autofocus required></label>
        <div class="aktionen"><button type="button" class="sekundaer">Abbrechen</button><button type="submit" class="primaer">Link einfügen</button></div></form>`
      const form=dialog.firstElementChild
      const {adresse,titel}=form.elements
      form.querySelector('button').onclick=()=>dialog.close()
      adresse.oninput=()=>adresse.setCustomValidity('')
      form.onsubmit=e=>{
        e.preventDefault()
        const url=adresse.value.trim()
        if (!erlaubt.test(url) || /[\s<>]/.test(url)) {
          adresse.setCustomValidity('Gib eine vollständige Webadresse, einen MITTE-Link oder einen E-Mail-Link ein.')
          return adresse.reportValidity()
        }
        const label=(titel.value.trim()||url).replace(/[\\[\]]/g,'\\$&')
        dialog.close()
        einfuegen('['+label+']('+url.replaceAll('(','%28').replaceAll(')','%29')+')')
      }
      dialog.onclose=()=>{dialog.remove();editor.fokus()}
      document.body.append(dialog)
      dialog.showModal()
    }
    function format(name) {
      if (editor.formatBeenden(name)) return editor.fokus()
      const auswahl = feld.value.slice(feld.selectionStart,feld.selectionEnd)
      const inhalt = auswahl || 'Text'
      if (name==='liste') {
        const davor = feld.value.slice(0,feld.selectionStart)
        const prefix = davor && !davor.endsWith('\n') ? '\n' : ''
        const liste = prefix+inhalt.replace(/^/gm,'- ')
        return einfuegen(liste,[prefix.length+2,liste.length])
      }
      if (name==='link') return linkEinfuegen(auswahl)
      if (name==='markdown') return editor.wechsel()
      const zeichen = name==='fett' ? '**' : '*'
      if (auswahl.length>zeichen.length*2 && auswahl.startsWith(zeichen) && auswahl.endsWith(zeichen)) {
        const ohne=auswahl.slice(zeichen.length,-zeichen.length)
        return einfuegen(ohne,[0,ohne.length])
      }
      // Absatzgrenzen, Listennummern und Leerraum außerhalb der Markdown-Zeichen lassen.
      const formatiert=inhalt.split('\n').map((zeile,i)=>{
        const anfang=i || !feld.selectionStart || feld.value[feld.selectionStart-1]==='\n'
        const prefix=anfang?zeile.match(/^\s*(?:>\s*)*(?:(?:\d+[.)]|[-+*]|#{1,6})\s+)?/)[0]:''
        const kern=zeile.slice(prefix.length).trim()
        if (!kern) return zeile
        const pos=zeile.indexOf(kern,prefix.length)
        return zeile.slice(0,pos)+zeichen+kern+zeichen+zeile.slice(pos+kern.length)
      }).join('\n')
      if (formatiert===inhalt) return
      const beginn=formatiert.indexOf(zeichen)+zeichen.length
      einfuegen(formatiert,[beginn,formatiert.lastIndexOf(zeichen)])
    }
    function umschalten(lesenAn) {
      feld.hidden = lesenAn
      vorschau.hidden = !lesenAn
      vorschau.innerHTML = lesenAn ? lesen(feld.value) : ''
      for (const taste of formatierung) taste.disabled = lesenAn
      vorschauKnopf.setAttribute('aria-pressed',String(lesenAn))
      vorschauKnopf.title = lesenAn ? 'Weiterschreiben' : 'Markdown-Vorschau'
      vorschauKnopf.querySelector('span').textContent = lesenAn ? 'Weiterschreiben' : 'Vorschau'
      editor.zeichnen(!lesenAn)
      bilderAnzeigen()
    }
    async function bilderHinzufuegen(bilder) {
      if (rahmen.ariaBusy==='true') return
      rahmen.ariaBusy='true'
      try {
        for (const auswahl of bilder) {
          const art=dateiarten.bestimmen(auswahl)
          if (!art) {
            hinweis(dateiarten.hilfe)
            continue
          }
          const datei=dateiarten.einheitlich(auswahl,art),grenze=dateiarten.hoechstens(art)
          if (!datei.size || datei.size>grenze) {
            hinweis(`Bitte wähle eine ${art==='md'?'.md-Datei':'Datei'} mit höchstens ${grenze/1024/1024} MB.`)
            continue
          }
          const vorhanden=[...vorlaeufig].filter(([id])=>verwendet(feld.value,id))
          if (vorhanden.length>=20 || vorhanden.reduce((summe,[,bild])=>summe+bild.size,datei.size)>25*1024*1024) {
            hinweis('Pro Beitrag sind höchstens 20 Dateien und insgesamt 25 MB möglich.')
            continue
          }
          try { await dateiarten.pruefen(datei) }
          catch { hinweis('Die Datei konnte nicht gelesen werden. Bitte prüfe das Format.'); continue }
          const dateiId = neuId().replaceAll('-','').slice(0,16)
          const basis=(auswahl.name||'').replace(/[\[\]\\\p{Cc}]/gu,' ').trim()
          const name=dateiarten.arten[art].dokument?basis||'Dokument.'+art:art==='video'?'Video':ticket?'Bild':basis.replace(/\.[^.]+$/,'')||'Bild'
          if (!feld.isConnected) return
          if (feld.hidden) umschalten(false)
          vorlaeufig.set(dateiId,datei)
          feld.form?.entwurfsbilder?.add({id:dateiId})
          if (entwurf) entwurf.dateien.add(dateiId)
          const davor = feld.value.slice(0,feld.selectionStart)
          const trenner = davor && !davor.endsWith('\n') ? '\n' : ''
          einfuegen(`${trenner}![${name}](${art}:${dateiId})\n`)
        }
      } catch {
        hinweis('Die Datei konnte nicht eingefügt werden.')
      } finally {
        rahmen.ariaBusy='false'
      }
    }
    let medienstand=''
    function anpassen() {
      const inhalt=feld.value
      vorschauKnopf.disabled = (feld.name!=='ziel' && !laengePruefen(feld,inhalt,100000)) || !inhalt.trim()
      if (entwurf) {
        entwurf.inhalt=inhalt
        feld.form.querySelector('[type=submit]').disabled=vorschauKnopf.disabled || entwurf.basis===inhalt ||
          feld.form.hasAttribute('data-konflikt')
      }
      if (feld.rows<=2 && !CSS.supports('field-sizing','content')) {
        feld.style.height='auto'
        feld.style.height=feld.scrollHeight+'px'
      }
      const stand=[...inhalt.matchAll(verweis)].map(t=>t[3]).join()
      if (stand!==medienstand) {
        medienstand=stand
        bilderAnzeigen()
      }
    }
    rahmen.addEventListener('click',e => {
      const ansehen=e.target.closest('[data-ansehen]')
      if (ansehen) return anhangAnsehen(ansehen)
      const taste = e.target.closest('button')
      if (!taste) return
      if (taste===formatwahl) return werkzeugeZeigen(leiste.hidden)
      const {format:name,entfernen} = taste.dataset
      if (entfernen) return editor.mediumEntfernen(taste)
      if (name==='datei') dateien.click()
      else if (name==='vorschau') umschalten(vorschau.hidden)
      else if (name) format(name)
    })
    if (formatwahl) rahmen.addEventListener('keydown',e => {
      if (e.key!=='Escape' || leiste.hidden) return
      e.stopPropagation()
      werkzeugeZeigen(false)
      editor.fokus()
    })
    verweise.verbinden(feld,einfuegen,editor.ansicht)
    rahmen.addEventListener('keydown',e => {
      if (![feld,editor.ansicht].includes(e.target)) return
      if (e.target===editor.ansicht && e.key==='Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && feld.onkeydown) return feld.onkeydown(e)
      if (!(e.metaKey || e.ctrlKey) || e.isComposing) return
      const aktion = {b:'fett',i:'kursiv'}[e.key.toLowerCase()]
      if (!aktion) return
      e.preventDefault()
      format(aktion)
    })
    feld.addEventListener('input',() => {
      if (feld.hidden) umschalten(false)
      anpassen()
    })
    dateien.addEventListener('change',() => {
      bilderHinzufuegen([...dateien.files])
      dateien.value=''
    })
    rahmen.addEventListener('paste',e => {
      if (!e.clipboardData.files.length) return
      e.preventDefault()
      bilderHinzufuegen([...e.clipboardData.files])
    })
    rahmen.addEventListener('dragover',e => {
      if (e.dataTransfer.types.includes('Files')) e.preventDefault()
    })
    rahmen.addEventListener('drop',e => {
      if (!e.dataTransfer.files.length) return
      e.preventDefault()
      bilderHinzufuegen([...e.dataTransfer.files])
    })
    feld.form?.addEventListener('submit',e => {
      const bilder=new Set([...vorlaeufig.keys()].filter(id=>verwendet(feld.value,id)))
      const groesse=[...bilder].reduce((summe,id)=>summe+vorlaeufig.get(id).size,0)
      if (rahmen.ariaBusy!=='true' && groesse<=25*1024*1024 && bilder.size<=20) return
      e.preventDefault()
      e.stopImmediatePropagation()
      hinweis(bilder.size>20?'Bitte füge höchstens 20 Dateien ein.':groesse>25*1024*1024?'Bitte füge höchstens 25 MB an Dateien auf einmal hinzu.':'Die Datei wird noch verarbeitet.')
    },true)
    anpassen()
  }
  // Entwürfe der eigenen Korrekturen bleiben beim Datenabgleich im aktuellen Tab.
  const korrekturen=new Map()
  const schluessel=i=>notizSchluessel()+'/'+i
  function kommentar(i) {
    const liste={aufgabe:aufgaben,feedback:daten.feedback,wissen:daten.dokumente}[seite]
    return frage?frage.beitraege[i]:liste?.find(e=>e.id===id)?.kommentare?.[i]
  }
  // Nach dem Abschluss einer Diskussion kann nur noch die Verwaltung löschen.
  const darfLoeschen=(k,geschlossen)=>!k.geloescht && (!!profil().verwaltung || (k.person===profil().name && !geschlossen))
  function korrektur(k,i,geschlossen) {
    const eigen=k.person===profil().name
    const entwurf=eigen && korrekturen.get(schluessel(i))
    if (!entwurf) {
      if (k.geloescht) return {stift:'',inhalt:`<p class="geloescht">${loeschungen.wortlaut}</p>`}
      const stift=(eigen && !geschlossen?taste('kommentar-aendern','stift','Kommentar bearbeiten',i):'')+
        (darfLoeschen(k,geschlossen)?taste('kommentar-loeschen','loeschen','Kommentar löschen',i):'')
      return {stift,inhalt:k.umfrage && k.umfrage.titel===k.inhalt?'':lesen(k.inhalt)}
    }
    const konflikt=geschlossen || k.geloescht || k.inhalt!==entwurf.basis
    const meldung=k.geloescht?loeschungen.wortlaut:geschlossen?'Die Diskussion wurde inzwischen abgeschlossen.':'Dieser Kommentar wurde inzwischen geändert.'
    return {stift:'',inhalt:`<form id="korrektur-${i}" data-korrektur="${i}" ${konflikt?'data-konflikt':''}>
      ${konflikt?'<p role="alert">'+meldung+' Kopiere deinen Entwurf vor dem Abbrechen.</p>':''}
      ${editor({bezeichnung:'Kommentar bearbeiten',platzhalter:'',wert:entwurf.inhalt,pflicht:true,zeilen:2})}
      <div class="aktionen">
        ${knopf('kommentar-verwerfen','Abbrechen',i,'dezent')}
        <button type="submit" class="primaer" disabled>Speichern</button>
      </div>
    </form>`}
  }
  function bearbeiten(i) {
    const k=kommentar(i)
    if (!k || k.geloescht || k.person!==profil().name || (frage && istAbgeschlossen(frage))) return
    korrekturen.set(schluessel(i),{basis:k.inhalt,inhalt:k.inhalt,dateien:new Set()})
    zeichnen()
    const eingabe=$('#korrektur-'+i+' textarea')
    eingabe.setSelectionRange(eingabe.value.length,eingabe.value.length)
    eingabe.editor.fokus({preventScroll:true})
  }
  function beenden(i,gespeichert='') {
    for (const id of korrekturen.get(schluessel(i)).dateien) {
      if (!verwendet(gespeichert,id)) vorlaeufig.delete(id)
    }
    korrekturen.delete(schluessel(i))
    zeichnen()
    $(`[data-aktion="kommentar-aendern"][data-wert="${i}"]`)?.focus({preventScroll:true})
  }
  function speichern(form) {
    const i=form.dataset.korrektur
    const entwurf=korrekturen.get(schluessel(i))
    const k=kommentar(i)
    if (!k || k.person!==profil().name || k.inhalt!==entwurf?.basis || (frage && istAbgeschlossen(frage))) return
    const inhalt=form.elements.inhalt.value
    if (!inhalt.trim() || inhalt===k.inhalt) return
    k.inhalt=inhalt
    k.bearbeitet=true
    sichern()
    beenden(i,inhalt)
  }
  function loeschen(i) {
    const k=kommentar(i), ort=notizSchluessel()
    if (!k || !darfLoeschen(k,frage && istAbgeschlossen(frage))) return
    const stand=JSON.stringify([k.person,k.zeit,k.inhalt])
    const dialog=document.createElement('dialog')
    dialog.className='linkeingabe loeschfrage'
    dialog.setAttribute('aria-labelledby','loeschfrage')
    dialog.innerHTML=`<form method="dialog">
      <h2 id="loeschfrage">Kommentar löschen?</h2>
      <p>${k.person===profil().name?'Dein Kommentar':'Der Kommentar von '+text(k.person)} wird für alle entfernt${k.umfrage?', auch die Umfrage und ihre Stimmen':''}. Das lässt sich nicht rückgängig machen.</p>
      <div class="aktionen"><button type="button" class="sekundaer" autofocus>Abbrechen</button><button type="submit" class="primaer">Löschen</button></div></form>`
    dialog.querySelector('button').onclick=()=>dialog.close()
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault()
      dialog.close()
      // Der Abgleich läuft bei offener Rückfrage weiter. Nur den gezeigten Stand löschen.
      const jetzt=notizSchluessel()===ort && kommentar(i)
      if (!jetzt || !darfLoeschen(jetzt,frage && istAbgeschlossen(frage)) || JSON.stringify([jetzt.person,jetzt.zeit,jetzt.inhalt])!==stand) {
        return hinweis('Der Kommentar wurde inzwischen geändert. Bitte prüfe ihn noch einmal.')
      }
      const liste=frage?frage.beitraege:{aufgabe:aufgaben,feedback:daten.feedback,wissen:daten.dokumente}[seite].find(e=>e.id===id).kommentare
      liste[i]=loeschungen.leeren(jetzt)
      sichern()
      zeichnen()
      const zeile=alle('.austausch .beitragszeile')[i]
      zeile.tabIndex=-1
      zeile.focus({preventScroll:true})
    }
    dialog.onclose=()=>dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
  }
  function nachher(beitragBleibt) {
    for (const rahmen of alle('.schreibfeld')) {
      if (!beitragBleibt || !rahmen.closest('#beitrag')) verbinden(rahmen)
    }
    bilderAnzeigen()
  }
  const hatEntwurf=()=>umfrageanhaenge.hatEntwurf() || korrekturen.size>0 || vorlaeufig.size>0
  return {hatEntwurf,lesen,beschreibung,dateiLesen,agentenLesen,mitLinks,kurz,editor,nachher,bildpaket,verwendet,bestaetigen,entwurfLaden,korrektur,bearbeiten,beenden,speichern,loeschen}
})()
