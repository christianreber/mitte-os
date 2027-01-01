// Dasselbe Menüverhalten für @-Verweise und die Empfängersuche.
function vorschlaegeAusrichten(liste,ort) {
  // Auf dem Telefon verkleinert die Tastatur nur den sichtbaren Ausschnitt.
  const sicht = window.visualViewport || {offsetLeft:0,offsetTop:0,width:innerWidth,height:innerHeight}
  const abstand = 6, rand = 8
  const darunter = sicht.offsetTop+sicht.height-rand-ort.unten-abstand
  const darueber = ort.oben-abstand-sicht.offsetTop-rand
  liste.style.maxHeight = ''
  liste.style.maxWidth = sicht.width-2*rand+'px'
  const hoehe = liste.offsetHeight
  const nachUnten = darunter>=hoehe || darunter>=darueber
  const platz = Math.max(0,Math.min(hoehe,nachUnten ? darunter : darueber))
  liste.style.maxHeight = platz+'px'
  liste.style.top = (nachUnten ? ort.unten+abstand : ort.oben-abstand-platz)+'px'
  liste.style.left = Math.max(sicht.offsetLeft+rand,Math.min(ort.links,sicht.offsetLeft+sicht.width-rand-liste.offsetWidth))+'px'
}

// Verweise auf Mitglieder und Seiten stehen als Markdown-Link im Text, zum Beispiel [@Kim](/os/mitglieder/1).
// Das @ am Anfang des Linktexts kennzeichnet sie. Es gilt die Kennung in der Adresse, angezeigt wird der aktuelle Name oder Titel.
const verweise = (() => {
  const seitenarten = {
    wissen:{liste:()=>daten.dokumente, titel:a=>a.fassungen.at(-1).titel, symbol:()=>'buch', art:()=>'Dokumentation'},
    projekt:{liste:()=>projekte, titel:p=>p.titel, symbol:p=>projektmotiv(p), art:()=>'Projekt'},
    aufgabe:{liste:()=>aufgaben, titel:a=>a.titel, symbol:()=>'aufgaben', art:a=>kuerzel(a)},
    frage:{liste:()=>fragen, titel:f=>f.titel, symbol:()=>'diskussion', art:f=>istAbgeschlossen(f)?'Abgeschlossen':'Offene Frage'},
    entscheidung:{liste:()=>fragen.filter(f=>beschluss(f)), titel:f=>f.titel, symbol:()=>'entscheidung', art:()=>'Entscheidung'},
    feedback:{liste:()=>daten.feedback||[], titel:t=>t.titel, symbol:()=>'chat', art:()=>'Feedback'},
    teams:{liste:()=>daten.teams, titel:t=>t.name, symbol:()=>'teams', art:()=>'Team'}
  }

  // Ein gelöschtes Ziel behält den Titel, der im Text steht.
  function anzeige(adresse,linktext) {
    const [,art,id] = /^\/os\/([a-z]+)\/([^/?#]+)$/.exec(adresse) || []
    if (art==='mitglieder') {
      const konto = daten.konten.find(k => String(k.konto)===id)
      return {titel:konto ? '@'+konto.name : linktext}
    }
    if (!Object.hasOwn(seitenarten,art)) return null
    const {liste,titel,symbol} = seitenarten[art]
    const eintrag = liste().find(e => e.id===id)
    return eintrag ? {titel:titel(eintrag), symbol:symbol(eintrag)} : {titel:linktext.slice(1)}
  }

  function treffer(wert) {
    const suche = wert.toLowerCase()
    const rang = titel => {
      const name = titel.toLowerCase()
      return name===suche ? 0 : name.startsWith(suche) ? 1 : name.includes(' '+suche) ? 2 : 3
    }
    const auswahl = (liste,anzahl) => liste.sort((a,b) => rang(a.titel)-rang(b.titel)).slice(0,anzahl)
      .map(e => ({...e, titel:e.titel.replace(/\s+/g,' ')}))
    const mitglieder = daten.konten.filter(k => k.status==='aktiv' && k.konto && k.name.toLowerCase().includes(suche))
      .map(k => ({gruppe:'Mitglieder', ziel:'mitglieder/'+k.konto, titel:k.name, motiv:bild(k.name), art:''}))
    const seiten = Object.entries(seitenarten).flatMap(([bereich,{liste,titel,symbol,art}]) => liste()
      // Eine entschiedene Frage erscheint einmal, und zwar als Entscheidung.
      .filter(e => (bereich!=='frage' || !beschluss(e)) && (titel(e).toLowerCase().includes(suche) ||
        bereich==='aufgabe' && /\d/.test(suche) && kuerzel(e).toLowerCase().startsWith(suche)))
      .map(e => ({gruppe:'Seiten', ziel:bereich+'/'+e.id, titel:titel(e), motiv:icon(symbol(e),16), art:art(e)})))
    return [...auswahl(mitglieder,5), ...auswahl(seiten,8)]
  }
  const alsMarkdown = ({ziel,titel}) => `[@${titel.replace(/[\\[\]*_`~<&]/g,'\\$&')}](/os/${ziel})`

  // Vor dem @ darf nichts stehen, was zu einer E-Mail-Adresse, einem Link oder einem fertigen Verweis gehört.
  function eingabe(feld) {
    const ende = feld.selectionStart
    if (ende!==feld.selectionEnd) return null
    const fund = /(?:^|[^\p{L}\p{N}_.+%/[-])@((?:[^\s@][^\n@]{0,79})?)$/u.exec(feld.value.slice(Math.max(0,ende-100),ende))
    return fund && {anfang:ende-fund[1].length-1, ende, suche:fund[1]}
  }

  // Position eines Zeichens im Textfeld. Ein unsichtbares Abbild bricht die Zeilen an denselben Stellen um.
  function stelle(feld,index) {
    const flaeche=eingabeflaeche(feld)
    if (flaeche!==feld) {
      const rahmen=flaeche.getBoundingClientRect()
      const zeichen=feld.editor.zeichenPosition(index)
      // Auch während des Neuzeichnens nur die sichtbare Schreibfläche als Bezug verwenden.
      const ort=zeichen?.height && zeichen.bottom>rahmen.top && zeichen.top<rahmen.bottom?zeichen:rahmen
      return {oben:ort.top,unten:ort.bottom,links:ort.left}
    }
    const stil = getComputedStyle(feld)
    const abbild = document.createElement('div')
    for (const name of ['font','letterSpacing','wordSpacing','lineHeight','tabSize','textIndent','padding','borderWidth','borderStyle']) {
      abbild.style[name] = stil[name]
    }
    Object.assign(abbild.style,{position:'fixed',top:'0',left:'0',visibility:'hidden',boxSizing:'border-box',
      width:feld.offsetWidth+'px',whiteSpace:'pre-wrap',overflowWrap:'break-word'})
    const marke = document.createElement('span')
    marke.textContent = feld.value.slice(index).split(/\s/,1)[0] || '@'
    abbild.append(feld.value.slice(0,index),marke)
    document.body.append(abbild)
    const zeichen = marke.getClientRects()[0]
    const aussen = abbild.getBoundingClientRect()
    abbild.remove()
    const rahmen = feld.getBoundingClientRect()
    const oben = Math.min(Math.max(rahmen.top+zeichen.top-aussen.top-feld.scrollTop,rahmen.top),rahmen.bottom-zeichen.height)
    return {links:rahmen.left+zeichen.left-aussen.left, oben, unten:oben+zeichen.height}
  }

  // Höchstens eine Suche ist offen. Beim Neuzeichnen der Seite verschwindet die Liste mit ihrem Textfeld.
  let suche = null
  const eingabeflaeche=feld=>feld.editor && !feld.editor.ansicht.hidden?feld.editor.ansicht:feld
  function schliessen() {
    if (!suche) return
    const {feld,liste,ende} = suche
    suche = null
    ende.abort()
    liste.remove()
    for (const el of [feld,feld.editor?.ansicht]) {
      for (const name of ['aria-controls','aria-activedescendant','aria-autocomplete']) el?.removeAttribute(name)
    }
  }
  function ausrichten() {
    if (!suche) return
    const {feld,liste,anfang} = suche
    if (!feld.isConnected) return schliessen()
    vorschlaegeAusrichten(liste,stelle(feld,anfang))
  }
  function markieren(index) {
    const {feld,liste,eintraege} = suche
    suche.marke = (index+eintraege.length)%eintraege.length
    liste.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected','false')
    const eintrag = $('#verweis-'+suche.marke)
    eintrag.setAttribute('aria-selected','true')
    eingabeflaeche(feld).setAttribute('aria-activedescendant',eintrag.id)
    eintrag.scrollIntoView({block:'nearest'})
  }
  function uebernehmen(index) {
    const {feld,einfuegen,anfang,position,eintraege} = suche
    schliessen()
    // Eine offene Texteingabe des Telefons würde den Suchtext sonst noch einmal einsetzen.
    if (feld.dataset.eingabe) eingabeflaeche(feld).blur()
    feld.setSelectionRange(anfang,position)
    const abstand = /^[\s.,;:!?)]/.test(feld.value.slice(position)) ? '' : ' '
    einfuegen((eintraege[index].auftrag?'@mitte':alsMarkdown(eintraege[index]))+abstand)
  }
  function oeffnen(feld,einfuegen,ziel) {
    const fund = eingabe(feld)
    if (fund?.anfang!==Number(feld.dataset.verworfen)) delete feld.dataset.verworfen
    const eintraege = fund && !feld.dataset.verworfen ? treffer(fund.suche) : []
    if (fund && !feld.dataset.verworfen && seite==='aufgabe' && ['kommentar','aufgaben-editor'].includes(feld.form?.id) &&
        !feld.value.slice(0,fund.anfang).trim() && 'mitte'.startsWith(fund.suche.toLowerCase())) {
      eintraege.unshift({gruppe:'Agent',auftrag:true,ziel:'@mitte',titel:'@mitte',motiv:'<img src="/os/medien/zeichen.webp" width="18" alt="">',art:'Claude Code in deinem Boat-Konto beauftragen'})
    }
    if (!eintraege.length) return schliessen()
    if (suche?.feld!==feld) {
      schliessen()
      const liste = document.createElement('div')
      liste.id = 'verweissuche'
      liste.setAttribute('role','listbox')
      liste.setAttribute('aria-label','Mitglieder und Seiten')
      liste.setAttribute('popover','manual')
      feld.closest('.schreibfeld').append(liste)
      liste.showPopover?.()
      // Der Fokus bleibt im Textfeld, auch wenn jemand einen Eintrag anklickt oder antippt.
      liste.onmousedown = e => e.preventDefault()
      liste.onpointermove = e => {
        const nummer = e.target.closest('[role=option]')?.dataset.nummer
        if (nummer && e.pointerType==='mouse' && Number(nummer)!==suche.marke) markieren(Number(nummer))
      }
      liste.onclick = e => {
        const eintrag = e.target.closest('[role=option]')
        if (eintrag) uebernehmen(Number(eintrag.dataset.nummer))
      }
      const ende = new AbortController()
      const {signal} = ende
      window.addEventListener('scroll',e => { if (e.target!==liste) ausrichten() },{capture:true,signal})
      for (const ereignis of ['resize','scroll']) window.visualViewport?.addEventListener(ereignis,ausrichten,{signal})
      suche = {feld,einfuegen,liste,ende}
      eingabeflaeche(feld).setAttribute('aria-autocomplete','list')
      eingabeflaeche(feld).setAttribute('aria-controls',liste.id)
    }
    Object.assign(suche,{anfang:fund.anfang, position:fund.ende, eintraege})
    const nummern = new Map(eintraege.map((e,i) => [e,i]))
    suche.liste.innerHTML = Object.entries(Object.groupBy(eintraege,e => e.gruppe)).map(([gruppe,liste]) =>
      `<div role="group" aria-label="${gruppe}"><div class="verweisgruppe" aria-hidden="true">${gruppe}</div>${liste.map(e =>
        `<div role="option" id="verweis-${nummern.get(e)}" data-nummer="${nummern.get(e)}" aria-selected="false">
          <span class="verweismotiv" aria-hidden="true">${e.motiv}</span><span class="verweistitel">${text(e.titel)}</span>${e.art?`<small>${text(e.art)}</small>`:''}
        </div>`).join('')}</div>`).join('')
    ausrichten()
    markieren(Math.max(0,eintraege.findIndex(e => e.ziel===ziel)))
  }

  function verbinden(feld,einfuegen,ansicht) {
    for (const ziel of [feld,ansicht].filter(Boolean)) {
      ziel.addEventListener('compositionstart',() => feld.dataset.eingabe='offen')
      ziel.addEventListener('compositionend',() => delete feld.dataset.eingabe)
      // Telefone melden fast jeden Buchstaben als laufende Texteingabe. Deshalb zählt hier auch isComposing.
      ziel.addEventListener('input',e => { if (e.isTrusted) oeffnen(feld,einfuegen) })
      ziel.addEventListener('verweissuche',e => oeffnen(feld,einfuegen,e.detail))
      ziel.addEventListener('blur',schliessen)
      ziel.addEventListener('click',() => { if (suche) oeffnen(feld,einfuegen) })
      ziel.addEventListener('keyup',e => {
        if (suche && ['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) oeffnen(feld,einfuegen)
      })
      ziel.addEventListener('keydown',e => {
        if (suche?.feld!==feld || e.isComposing) return
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) {
          if (e.key==='Enter') schliessen()
          return
        }
        const schritt = {ArrowDown:1,ArrowUp:-1}[e.key]
        if (!schritt && !['Enter','Tab','Escape'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        if (schritt) markieren(suche.marke+schritt)
        else if (e.key==='Escape') {
          // Nach Escape bleibt die Suche für dieses @ geschlossen.
          feld.dataset.verworfen = suche.anfang
          schliessen()
        } else uebernehmen(suche.marke)
      })
    }
  }
  // Neue Daten zeichnen die Seite neu. Eine offene Suche geht danach an derselben Stelle weiter.
  const offen = () => suche && suche.eintraege[suche.marke].ziel
  const fortsetzen = (feld,ziel) => feld?.dispatchEvent(new CustomEvent('verweissuche',{detail:ziel}))
  return {anzeige,treffer,eingabe,alsMarkdown,verbinden,offen,fortsetzen}
})()
