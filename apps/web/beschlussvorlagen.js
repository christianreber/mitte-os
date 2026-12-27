// Ein Vorschlag gehört zu seiner Diskussion. Fassungen, Argumente und Stimmen liegen
// außerhalb des gemeinsamen Stands und werden nur für diese Ansichten geladen.
const beschlussvorlagen=(()=>{
  let liste, geladen=0, laeuftGerade, konto
  const entwuerfe=new Map(), gezeichnet=new WeakMap()
  const punktarten={argument:'Argument',einwand:'Einwand',aenderung:'Änderungsvorschlag'}
  const stimmen={ja:'Dafür',nein:'Dagegen',enthaltung:'Enthaltung'}
  const ausgaenge={angenommen:'Angenommen',abgelehnt:'Nicht angenommen',beteiligung:'Zu wenig Beteiligung'}
  const bewertungen={erreicht:'Ergebnis erreicht',teilweise:'Teilweise erreicht',verfehlt:'Nicht erreicht'}
  const hole=nr=>liste?.find(v=>v.id===nr)
  const letzte=v=>v?.abstimmungen.at(-1)
  const laeuft=nr=>{ const a=letzte(hole(nr)); return !!a && !a.beendet }
  const offenePruefung=v=>v?.pruefungen.find(p=>p.offen)
  const name=p=>p.name?profilverweis(p.name):'<span class="leise">Ehemaliges Mitglied</span>'
  const zeitpunkt=z=>new Date(z).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})
  const seitenlink=nr=>'/os/'+mitEinstieg('vorschlag/'+nr)
  const aktion=(art,titel,nr='',stil='sekundaer')=>`<button type="button" class="${stil}" data-vorschlag="${art}" data-nr="${nr}">${titel}</button>`
  const gesamt=a=>`${a.abgegeben} von ${a.kreis.length} ${a.kreis.length===1?'Stimme':'Stimmen'}`
  const zaehlung=e=>`${e.ja} dafür, ${e.nein} dagegen, ${e.enthaltung} ${e.enthaltung===1?'Enthaltung':'Enthaltungen'}`

  function regeln(a) {
    return `Fassung ${a.fassung} · ${a.kreis.length} Stimmberechtigte · ${a.mehrheit==='zweidrittel'?'Zwei Drittel der Stimmen dafür':'Mehr Stimmen dafür als dagegen'}`+
      (a.beteiligung?` · Mindestens ${a.beteiligung} % Beteiligung`:' · Keine Mindestbeteiligung')+(a.ohneNamen?' · Namen ausgeblendet':' · Namen nach dem Ende sichtbar')
  }
  function abstimmung(a,nr) {
    if (a.abbruch) return `<section class="vorschlag-wahl"><h3>Abstimmung abgebrochen</h3><p>${text(a.abbruch.grund)}</p>
      <small>${regeln(a)}</small></section>`
    if (a.beendet) {
      const e=a.ergebnis
      return `<section class="vorschlag-wahl" data-ausgang="${e.ausgang}"><h3>${ausgaenge[e.ausgang]}</h3>
        ${Object.entries(stimmen).map(([art,titel])=>`<div class="wahlergebnis"><div class="wahlkopf"><span>${titel}${a.eigene===art?` <span class="gewaehlt">${icon('haken',14)} Deine Stimme</span>`:''}</span><span>${e[art]}</span></div>
          <progress aria-label="${titel}" value="${e[art]}" max="${a.abgegeben||1}"></progress></div>`).join('')}
        <p>${gesamt(a)} · Beendet am ${zeitpunkt(a.frist)}</p><small>${regeln(a)}. Enthaltungen zählen nur für die Beteiligung.</small>
        ${a.stimmen?.length?`<details><summary>Stimmen ansehen</summary><ul class="vorschlag-stimmen">${a.stimmen.map(s=>`<li>${name(s)}<span>${stimmen[s.wahl]}</span></li>`).join('')}</ul></details>`:''}
      </section>`
    }
    const wahl=entwuerfe.get('stimme-'+id)??a.eigene
    return `<section class="vorschlag-wahl"><h3>Abstimmung bis ${zeitpunkt(a.frist)}</h3><small>${regeln(a)}</small>
      ${a.darf?`<form id="vorschlag-stimme" data-nr="${nr}"><fieldset><legend>Stimmst du Fassung ${a.fassung} zu?</legend>
        ${Object.entries(stimmen).map(([art,titel])=>`<label class="wahloption"><input type="radio" name="wahl" value="${art}" id="stimme-${art}" ${wahl===art?'checked':''}>${titel}</label>`).join('')}</fieldset>
        <div class="wahlfuss"><span>${a.eigene?'Deine Stimme: '+stimmen[a.eigene]:'Du hast noch nicht abgestimmt.'}</span>
          <button type="submit" class="primaer" ${wahl && wahl!==a.eigene?'':'disabled'}>${a.eigene?'Stimme ändern':'Abstimmen'}</button></div></form>`
        :'<p>Diese Abstimmung läuft im festgelegten Kreis. Du kannst sie verfolgen.</p>'}
      <p class="leise">${gesamt(a)} abgegeben. Das Ergebnis erscheint nach dem Ende.${a.ohneNamen?' Deine Stimme bleibt mit deinem Konto verknüpft, andere Mitglieder sehen sie nicht.':''}</p>
    </section>`
  }
  function fassung(f) {
    const teil=(titel,inhalt)=>inhalt?`<h3>${titel}</h3>${beitraege.lesen(inhalt)}`:''
    return teil('Ziel',f.ziel)+teil('Konkrete Änderung',f.aenderung)+teil('Erwartetes Ergebnis',f.ergebnis)+teil('Alternativen',f.alternativen)+
      (f.quellen.length?`<h3>Quellen</h3><ul class="vorschlag-quellen">${f.quellen.map(q=>`<li><a class="weiter" href="${text(q)}" target="_blank" rel="noopener noreferrer">${text(q.replace(/^https?:\/\//,''))}</a></li>`).join('')}</ul>`:'')
  }
  function geaendert(neu,alt) {
    const felder={ziel:'Ziel',aenderung:'Konkrete Änderung',ergebnis:'Erwartetes Ergebnis',alternativen:'Alternativen',quellen:'Quellen'}
    return Object.keys(felder).filter(k=>JSON.stringify(neu[k])!==JSON.stringify(alt[k])).map(k=>felder[k]).join(', ')
  }
  function punkte(v,fertig) {
    if (!v.punkte.length) return '<p class="leer">Noch keine Argumente oder Einwände.</p>'
    const zeile=(p,i)=>`<li class="vorschlag-punkt"><div class="vorschlag-marken"><span data-art="${p.art}">${punktarten[p.art]}</span><small>zu Fassung ${p.fassung}</small></div>
      ${beitraege.lesen(p.inhalt)}<small class="vorschlag-angaben">${name(p.person)} · ${datum(p.zeit)}</small>
      ${p.antwort?`<p class="vorschlag-antwort">${p.antwort.fassung?`${icon('haken',14)} Eingearbeitet in Fassung ${p.antwort.fassung}`:`<strong>Nicht übernommen.</strong> ${text(p.antwort.grund)}`}</p>`
        :v.leitet && !fertig && p.art!=='argument'?aktion('antwort','Nicht übernehmen',i+1,'weiter'):''}</li>`
    const mitNr=v.punkte.map((p,i)=>[p,i])
    const teile=[['Offen',mitNr.filter(([p])=>!p.antwort && p.art!=='argument')],['Argumente',mitNr.filter(([p])=>!p.antwort && p.art==='argument')],['Eingearbeitet',mitNr.filter(([p])=>p.antwort?.fassung)],['Nicht übernommen',mitNr.filter(([p])=>p.antwort && !p.antwort.fassung)]]
    return teile.filter(([,e])=>e.length).map(([titel,e])=>`<h3>${titel} · ${e.length}</h3><ul class="vorschlag-punkte">${e.map(([p,i])=>zeile(p,i)).join('')}</ul>`).join('')
  }

  function ereignisse(v,f) {
    const e=[]
    const neu=(zeit,art,titel,inhalt='',person,mehr={})=>e.push({zeit,art,titel,inhalt,person,...mehr})
    v?.fassungen.forEach((x,i,alle)=>neu(x.zeit,'fassung',i?'Fassung '+(i+1):'Vorschlag erstellt',
      (i?`<p><strong>Grund:</strong> ${text(x.grund)}</p><small>Geändert: ${geaendert(x,alle[i-1])||'Keine Textänderung'}</small>`:'')+
      `<details><summary>Fassung ${i+1} lesen</summary>${fassung(x)}</details>`,x.person,{schliesst:v.punkte.flatMap((p,n)=>p.antwort?.fassung===i+1?[n]:[])}))
    v?.punkte.forEach((p,n)=>{
      neu(p.zeit,'punkt',punktarten[p.art]+' zu Fassung '+p.fassung,`<p>${text(beitraege.kurz(p.inhalt).slice(0,240))}</p>${p.antwort || p.art==='argument'?'':'<small>Offen</small>'}`,p.person,{oeffnet:n,bleibt:!p.antwort})
      if (p.antwort && !p.antwort.fassung) neu(p.antwort.zeit,'antwort',punktarten[p.art]+' nicht übernommen',`<p>${text(p.antwort.grund)}</p>`,p.antwort.person,{schliesst:[n]})
    })
    v?.abstimmungen.forEach(a=>{
      neu(a.zeit,'wahl','Abstimmung über Fassung '+a.fassung+' gestartet',`<small>${regeln(a)}</small>`,a.person)
      if (a.abbruch) neu(a.abbruch.zeit,'wahl','Abstimmung abgebrochen',`<p>${text(a.abbruch.grund)}</p>`,a.abbruch.person)
      else if (a.beendet) neu(a.frist,'wahl',ausgaenge[a.ergebnis.ausgang],`<p>${zaehlung(a.ergebnis)} · ${gesamt(a)}</p>`)
      else neu(a.frist,'wahl','Abstimmung endet','',null,{geplant:true})
    })
    f.verlauf.forEach((s,i)=>{
      const person={name:s.person}
      if (s.ergebnis) neu(s.zeit,'beschluss','Entscheidung: '+s.ergebnis,`<details><summary>Begründung lesen</summary>${beitraege.lesen(s.grund)}</details>`,person)
      else neu(s.zeit,'schritt',s.abgeschlossen?'Diskussion abgeschlossen':f.verlauf[i-1]?.ergebnis?'Entscheidung wieder geöffnet':'Diskussion wieder geöffnet','',person)
    })
    v?.pruefungen.forEach(p=>{
      neu(p.zeit,'pruefung',`Überprüfung für ${datum(p.termin)} geplant`,`<p>Erwartet: ${text(p.erwartet)}</p>${p.ersetzt?'<small>Später neu geplant</small>':''}`,p.person)
      if (p.bericht) neu(p.bericht.zeit,'pruefung',bewertungen[p.bericht.bewertung],`<p>${text(p.bericht.wirkung)}</p>${p.bericht.neubewertung?'<small>Neubewertung empfohlen</small>':''}`,p.bericht.person)
      else if (p.offen) neu(p.termin,'pruefung',p.termin>Date.now()?'Überprüfung geplant':'Überprüfung fällig',`<p>Zuständig: ${text(p.verantwortlich.name??'Ehemaliges Mitglied')}</p>`,null,{geplant:true})
    })
    return e.map((x,i)=>({...x,i})).sort((a,b)=>!!a.geplant-!!b.geplant || a.zeit-b.zeit || a.i-b.i)
  }
  // Der Stamm zeigt den Vorschlag. Einwände zweigen ab und kehren zurück, sobald sie beantwortet sind.
  function graph(v,f) {
    const folge=ereignisse(v,f)
    if (!folge.length) return ''
    const spuren=[], stamm=11, x=n=>stamm+15*(n+1)
    const zeilen=folge.map((e,i)=>{
      const teile=[], naechste=folge[i+1]
      if (i) teile.push(`<line x1="${stamm}" x2="${stamm}" y1="0" y2="16" ${e.geplant?'class="geplant"':''}/>`)
      if (naechste) teile.push(`<line x1="${stamm}" x2="${stamm}" y1="16" y2="100%" ${naechste.geplant?'class="geplant"':''}/>`)
      const enden=new Set(e.schliesst)
      spuren.forEach((punkt,n)=>{
        if (punkt===undefined) return
        if (enden.has(punkt)) {
          teile.push(`<path d="M${x(n)} 0 C${x(n)} 12 ${stamm} 6 ${stamm} 16"/>`)
          spuren[n]=undefined
        } else teile.push(`<line x1="${x(n)}" x2="${x(n)}" y1="0" y2="100%"/>`)
      })
      let mitte=stamm
      if (e.oeffnet!==undefined) {
        let n=spuren.findIndex(s=>s===undefined)
        if (n<0) n=spuren.length
        // Bei vielen gleichzeitigen Einwänden bleibt der Verlauf auch auf dem Handy lesbar.
        const frei=n<3
        n=Math.min(n,3)
        mitte=x(n)
        teile.push(`<path d="M${stamm} 0 C${stamm} 10 ${mitte} 6 ${mitte} 16"/>`)
        if (!e.bleibt && frei) {
          spuren[n]=e.oeffnet
          teile.push(`<line x1="${mitte}" x2="${mitte}" y1="16" y2="100%"/>`)
        }
      }
      const marke=e.art==='wahl' || e.art==='beschluss'?`<rect x="${mitte-5}" y="11" width="10" height="10" transform="rotate(45 ${mitte} 16)"/>`:`<circle cx="${mitte}" cy="16" r="5"/>`
      return `<li data-ereignis="${e.art}" ${e.geplant?'data-geplant':''}><svg class="vorschlag-ast" aria-hidden="true" width="80">${teile.join('')}<g class="marke${e.bleibt || e.geplant?' offen':''}">${marke}</g></svg>
        <div><strong>${text(e.titel)}</strong><small>${e.person?name(e.person)+' · ':''}<time datetime="${new Date(e.zeit).toISOString()}">${zeitpunkt(e.zeit)}</time></small>${e.inhalt}</div></li>`
    })
    return abschnitt('Verlauf')+`<ol class="vorschlag-verlauf">${zeilen.join('')}</ol>`
  }

  function pruefung(v,f) {
    if (!beschluss(f)) return ''
    const p=offenePruefung(v), fertig=v?.pruefungen.findLast(p=>p.bericht)
    const darf=v?.leitet ?? (profil().verwaltung || f.person===profil().name)
    const eigene=p && (p.verantwortlich.konto===profil().id || profil().verwaltung)
    return abschnitt('Überprüfung')+(fertig?`<section class="vorschlag-wahl"><h3>${bewertungen[fertig.bericht.bewertung]}</h3><p>${text(fertig.bericht.wirkung)}</p>
        <small>Erwartet war: ${text(fertig.erwartet)} · ${fertig.bericht.person.name?text(fertig.bericht.person.name)+' · ':''}${datum(fertig.bericht.zeit)}</small>
        ${fertig.bericht.neubewertung && fertig.beschluss===f.verlauf.length?`<p><strong>Neubewertung empfohlen.</strong> ${profil().verwaltung?'Öffne die Diskussion wieder, um einen neuen Vorschlag zu machen.':'Die Verwaltung kann die Diskussion wieder öffnen.'}</p>
          ${profil().verwaltung?knopf('beschluss','Neubewertung starten'):''}`:''}</section>`:'')+
      (p?`<section class="vorschlag-wahl"><h3>${p.termin<=Date.now()?'Fällig seit':'Geplant für'} ${datum(p.termin)}</h3><p>Erwartet: ${text(p.erwartet)}</p><small>Zuständig: ${text(p.verantwortlich.name??'Ehemaliges Mitglied')}</small>
        <div class="optionen">${eigene?aktion('bericht','Wirkung dokumentieren',v.pruefungen.indexOf(p)+1,'primaer'):''}${darf?aktion('pruefung','Neu planen'):''}</div></section>`
        :`${fertig?'':'<p class="leise">Lege fest, wann jemand prüft, ob die Entscheidung gewirkt hat.</p>'}${darf?`<div class="optionen">${aktion('pruefung','Überprüfung planen')}</div>`:''}`)
  }

  const warten='<p class="leise" role="status">Vorschlag wird geladen …</p>'
  const platz=(art,inhalt)=>`<div data-vorschlagsansicht="${art}">${inhalt}</div>`
  function ansicht(art) {
    if (art==='start') return startliste()
    const f=frage
    if (!f) return ''
    if (!liste) return warten
    const v=hole(f.id), fertig=istAbgeschlossen(f), a=letzte(v)
    if (art==='karte') {
      if (f.vorstellung) return ''
      if (!v) return fertig?'':`<div class="optionen">${aktion('fassung',icon('entscheidung',16)+' Vorschlag ausarbeiten')}</div>`
      const offen=v.punkte.filter(p=>!p.antwort && p.art!=='argument').length
      const stand=a && !a.abbruch && a.fassung===v.fassungen.length?(a.beendet?ausgaenge[a.ergebnis.ausgang]:a.darf && !a.eigene?'Deine Stimme fehlt · Bis '+zeitpunkt(a.frist):'Abstimmung bis '+zeitpunkt(a.frist))
        :offen?offen+(offen===1?' offener Einwand':' offene Einwände'):'In Beratung'
      return `<a class="beschluss verweis" href="${seitenlink(f.id)}"><strong>${icon('entscheidung',16)} Vorschlag ansehen ${icon('rechts',15)}</strong>Fassung ${v.fassungen.length} · ${stand}</a>`
    }
    if (art==='entscheidung') return pruefung(v,f)+graph(v,f)
    if (!v) return fertig?'<p class="leer">Zu dieser Diskussion gibt es keinen Vorschlag.</p>':`<p class="leer">Noch kein Vorschlag</p><div class="optionen">${aktion('fassung','Vorschlag ausarbeiten','','primaer')}</div>`
    const nr=v.fassungen.length, neueste=v.fassungen.at(-1), aktiv=laeuft(f.id)
    return `<p class="leise vorschlag-angaben">Fassung ${nr} · ${name(neueste.person)} · ${datum(neueste.zeit)}</p>
      <a class="weiter ursprung" href="/os/${mitEinstieg('frage/'+f.id)}">${icon('diskussion',16)}Zur Diskussion ${icon('rechts',15)}</a>
      ${a && (a.fassung===nr)?abstimmung(a,v.abstimmungen.length):''}
      ${fassung(neueste)}
      ${fertig?'':`<div class="optionen">${v.leitet?(aktiv?aktion('abbruch','Abstimmung abbrechen',v.abstimmungen.length,'dezent'):
        aktion('abstimmung','Abstimmung starten','','primaer')+aktion('fassung','Neue Fassung')):''}
        ${!aktiv && a?.ergebnis && a.fassung===nr && profil().verwaltung?knopf('beschluss','Entscheidung festhalten'):''}</div>`}
      ${abschnitt('Argumente und Einwände',fertig?'':aktion('punkt',icon('plus',16)+' Hinzufügen'))}${punkte(v,fertig)}
      ${graph(v,f)}`
  }
  function startliste() {
    if (!liste) return ''
    const eigene=liste.flatMap(v=>{
      const f=findeFrage(v.id), a=letzte(v), p=offenePruefung(v)
      if (!f) return []
      if (a && !a.beendet && a.darf && !a.eigene && !istAbgeschlossen(f)) return [[seitenlink(f.id),f.titel,'Deine Stimme fehlt · Bis '+zeitpunkt(a.frist)]]
      if (p && p.termin<=Date.now() && p.verantwortlich.konto===profil().id) return [['/os/entscheidung/'+f.id+'?aus=start',beschluss(f)?.ergebnis??f.titel,'Überprüfung fällig seit '+datum(p.termin)]]
      return []
    })
    return eigene.length?`<section>${abschnitt('Entscheidungen brauchen dich')}<div class="liste">${eigene.map(([ziel,titel,info])=>
      `<a class="reihe" href="${ziel}"><span class="ergebnis">${icon('entscheidung',18)}</span><span class="beschreibung"><strong>${text(titel)}</strong><small>${info}</small></span>${icon('rechts',16)}</a>`).join('')}</div></section>`:''
  }

  function erneuern() {
    for (const feld of alle('[data-vorschlagsansicht]')) {
      const neu=ansicht(feld.dataset.vorschlagsansicht)
      if (gezeichnet.get(feld)===neu) continue
      gezeichnet.set(feld,neu)
      // Wer gerade eine Antwort auswählt oder eine alte Fassung liest, behält diesen Zustand.
      const offen=[...feld.querySelectorAll('details')].map(d=>d.open), aktiv=feld.contains(document.activeElement) && document.activeElement.id
      feld.innerHTML=neu
      feld.querySelectorAll('details').forEach((d,i)=>{ d.open=!!offen[i] })
      if (aktiv) document.getElementById(aktiv)?.focus({preventScroll:true})
    }
  }
  async function senden(pfad='',befehl) {
    const optionen={headers:{'X-Mitte-Profil':String(profil().id)},signal:AbortSignal.timeout(15000)}
    if (befehl) Object.assign(optionen,{method:'PUT',body:JSON.stringify(befehl)}), optionen.headers['Content-Type']='application/json'
    const antwort=await fetch('/api/beschlussvorlagen'+pfad,optionen)
    if (antwort.status===401) zurStartseite()
    if (!antwort.ok) throw Object.assign(new Error(({400:'Bitte prüfe deine Angaben.',403:'Dafür fehlt dir die Berechtigung.',404:'Diese Diskussion ist nicht mehr verfügbar.',
      409:'Der Vorschlag hat sich inzwischen geändert. Deine Eingabe bleibt hier stehen. Prüfe den aktuellen Stand und versuche es erneut.'})[antwort.status]||'Speichern fehlgeschlagen. Bitte versuche es erneut.'),{status:antwort.status})
    return antwort.json()
  }
  function laden() {
    const ich=profil().id
    return laeuftGerade??=(async()=>{
      try {
        const neu=await senden()
        if (profil()?.id!==ich) return
        liste=neu
        geladen=Date.now()
        konto=ich
        erneuern()
        if (seite==='frage') abschlussSperren()
      } catch {
        if (!liste) for (const feld of alle('[data-vorschlagsansicht]:not([data-vorschlagsansicht=start])'))
          feld.innerHTML='<p class="leise">Der Vorschlag ist gerade nicht erreichbar.</p><button type="button" class="sekundaer" data-vorschlag="laden">Erneut versuchen</button>'
      } finally { laeuftGerade=null }
    })()
  }
  // Der Dienst lehnt das Abschließen während einer Abstimmung ab. Die Tasten sollen es gar nicht erst anbieten.
  function abschlussSperren() {
    const zu=laeuft(id)
    for (const el of alle('.fragenaktionen [data-aktion=frage-status],.fragenaktionen [data-aktion=beschluss]')) {
      el.disabled=zu
      if (zu) el.title='Während der Abstimmung bleibt die Diskussion offen'
    }
  }
  function anzeigen() {
    if (konto!==undefined && konto!==profil()?.id) { liste=undefined; konto=undefined; geladen=0; entwuerfe.clear() }
    if (!angemeldet() || !$('[data-vorschlagsansicht]')) return
    if (seite==='frage') abschlussSperren()
    if (Date.now()-geladen>15000) laden()
  }

  function dialog(art,titel,felder,knopftext,befehl,vorgabe={}) {
    const schluessel=art+'-'+id, ziel=id
    const fenster=document.createElement('dialog')
    fenster.className='termin-dialog vorschlag-dialog'
    fenster.setAttribute('aria-labelledby','vorschlag-kopf')
    fenster.innerHTML=`<form><div class="termin-inhalt"><h2 id="vorschlag-kopf">${titel}</h2>${felder}</div><p class="termin-fehler" role="alert"></p>
      <div class="termin-aktionen"><button type="button" class="weiter">Abbrechen</button><button type="submit" class="primaer">${knopftext}</button></div></form>`
    document.body.append(fenster)
    const form=fenster.querySelector('form'), fehler=form.querySelector('.termin-fehler')
    const werte=entwuerfe.get(schluessel)??vorgabe
    for (const el of form.elements) {
      if (!el.name || !(el.name in werte)) continue
      if (el.type==='checkbox') el.checked=[].concat(werte[el.name]).map(String).includes(el.value)
      else if (el.type==='radio') el.checked=el.value===werte[el.name]
      else el.value=werte[el.name]
    }
    const lesen=()=>{
      const daten=new FormData(form)
      return Object.fromEntries([...new Set([...form.elements].map(e=>e.name).filter(Boolean))].map(k=>
        [k,form.querySelector(`[name="${k}"]`).type==='checkbox'?daten.getAll(k):daten.get(k)??'']))
    }
    form.oninput=()=>entwuerfe.set(schluessel,lesen())
    form.querySelector('.termin-aktionen .weiter').onclick=()=>fenster.close()
    fenster.onclose=()=>fenster.remove()
    form.onsubmit=async e=>{
      e.preventDefault()
      const taste=form.querySelector('[type=submit]')
      fehler.textContent=''
      let paket
      try { paket=befehl(lesen()) } catch (f) { fehler.textContent=f.message; return }
      taste.disabled=true
      try {
        uebernehmen(await senden('/'+ziel,paket))
        entwuerfe.delete(schluessel)
        fenster.close()
      } catch (f) {
        fehler.textContent=f.status?f.message:'Verbindung unterbrochen. Versuche es erneut.'
        if (f.status===409) laden()
      } finally { taste.disabled=false }
    }
    fenster.showModal()
    return form
  }
  function uebernehmen(v) {
    liste=[...(liste??[]).filter(e=>e.id!==v.id),v]
    if (seite==='frage' && id===v.id && v.fassungen.length===1 && !v.punkte.length && !v.abstimmungen.length) return navigieren(mitEinstieg('vorschlag/'+v.id))
    erneuern()
  }
  const feld=(name,titel,zeilen,pflicht,hilfe='',max=5000)=>`<label>${titel}<textarea name="${name}" rows="${zeilen}" maxlength="${max}" ${pflicht?'required':''}></textarea>${hilfe?`<small>${hilfe}</small>`:''}</label>`
  const lokal=z=>{ const d=new Date(z); return new Date(z-d.getTimezoneOffset()*60000).toISOString().slice(0,16) }
  const inTagen=(tage,stunde)=>{ const d=new Date(); d.setDate(d.getDate()+tage); d.setHours(stunde,0,0,0); return d.getTime() }
  const zukunft=(wert,meldung)=>{ const z=new Date(wert).getTime(); if (!(z>Date.now())) throw new Error(meldung); return z }
  const aktive=()=>daten.konten.filter(k=>k.konto && k.status==='aktiv').sort((a,b)=>a.name.localeCompare(b.name,'de'))

  const dialoge={
    fassung() {
      const v=hole(id), alt=v?.fassungen.at(-1), bisher=v?.fassungen.length??0
      const offen=(v?.punkte??[]).map((p,i)=>[p,i+1]).filter(([p])=>!p.antwort)
      dialog('fassung-'+bisher,alt?'Neue Fassung':'Vorschlag ausarbeiten',
        feld('ziel','Ziel',2,true,'Welches Problem soll gelöst werden?',2000)+feld('aenderung','Konkrete Änderung',5,true,'Was genau soll beschlossen werden?',20000)+
        feld('ergebnis','Erwartetes Ergebnis',2,true,'Woran erkennen wir später, ob es gewirkt hat?',2000)+feld('alternativen','Alternativen',3,false,'Was wurde erwogen, auch nichts zu ändern?')+
        feld('quellen','Quellen',2,false,'Ein Link pro Zeile. Die Diskussion ist schon verknüpft.',11000)+
        (alt?feld('grund','Warum änderst du den Vorschlag?',2,true)+(offen.length?`<fieldset><legend>Was hast du eingearbeitet?</legend>${offen.map(([p,nr])=>
          `<label><input type="checkbox" name="eingearbeitet" value="${nr}"><span>${punktarten[p.art]}: ${text(beitraege.kurz(p.inhalt).slice(0,120))}</span></label>`).join('')}<small>Alles andere bleibt als offen sichtbar.</small></fieldset>`:''):''),
        alt?'Fassung speichern':'Vorschlag veröffentlichen',
        w=>({aktion:'fassung',ziel:w.ziel,aenderung:w.aenderung,ergebnis:w.ergebnis,alternativen:w.alternativen,quellen:w.quellen.split(/\s+/).filter(Boolean),
          bisher,grund:w.grund??'',eingearbeitet:(w.eingearbeitet??[]).map(Number)}),
        alt?{...alt,grund:'',quellen:alt.quellen.join('\n')}:{ziel:beitraege.kurz(frage.grund||'').slice(0,2000)})
    },
    punkt() {
      const nr=hole(id).fassungen.length, kennung=neuId()
      dialog('punkt','Beitrag zu Fassung '+nr,`<label>Art<select name="art">${Object.entries(punktarten).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select></label>`+
        feld('inhalt','Text',5,true,'Der Beitrag bleibt dauerhaft bei dieser Fassung sichtbar, auch wenn er nicht übernommen wird.'),'Hinzufügen',
        w=>({aktion:'punkt',id:kennung,fassung:nr,art:w.art,inhalt:w.inhalt}))
    },
    antwort(nr) {
      dialog('antwort-'+nr,'Nicht übernehmen',`<p>${text(beitraege.kurz(hole(id).punkte[nr-1].inhalt))}</p>`+feld('grund','Warum wird das nicht übernommen?',3,true,'Der Beitrag und deine Begründung bleiben sichtbar.'),'Begründung speichern',
        w=>({aktion:'antwort',punkt:nr,grund:w.grund}))
    },
    abstimmung() {
      const nr=hole(id).fassungen.length, personen=aktive()
      const beteiligt=new Set([frage.person,...frage.beitraege.map(b=>b.person),...hole(id).punkte.map(p=>p.person.name),...hole(id).fassungen.map(f=>f.person.name)])
      const gruppen=[['alle','Alle Mitglieder',()=>true],['beteiligte','Beteiligte der Diskussion',p=>beteiligt.has(p.name)],...daten.teams.map(t=>['team-'+t.id,'Team '+t.name,p=>t.mitglieder.includes(p.name)])]
      const form=dialog('abstimmung','Über Fassung '+nr+' abstimmen',`<p>Fassung, Kreis, Frist und Regeln stehen nach dem Start fest.</p>
        <label>Wer darf abstimmen?<select name="gruppe">${gruppen.map(([k,t])=>`<option value="${text(k)}">${text(t)}</option>`).join('')}</select></label>
        <details><summary>Personen einzeln auswählen <span data-anzahl></span></summary><fieldset class="vorschlag-kreis" aria-label="Stimmberechtigte">${personen.map(p=>
          `<label><input type="checkbox" name="kreis" value="${p.konto}">${text(p.name)}</label>`).join('')}</fieldset></details>
        <label>Frist<input name="frist" type="datetime-local" required></label>
        <label>Angenommen, wenn<select name="mehrheit"><option value="einfach">mehr Stimmen dafür als dagegen sind</option><option value="zweidrittel">zwei Drittel dafür stimmen</option></select></label>
        <label>Mindestbeteiligung<select name="beteiligung"><option value="0">Keine</option><option value="25">25 %</option><option value="50">50 %</option></select></label>
        <label><input type="checkbox" name="ohneNamen" value="ja"><span>Namen im Ergebnis ausblenden</span></label>
        <small>Zwischenstände bleiben verborgen. Die Entscheidung hält danach die Verwaltung fest.</small>`,'Abstimmung starten',
        w=>{
          if (w.kreis.length<2) throw new Error('Wähle mindestens zwei Personen aus.')
          return {aktion:'abstimmung',fassung:nr,kreis:w.kreis.map(Number),frist:zukunft(w.frist,'Die Frist muss in der Zukunft liegen.'),mehrheit:w.mehrheit,beteiligung:Number(w.beteiligung),ohneNamen:w.ohneNamen.length>0}
        },{gruppe:'alle',kreis:personen.map(p=>p.konto),frist:lokal(inTagen(7,18))})
      const zaehlen=()=>{ form.querySelector('[data-anzahl]').textContent='· '+form.querySelectorAll('[name=kreis]:checked').length }
      form.elements.gruppe.onchange=()=>{
        const passt=gruppen.find(([k])=>k===form.elements.gruppe.value)[2]
        for (const el of form.querySelectorAll('[name=kreis]')) el.checked=passt(personen.find(p=>p.konto===Number(el.value)))
        zaehlen()
      }
      form.addEventListener('input',zaehlen)
      zaehlen()
    },
    abbruch(nr) {
      dialog('abbruch','Abstimmung abbrechen',feld('grund','Warum brichst du ab?',3,true,'Der Abbruch und dein Grund bleiben im Verlauf. Die Stimmen werden nicht ausgewertet.',2000),'Abstimmung abbrechen',w=>({aktion:'abbruch',abstimmung:nr,grund:w.grund}))
    },
    pruefung() {
      const v=hole(id), offen=offenePruefung(v), bisher=v?.pruefungen.length??0
      dialog('pruefung','Überprüfung planen',`<label>Zuständig<select name="verantwortlich" required>${aktive().map(p=>`<option value="${p.konto}">${text(p.name)}</option>`).join('')}</select></label>
        ${feld('erwartet','Erwartetes Ergebnis',3,true,'',2000)}<label>Prüftermin<input type="date" name="termin" required><small>Die zuständige Person wird an diesem Tag erinnert.</small></label>`,'Termin festhalten',
        w=>({aktion:'pruefung',bisher,verantwortlich:Number(w.verantwortlich),erwartet:w.erwartet,termin:zukunft(w.termin+'T08:00','Der Prüftermin muss in der Zukunft liegen.')}),
        {verantwortlich:offen?.verantwortlich.konto??profil().id,erwartet:offen?.erwartet??v?.fassungen.at(-1)?.ergebnis??'',termin:lokal(offen?.termin??inTagen(90,8)).slice(0,10)})
    },
    bericht(nr) {
      dialog('bericht','Wirkung dokumentieren',`<p>Erwartet war: ${text(hole(id).pruefungen[nr-1].erwartet)}</p>${feld('wirkung','Was hat sich tatsächlich verändert?',5,true,'',10000)}
        <label>Bewertung<select name="bewertung">${Object.entries(bewertungen).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select></label>
        <label><input type="checkbox" name="neubewertung" value="ja"><span>Die Entscheidung sollte neu bewertet werden</span></label>`,'Bericht speichern',
        w=>({aktion:'bericht',pruefung:nr,wirkung:w.wirkung,bewertung:w.bewertung,neubewertung:w.neubewertung.length>0}))
    }
  }
  document.addEventListener('click',e=>{
    const taste=e.target.closest?.('[data-vorschlag]')
    if (!taste) return
    if (taste.dataset.vorschlag==='laden') return void laden()
    dialoge[taste.dataset.vorschlag]?.(Number(taste.dataset.nr))
  })
  document.addEventListener('change',e=>{
    const form=e.target.closest?.('#vorschlag-stimme')
    if (!form) return
    const wahl=new FormData(form).get('wahl')
    entwuerfe.set('stimme-'+id,wahl)
    form.querySelector('[type=submit]').disabled=wahl===letzte(hole(id)).eigene
  })
  document.addEventListener('submit',async e=>{
    if (e.target.id!=='vorschlag-stimme') return
    e.preventDefault()
    e.stopPropagation()
    const ziel=id, wahl=new FormData(e.target).get('wahl'), taste=e.target.querySelector('[type=submit]')
    if (!wahl) return
    taste.disabled=true
    try {
      const v=await senden('/'+ziel,{aktion:'stimme',abstimmung:Number(e.target.dataset.nr),wahl,vorher:letzte(hole(ziel)).eigene})
      entwuerfe.delete('stimme-'+ziel)
      uebernehmen(v)
      hinweis('Deine Stimme ist gespeichert.')
    } catch (f) {
      taste.disabled=false
      hinweis(f.status===409?'Die Abstimmung hat sich geändert. Bitte prüfe den aktuellen Stand.':f.status?f.message:'Verbindung unterbrochen. Versuche es erneut.')
      if (f.status===409) laden()
    }
  },true)

  // Das Ergebnis der Abstimmung ist eine Vorlage. Festhalten muss es weiterhin ein Mensch.
  function vorlage(f) {
    const v=hole(f.id), a=letzte(v)
    if (!a?.ergebnis || a.fassung!==v.fassungen.length) return {}
    const offen=v.punkte.filter(p=>p.art==='einwand' && !p.antwort?.fassung)
    return {grund:`Abstimmung über Fassung ${a.fassung}: ${ausgaenge[a.ergebnis.ausgang]}. ${zaehlung(a.ergebnis)}, ${gesamt(a)}.`+
      (offen.length?'\n\nVerbleibende Einwände:\n'+offen.map(p=>'- '+beitraege.kurz(p.inhalt).slice(0,300)).join('\n'):'')}
  }
  return {anzeigen,vorlage,laeuft,
    start:()=>platz('start',ansicht('start')),
    karte:f=>f.vorstellung?'':platz('karte',ansicht('karte')),
    entscheidung:()=>platz('entscheidung',ansicht('entscheidung')),
    seite:()=>kopf('Vorschlag: '+text(frage.titel))+platz('seite',ansicht('seite'))}
})()
