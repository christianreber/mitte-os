const dokumentation = (() => {
  // Artikelentwürfe bleiben im Tab. Kommentare gehören zum Artikel über alle Fassungen hinweg.
  const entwuerfe = new Map()
  const schluessel = id => JSON.stringify([profil().name,id])
  const finden = id => daten.dokumente.find(a => a.id === id)
  function aktuell(artikel) {
    const fassung=artikel.fassungen.at(-1)
    const anleitung=fassung.id==='vorlage' && vorlage(artikel.id)
    if (anleitung) fassung.inhalt=anleitung[3]+'\n\n'+anleitung[4]
    return fassung
  }
  const vorlage = id => handbuch.find(eintrag => eintrag[0] === id)

  function initialisieren() {
    daten.dokumente ??= []
    const beispielautoren = {projekte:paul, fragen:sara, teams:lea}
    const zeit = Date.now()
    for (const [id,titel,,eins,zwei] of handbuch) {
      const person = beispielautoren[id] || lea
      daten.dokumente.push({id, fassungen:[{id:'vorlage', titel, inhalt:eins+'\n\n'+zwei, person, zeit}]})
    }
  }
  function titel(id) {
    if (id === 'neu') return 'Neuer Artikel'
    const artikel = finden(id)
    return artikel ? aktuell(artikel).titel : ''
  }
  function suchbar() {
    return daten.dokumente.map(artikel => {
      const {titel,inhalt,person} = aktuell(artikel)
      return ['wissen/'+artikel.id, titel, [titel,inhalt,person,...loeschungen.vorhandene(artikel.kommentare).map(k=>k.inhalt)]]
    })
  }

  function autor(fassung) {
    return `<span class="doku-autor">${bild(fassung.person)}${text(fassung.person)}</span>`
  }
  function zeitpunkt(zeit) {
    const zeitwert = new Date(zeit)
    const uhr = zeitwert.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})
    const lang = datum(zeit)+', '+uhr+' Uhr'
    return `<time datetime="${zeitwert.toISOString()}">${lang}</time>`
  }
  function liste() {
    const neu = entwuerfe.has(schluessel('neu')) ? 'Entwurf fortsetzen' : 'Neuer Artikel'
    const artikel = [...daten.dokumente].sort((a,b) => aktuell(b).zeit - aktuell(a).zeit)
    return kopf('Dokumentation',`<a href="/os/wissen/neu" class="primaer doku-knopf">${icon('plus',16)}${neu}</a>`) +
      `<div class="liste">${artikel.map(a => {
        const {titel} = aktuell(a), anzahl = loeschungen.vorhandene(a.kommentare).length
        return `<a class="reihe doku-titel" href="/os/wissen/${a.id}" title="${text(titel)}">
          ${icon(vorlage(a.id)?.[2] || 'buch',17)}
          <span class="kurz">${text(titel)}</span>
          ${entwuerfe.has(schluessel(a.id)) ? '<span class="markierung">Entwurf</span>' : ''}
          ${anzahl ? `<span class="doku-anzahl" aria-label="${anzahl} ${anzahl===1?'Kommentar':'Kommentare'}">${icon('chat',15)}${anzahl}</span>` : ''}
        </a>`
      }).join('')}</div>`
  }

  function historie(artikel,auswahl) {
    const ziel = 'wissen/'+artikel.id
    return `<ol class="doku-historie" aria-label="Versionshistorie">
      ${artikel.fassungen.map((f,i) => `<li>
        <a href="/os/${mitEinstieg(ziel+'/v'+(i+1))}" ${f === auswahl ? 'aria-current="true"' : ''}>
          <span>Version ${i+1}${f === aktuell(artikel) ? ' · Aktuell' : ''}</span>
          ${autor(f)}${zeitpunkt(f.zeit)}
        </a>
      </li>`).reverse().join('')}
    </ol>`
  }
  function lesen(artikel,reiter) {
    const {id,fassungen,kommentare=[]} = artikel
    const anzahl = loeschungen.vorhandene(kommentare).length
    const index = /^v\d+$/.test(reiter) ? Number(reiter.slice(1))-1 : -1
    const fassung = fassungen[index] || aktuell(artikel)
    const offen = reiter === 'historie' || !!fassungen[index]
    const ziel = 'wissen/'+id
    const aendern = entwuerfe.has(schluessel(id)) ? 'Weiter bearbeiten' : 'Bearbeiten'
    const istAktuell = fassung === aktuell(artikel)
    const aktion = istAktuell
      ? `<a href="/os/${mitEinstieg(ziel+'/bearbeiten')}" class="sekundaer doku-knopf">${icon('stift',15)}${aendern}</a>`
      : `<a href="/os/${mitEinstieg(ziel)}" class="sekundaer doku-knopf">Aktuelle Version</a>`
    const link = vorlage(id)
    return `<article class="doku-artikel">
      ${kopf(text(fassung.titel),meldestelle.gruppe(aktion,meldestelle.flagge('dokumente',id,fassung.person,-(fassungen.indexOf(fassung)+1))))}
      <div class="doku-angaben">
        ${profilverweis(fassung.person)}${punkt}${zeitpunkt(fassung.zeit)}
        ${fassung.id === 'vorlage' ? '<span class="markierung">Beispiel</span>' : ''}
        <div class="doku-verweise">
          ${istAktuell ? `<a class="weiter" href="/os/${mitEinstieg(ziel+'/kommentare')}">
            ${icon('chat',16)} ${anzahl?'Kommentare ('+anzahl+')':'Kommentieren'}
          </a>` : ''}
          <a class="weiter" href="/os/${mitEinstieg(ziel+(offen ? '' : '/historie'))}" aria-expanded="${offen}">
            ${icon('verlauf',16)} Historie (${fassungen.length})
          </a>
        </div>
      </div>
      ${offen ? historie(artikel,fassung) : ''}
      ${meldestelle.stelle('dokumente',id,-(fassungen.indexOf(fassung)+1))}
      <div class="doku-inhalt">${meldestelle.gesperrt('dokumente',id,-(fassungen.indexOf(fassung)+1))?'':beitraege.lesen(fassung.inhalt)}</div>
      ${link ? `<a class="weiter" href="${link[5]}">${text(link[6])} ${icon('pfeil',16)}</a>` : ''}
      ${istAktuell ? diskussionsverlauf(kommentare) : ''}
    </article>`
  }

  function bearbeiten(id,artikel) {
    const basis = artikel && aktuell(artikel)
    const entwurf = entwuerfe.get(schluessel(id)) || {
      basis:basis?.id, titel:basis?.titel || '', inhalt:basis?.inhalt || ''
    }
    const konflikt = entwurf.basis !== basis?.id
    const knoepfe = `<div class="zeile">
      ${knopf('artikel-abbrechen',konflikt ? 'Verwerfen' : 'Abbrechen',id,'weiter')}
      <button type="submit" class="primaer">${konflikt ? 'Als Kopie speichern' : 'Speichern'}</button>
    </div>`
    return `<form id="artikel-editor" class="doku-artikel" data-id="${id}" data-basis="${entwurf.basis || ''}">
      ${kopf(artikel ? 'Artikel bearbeiten' : 'Neuer Artikel',knoepfe)}
      ${konflikt ? `<p class="doku-konflikt" role="alert">${text(basis.person)} hat inzwischen eine neue Version gespeichert. Du kannst deinen Entwurf als eigenen Artikel sichern oder die <a href="/os/wissen/${id}">aktuelle Version ansehen</a>.</p>` : ''}
      <input type="text" name="titel" required data-grenze="160" aria-label="Titel" placeholder="Titel" value="${text(entwurf.titel)}">
      ${beitraege.editor({bezeichnung:'Artikeltext',platzhalter:'Schreib deinen Artikel …',wert:entwurf.inhalt,pflicht:true,lang:true})}
    </form>`
  }
  function nachher() {
    const formular = $('#artikel-editor')
    if (!formular) return
    const {id,basis} = formular.dataset
    const key = schluessel(id)
    const {titel,inhalt} = formular.elements
    formular.addEventListener('input', () => {
      entwuerfe.set(key,{basis:basis || undefined, titel:titel.value, inhalt:inhalt.value})
    })
    formular.addEventListener('keydown', e => {
      if (e.isComposing) return
      if (e.key === 'Enter' && e.target === titel) {
        e.preventDefault()
        inhalt.focus()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        formular.requestSubmit()
      }
    })
    formular.addEventListener('submit', e => {
      e.preventDefault()
      e.stopPropagation()
      if (key !== schluessel(id)) return
      for (const feld of [titel,inhalt]) {
        if (!feld.value.trim()) {
          feld.focus()
          return hinweis('Bitte fülle Titel und Artikeltext aus.')
        }
      }
      let artikel = finden(id)
      const alt = artikel && aktuell(artikel)
      const konflikt = alt && alt.id !== basis
      const fassung = {id:neuId(), titel:titel.value.trim(), inhalt:inhalt.value.trimEnd(), person:profil().name, zeit:Date.now()}
      if (!alt || konflikt) {
        if (konflikt && fassung.titel === alt.titel) {
          const kopie=fassung.titel+' (Kopie)'
          if (kopie.length>Number(titel.dataset.grenze)) {
            titel.focus()
            return hinweis('Bitte wähle für die Kopie einen eigenen Titel.')
          }
          fassung.titel=kopie
        }
        artikel = {id:neuId(),fassungen:[],kommentare:[]}
        daten.dokumente.unshift(artikel)
      }
      if (!alt || konflikt || alt.titel !== fassung.titel || alt.inhalt !== fassung.inhalt) {
        artikel.fassungen.push(fassung)
        sichern()
      }
      entwuerfe.delete(key)
      ersetzeSeite(mitEinstieg('wissen/'+artikel.id))
    })
    queueMicrotask(() => {
      if (formular.isConnected && [document.body,hauptteil].includes(document.activeElement)) {
        const feld = id === 'neu' && !titel.value ? titel : inhalt
        schreibansicht.fokussieren(feld,{preventScroll:true})
      }
    })
  }
  function aktion(name,id) {
    if (name !== 'artikel-abbrechen') return false
    entwuerfe.delete(schluessel(id))
    ersetzeSeite(id === 'neu' ? einstieg() || 'wissen' : mitEinstieg('wissen/'+id), true)
    return true
  }
  function seite(id,reiter) {
    if (id === 'neu') return bearbeiten(id)
    const artikel = finden(id)
    if (!artikel) return liste()
    return reiter === 'bearbeiten' ? bearbeiten(id,artikel) : lesen(artikel,reiter)
  }
  const hatEntwurf=()=>entwuerfe.size>0
  return {hatEntwurf,initialisieren,seite,nachher,aktion,suchbar,titel}
})()
