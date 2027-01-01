// Das Textfeld behält den Originaltext für Speichern, Entwürfe und ältere Clients.
// Die sichtbaren Abschnitte merken sich ihre Grenzen darin, auch bei umbenannten @-Zielen.
const schreibansicht = (() => {
  const anhang=new RegExp('(?<!\\\\)'+dateiarten.verweis.source)
  function abschnitte(quelle,markdown) {
    const teile=[]
    let von=0,position=0,zaun=''
    function teil(bis,stil='',rand=0,titel,adresse) {
      if (bis<=von) return
      const inhalt=titel??quelle.slice(von+rand,bis-rand)
      teile.push({von,bis,stil,rand,inhalt,adresse,start:position,ende:position+inhalt.length})
      position+=inhalt.length
      von=bis
    }
    const muster=new RegExp(anhang.source+/|(?<![\\!])\[((?:\\.|[^\]\\\n])+)\]\(((?:\\.|[^\s()\\]|\([^\s()]*\))+)\)|(?<!\\)(?<zeichen>\*\*|__|\*|_)(?!\s)([^*_\n]+?)(?<!\s)\k<zeichen>|`+[^`\n]*`+|https?:\/\/[^\s<>]+/.source,'g')
    // Nur in Aufgaben startet die Anrede einen Auftrag. Das Zeichen kommt aus der Gestaltung, der Text bleibt gleich.
    const auftrag=seite==='aufgabe' && auftragswunsch.marke(quelle)
    if (auftrag) {
      teil(auftrag.von)
      teil(auftrag.bis,'auftragsmarke')
    }
    let offset=0
    for (const zeile of quelle.split('\n')) {
      const anfang=offset
      offset+=zeile.length+1
      const marke=/^ {0,3}(`{3,}|~{3,})/.exec(zeile)?.[1]
      if (zaun) {
        if (marke?.startsWith(zaun)) zaun=''
        continue
      }
      if (marke) { zaun=marke; continue }
      if (/^(?: {4}|\t)/.test(zeile)) continue
      const block=/^ {0,3}(#{1,6}|>) +(?=\S)/.exec(zeile)
      if (block) {
        teil(anfang)
        teil(anfang+block[0].length,'absatzmarke',0,'\u200b')
      }
      const erster=teile.length
      const liste=/^ {0,3}([-+*]|\d{1,9}[.)])(?= )/.exec(zeile)
      if (liste) {
        teil(anfang+liste[0].length-liste[1].length)
        teil(anfang+liste[0].length,'punkt',0,liste[1].length===1?'•':liste[1])
      }
      for (const fund of zeile.matchAll(muster)) {
        const [ganz,beschreibung,medium,kennung,label,url,zeichen]=fund
        const start=anfang+fund.index,ende=start+ganz.length
        if (start<von) continue
        if (ganz.startsWith('`')) {
          const rand=ganz.match(/^`+/)[0].length
          if (ganz.length<=rand*2 || !ganz.endsWith('`'.repeat(rand))) continue
          teil(start)
          teil(ende,'code',rand)
        } else if (medium) {
          // Zwei unsichtbare Textstellen um das Objekt geben dem Browser echte
          // Cursorpositionen. Im Markdown bleibt das Medium eine Einheit.
          teil(start)
          teil(ende,medium,0,'\u2060\ufffc\u2060',kennung)
          teile.at(-1).beschreibung=beschreibung || dateiarten.arten[medium].titel
        } else if (zeichen) {
          if (zeichen.startsWith('_') && /\w/.test(zeile[fund.index-1]||'')) continue
          teil(start)
          teil(ende,zeichen.length===2?'strong':'em',zeichen.length)
        } else if (url && markdown.validateLink(url)) {
          const name=markdown.utils.unescapeAll(label)
          const ziel=name.startsWith('@') && verweise.anzeige(url,name)
          teil(start)
          teil(ende,ziel?'erwaehnung':'link',1,ziel?.titel||name,url)
        } else if (!url) {
          teil(start)
          teil(ende,'adresse')
        }
      }
      if (block) {
        teil(offset-1)
        const klasse=block[1]==='>'?'schreibzitat':'titel'+block[1].length
        for (let i=erster;i<teile.length;i++) teile[i].block=klasse
        if (klasse==='schreibzitat') teile[erster-1].block='zitatbeginn'
      }
    }
    teil(quelle.length)
    return teile
  }

  function verbinden(feld,markdown,bildAnzeigen) {
    const ansicht=document.createElement('div')
    ansicht.className='schreibansicht'
    ansicht.setAttribute('contenteditable','plaintext-only')
    ansicht.setAttribute('role','textbox')
    ansicht.setAttribute('aria-multiline','true')
    ansicht.setAttribute('aria-label',feld.getAttribute('aria-label')||feld.placeholder||'Text')
    if (feld.required) ansicht.setAttribute('aria-required','true')
    if (feld.hasAttribute('aria-describedby')) ansicht.setAttribute('aria-describedby',feld.getAttribute('aria-describedby'))
    feld.after(ansicht)
    const schalter=feld.closest('.schreibfeld').querySelector('[data-format=markdown]')
    let teile=[],roh=false,vorher=feld.value,komposition=false,umbruch=false
    const zurueck=[],vor=[]
    let weiterschreiben
    const aktiv=()=>!ansicht.hidden && !feld.hidden

    function sichtposition(knoten,offset) {
      const r=document.createRange()
      r.selectNodeContents(ansicht)
      r.setEnd(knoten,offset)
      const pos=r.toString().length
      const medium=teile.find(t=>t.beschreibung && t.start<pos && t.ende>pos)
      if (!medium) return pos
      return pos===medium.start+1?medium.start:medium.ende
    }
    function auswahl() {
      const s=getSelection()
      if (!ansicht.contains(s.anchorNode) || !ansicht.contains(s.focusNode)) return null
      const a=sichtposition(s.anchorNode,s.anchorOffset),b=sichtposition(s.focusNode,s.focusOffset)
      return {start:Math.min(a,b),ende:Math.max(a,b),richtung:a>b?'backward':'forward'}
    }
    function original(pos,seite) {
      const t=teile.find(t=>t.ende>pos)
      if (!t) return vorher.length
      if (t.beschreibung) return pos<=t.start+1?t.von:t.bis
      if (pos===t.start) return t.von
      if (t.stil==='erwaehnung') return seite==='links'?t.von:t.bis
      return t.von+t.rand+pos-t.start
    }
    function mitMedium(s) {
      return s && s.start<s.ende && teile.some(t=>t.beschreibung && t.start<s.ende && t.ende>s.start)
    }
    function merken() {
      const s=aktiv() && auswahl()
      if (!s) return
      const a=original(s.start,'links')
      feld.setSelectionRange(a,s.start===s.ende?a:original(s.ende,'rechts'),s.richtung)
    }
    function punkt(pos) {
      const medium=teile.findIndex(t=>t.beschreibung && (pos===t.von || pos===t.bis))
      if (medium>=0) {
        const rand=ansicht.childNodes[medium]
        return pos===teile[medium].von?[rand.firstChild,0]:[rand.lastChild,1]
      }
      const i=teile.findIndex(t=>pos<=t.bis)
      if (i<0) return [ansicht,ansicht.childNodes.length]
      const t=teile[i],element=ansicht.childNodes[i]
      if (t.beschreibung) return [element.firstChild,0]
      if (pos===t.bis) return [element.firstChild,t.inhalt.length]
      if (pos===t.von) return [ansicht,i]
      return [element.firstChild,Math.max(0,Math.min(t.inhalt.length,pos-t.von-t.rand))]
    }
    // Eine leere Auswahl am Ende eines Abschnitts hat nicht immer eine messbare Position.
    // Den Buchstaben selbst messen, ohne Auswahl oder Eingabefokus zu verändern.
    function zeichenPosition(index) {
      const i=teile.findIndex(t=>index<t.bis)
      const knoten=ansicht.childNodes[i]?.firstChild
      if (knoten?.nodeType!==Node.TEXT_NODE) return
      const offset=index-teile[i].von-teile[i].rand
      if (knoten.data[offset]!==feld.value[index]) return
      const bereich=document.createRange()
      bereich.setStart(knoten,offset)
      bereich.setEnd(knoten,offset+1)
      return bereich.getBoundingClientRect()
    }
    function fokus(optionen) {
      if (!aktiv()) return feld.focus(optionen)
      const a=punkt(feld.selectionStart),b=punkt(feld.selectionEnd),rueckwaerts=feld.selectionDirection==='backward'
      ansicht.focus(optionen)
      const s=getSelection()
      if (rueckwaerts) s.setBaseAndExtent(...b,...a)
      else s.setBaseAndExtent(...a,...b)
      if (s.isCollapsed && s.rangeCount) {
        if (feld.selectionEnd===feld.value.length && ansicht.lastChild?.nodeName==='BR') {
          ansicht.scrollTop=ansicht.scrollHeight
          return
        }
        const ort=s.getRangeAt(0).getBoundingClientRect(),rahmen=ansicht.getBoundingClientRect()
        if (ort.height && ort.bottom>rahmen.bottom) ansicht.scrollTop+=ort.bottom-rahmen.bottom+5
        if (ort.height && ort.top<rahmen.top) ansicht.scrollTop-=rahmen.top-ort.top+5
      }
    }
    function zeichnen(fokussieren=false) {
      const hatteFokus=fokussieren || [feld,ansicht].includes(document.activeElement)
      teile=roh?[]:abschnitte(feld.value,markdown)
      const sichtbar=teile.some(t=>t.stil)
      feld.classList.toggle('mit-schreibansicht',sichtbar)
      ansicht.hidden=!sichtbar || feld.hidden
      schalter.setAttribute('aria-pressed',String(roh))
      if (sichtbar) {
        const inhalt=document.createDocumentFragment()
        const medien=[...ansicht.querySelectorAll('.schreibmedium')]
        for (const t of teile) {
          if (t.beschreibung) {
            const {titel:art,dokument}=dateiarten.arten[t.stil]
            let el=medien.find(e=>e.dataset.medium===t.stil+':'+t.adresse && e.dataset.name===t.beschreibung)
            if (!el) {
              el=document.createElement('span')
              el.className='schreibmedium'
              el.dataset.medium=t.stil+':'+t.adresse
              el.dataset.name=t.beschreibung
              el.contentEditable='false'
              el.append(t.inhalt[1])
              if (dokument) {
                el.insertAdjacentHTML('beforeend',dokumentvorschau.block(t.stil,t.adresse,t.beschreibung))
                bildAnzeigen(el.firstElementChild)
              } else {
                const video=t.stil==='video'
                const bild=document.createElement(video?'video':'img')
                bild.dataset.bild=t.adresse
                bild.draggable=false
                if (video) {
                  bild.controls=bild.playsInline=true
                  bild.preload='metadata'
                  bild.setAttribute('aria-label',t.beschreibung)
                  el.append(bild)
                } else {
                  const ansehen=document.createElement('button')
                  ansehen.type='button'
                  ansehen.dataset.ansehen=t.adresse
                  ansehen.title='Bild vergrößern'
                  ansehen.setAttribute('aria-label',ansehen.title+' · '+t.beschreibung)
                  bild.alt=t.beschreibung
                  ansehen.append(bild)
                  el.append(ansehen)
                }
                bild.addEventListener(video?'loadedmetadata':'load',()=>{
                  if (document.activeElement===ansicht && ansicht.contains(bild) &&
                      feld.selectionEnd===feld.value.length && feld.selectionStart===feld.selectionEnd) {
                    ansicht.scrollTop=ansicht.scrollHeight
                  }
                },{once:true})
                bildAnzeigen(bild)
              }
              const entfernen=document.createElement('button')
              entfernen.type='button'
              entfernen.dataset.entfernen=t.adresse
              entfernen.title=art+' entfernen'
              entfernen.setAttribute('aria-label',entfernen.title+' · '+t.beschreibung)
              entfernen.innerHTML=icon('schliessen',16)
              el.append(entfernen)
            } else medien.splice(medien.indexOf(el),1)
            const rand=document.createElement('span')
            rand.className='medienzeile'
            rand.append(t.inhalt[0],el,t.inhalt[2])
            inhalt.append(rand)
            continue
          }
          const el=document.createElement(['strong','em','code'].includes(t.stil)?t.stil:'span')
          if (t.stil) el.className=t.stil
          if (t.block) el.classList.add('schreibblock',t.block)
          if (t.adresse) el.title=t.adresse
          el.textContent=t.inhalt
          inhalt.append(el)
        }
        // Die letzte Leerzeile braucht ein echtes Ziel für den Cursor. Das br
        // ändert weder textContent noch die Zeichenpositionen im Markdown.
        if (feld.value.endsWith('\n')) inhalt.append(document.createElement('br'))
        ansicht.replaceChildren(inhalt)
      } else ansicht.replaceChildren()
      if (hatteFokus && !feld.hidden && (sichtbar || document.activeElement!==feld)) fokus({preventScroll:true})
    }

    // Schneidet die Auswahl einen Link oder eine Hervorhebung an, braucht das
    // verbleibende Stück weiterhin beide Markdown-Ränder. Leerraum bleibt außen.
    function rest(t,inhalt) {
      const kern=inhalt.trim()
      if (!kern) return inhalt
      const zeichen=vorher.slice(t.von,t.von+t.rand)
      const markiert=t.stil==='link'
        ? '['+kern.replace(/[\\[\]]/g,'\\$&')+']('+t.adresse+')'
        : zeichen+kern+zeichen
      return inhalt.replace(kern,()=>markiert)
    }

    // Nur den bearbeiteten Bereich ersetzen. Unbekannte Markdown-Syntax, Ziele und
    // Anhänge außerhalb der Auswahl bleiben dabei Zeichen für Zeichen erhalten.
    function ersetzen(start,ende,wert) {
      let a=original(start,'links'),b=original(ende,'rechts'),position
      const t=teile.find(t=>t.start<=start && t.ende>=ende && t.rand && t.stil!=='erwaehnung')
      // Beim Überschreiben des Platzhalters bleiben weitere Buchstaben fett bzw. kursiv.
      // Leerzeichen stehen bis zum nächsten Wort hinter den abschließenden Sternchen.
      const innen=weiterschreiben
      weiterschreiben=null
      if (innen && start===ende && start===innen.stelle && wert && !wert.includes('\n')) {
        const zusatz=innen.abstand+wert
        const abstand=zusatz.match(/\s*$/)[0]
        a=innen.position
        const zeichen=vorher.slice(a,a+innen.rand)
        b=a+zeichen.length+innen.abstand.length
        wert=zusatz.trimEnd()+zeichen+abstand
        weiterschreiben={...innen,position:a+zusatz.trimEnd().length,stelle:start+zusatz.length-innen.abstand.length,abstand}
      } else if (t && start!==ende && (wert || start!==t.start || ende!==t.ende)) {
        a=t.von+t.rand+start-t.start
        b=t.von+t.rand+ende-t.start
        if (wert && ende===t.ende && ['strong','em'].includes(t.stil) && !wert.includes('\n')) {
          weiterschreiben={position:a+wert.length,stelle:start+wert.length,rand:t.rand,abstand:''}
        }
      } else if (start===ende) b=a
      else if (!t) {
        const rand=pos=>teile.find(t=>t.rand && t.stil!=='erwaehnung' && t.start<pos && pos<t.ende)
        const links=rand(start),rechts=rand(ende)
        if (links) {
          a=links.von
          wert=rest(links,links.inhalt.slice(0,start-links.start))+wert
        }
        if (rechts) {
          position=a+wert.length
          wert+=rest(rechts,rechts.inhalt.slice(ende-rechts.start))
          b=rechts.bis
        }
      }
      feld.setRangeText(wert,a,b,'end')
      if (position!==undefined) feld.setSelectionRange(position,position)
      feld.dispatchEvent(new Event('input',{bubbles:true}))
    }
    function veraenderung() {
      const alt=teile.map(t=>t.inhalt).join(''),neu=ansicht.textContent
      let a=0,b=alt.length,c=neu.length
      const grenze=auswahl()?.ende??c
      while (a<b && a<grenze && alt[a]===neu[a]) a++
      while (b>a && c>a && alt[b-1]===neu[c-1]) {b--;c--}
      if (a===b && a===c) return zeichnen()
      ersetzen(a,b,neu.slice(a,c))
    }
    function rueckgaengig(wiederholen) {
      const stapel=wiederholen?vor:zurueck,eintrag=stapel.pop()
      if (!eintrag) return
      const ziel=wiederholen?zurueck:vor
      ziel.push({wert:feld.value,position:feld.selectionEnd,mitMedien:teile.some(t=>t.beschreibung)})
      weiterschreiben=null
      vorher=feld.value=eintrag.wert
      feld.setSelectionRange(eintrag.position,eintrag.position)
      feld.dispatchEvent(new Event('input',{bubbles:true}))
    }
    feld.addEventListener('keydown',e=>{
      if (roh || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase()!=='z') return
      // Nach dem Entfernen des letzten Bildes kann wieder das einfache Textfeld aktiv sein.
      if (e.shiftKey?vor.length:zurueck.at(-1)?.mitMedien) {
        e.preventDefault()
        rueckgaengig(e.shiftKey)
      }
    })
    ansicht.addEventListener('keydown',e=>{
      if (e.isComposing) return
      if (['Home','End','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) weiterschreiben=null
      umbruch=e.shiftKey && e.key==='Enter'
      merken()
      if (e.target!==ansicht) return
      if (!e.metaKey && !e.ctrlKey && !e.altKey && ['ArrowLeft','ArrowRight'].includes(e.key)) {
        const s=auswahl()
        if (s && (s.start===s.ende || e.shiftKey)) {
          const links=e.key==='ArrowLeft',pos=s.richtung==='backward'?s.start:s.ende
          const t=teile.find(t=>t.beschreibung && (t.start===pos || t.ende===pos))
          if (t) {
            // Über den Block in einem Schritt. Vom Block weg übernimmt der
            // Browser den nächsten Buchstaben oder Zeilenumbruch.
            const sprung=links?pos===t.ende:pos===t.start
            if (sprung) e.preventDefault()
            const ort=punkt(links?t.von:t.bis)
            if (e.shiftKey) getSelection().extend(...ort)
            else getSelection().collapse(...ort)
            merken()
            return
          }
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='z') {
        e.preventDefault()
        rueckgaengig(e.shiftKey)
      }
    })
    ansicht.addEventListener('pointerdown',e=>{
      weiterschreiben=null
      const medium=e.target.closest('.schreibmedium')
      if (medium && !e.target.closest('video')) e.preventDefault()
      if (e.button!==0 || e.shiftKey || e.target.closest('button,video')) return
      for (const el of ansicht.querySelectorAll('.schreibmedium')) {
        const ort=el.getBoundingClientRect()
        if (e.clientY<ort.top || e.clientY>ort.bottom) continue
        if (e.clientX>ort.left+2 && e.clientX<ort.right-2) continue
        if (e.clientX<ort.left-7 || e.clientX>ort.right+7) continue
        const t=teile[[...ansicht.childNodes].indexOf(el.parentNode)]
        const pos=e.clientX<=ort.left+2?t.von:t.bis
        e.preventDefault()
        feld.setSelectionRange(pos,pos)
        return fokus({preventScroll:true})
      }
    })
    for (const art of ['keyup','pointerup','blur']) ansicht.addEventListener(art,merken)
    ansicht.addEventListener('beforeinput',e=>{
      if (e.isComposing || !e.cancelable) return
      if (['historyUndo','historyRedo'].includes(e.inputType)) {
        e.preventDefault()
        return rueckgaengig(e.inputType==='historyRedo')
      }
      const s=auswahl()
      if (!s) return
      if (e.inputType.startsWith('delete') && mitMedium(s)) {
        e.preventDefault()
        return ersetzen(s.start,s.ende,'')
      }
      if (s.start===s.ende && ['deleteContentBackward','deleteContentForward'].includes(e.inputType)) {
        const rueckwaerts=e.inputType==='deleteContentBackward'
        const medium=teile.find(t=>t.beschreibung && (rueckwaerts?t.ende:t.start)===s.start)
        if (medium) {
          e.preventDefault()
          return ersetzen(medium.start,medium.ende,'')
        }
        const rand=teile.find(t=>t.beschreibung && (rueckwaerts?t.start:t.ende)===s.start)
        if (rand && vorher[rueckwaerts?rand.von-1:rand.bis]==='\n') {
          const a=s.start-(rueckwaerts?1:0)
          e.preventDefault()
          return ersetzen(a,a+1,'')
        }
      }
      if (e.inputType==='insertLineBreak' || e.inputType==='insertParagraph') {
        e.preventDefault()
        const text=vorher.slice(0,original(s.start,'links')).split('\n').pop()
        const liste=/^( {0,3})([-*+]|\d+[.)]) (.*)$/.exec(text)
        if (!liste || umbruch) return ersetzen(s.start,s.ende,'\n')
        if (!liste[3]) return ersetzen(s.start-text.length,s.ende,'')
        const marker=liste[2].length===1?liste[2]:(parseInt(liste[2],10)+1)+liste[2].at(-1)
        return ersetzen(s.start,s.ende,'\n'+liste[1]+marker+' ')
      }
      if (e.inputType==='insertText' && e.data!=null) {
        e.preventDefault()
        ersetzen(s.start,s.ende,e.data)
      }
    })
    // Die Zwischenablage bekommt den echten Verweis. Damit lassen sich auch
    // ganze Blöcke innerhalb des Beitrags ausschneiden und wieder einsetzen.
    for (const art of ['copy','cut']) ansicht.addEventListener(art,e=>{
      const s=auswahl()
      if (!e.clipboardData || !mitMedium(s)) return
      e.preventDefault()
      e.clipboardData.setData('text/plain',vorher.slice(original(s.start,'links'),original(s.ende,'rechts')))
      if (art==='cut') ersetzen(s.start,s.ende,'')
    })
    ansicht.addEventListener('paste',e=>{
      e.preventDefault()
      const s=auswahl()
      if (s && !e.clipboardData.files.length) ersetzen(s.start,s.ende,e.clipboardData.getData('text/plain'))
    })
    ansicht.addEventListener('compositionstart',()=>komposition=true)
    ansicht.addEventListener('compositionend',()=>{komposition=false;veraenderung()})
    ansicht.addEventListener('input',e=>{
      e.stopPropagation()
      if (!komposition) veraenderung()
    })
    feld.addEventListener('input',()=>{
      if (vorher!==feld.value) {
        if (aktiv() || !roh) {
          zurueck.push({wert:vorher,position:feld.selectionStart+vorher.length-feld.value.length,mitMedien:teile.some(t=>t.beschreibung)})
          if (zurueck.length>80) zurueck.shift()
          vor.length=0
        }
        vorher=feld.value
      }
      zeichnen()
      if (aktiv() && document.activeElement===ansicht) feld.dispatchEvent(new CustomEvent('verweissuche'))
    })
    zeichnen()
    function mediumEntfernen(taste) {
      // Bei mehrmals eingebundenen Medien nur das gewählte Vorkommen ersetzen.
      const element=taste.closest('.schreibmedium')
      const teil=teile[[...ansicht.childNodes].indexOf(element.parentNode)]
      if (!teil?.beschreibung || teil.adresse!==taste.dataset.entfernen) return
      ersetzen(teil.start,teil.ende,'')
      fokus()
    }
    function formatBeenden(name) {
      const passt=weiterschreiben && name===(weiterschreiben.rand===2?'fett':'kursiv')
      weiterschreiben=null
      return passt
    }
    return {ansicht,fokus,zeichnen,zeichenPosition,formatBeenden,mediumEntfernen,wechsel(){roh=!roh;zeichnen(true)}}
  }
  function fokussieren(feld,optionen) {
    if (feld?.editor) feld.editor.fokus(optionen)
    else feld?.focus(optionen)
  }
  return {verbinden,fokussieren}
})()
