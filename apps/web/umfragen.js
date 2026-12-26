const umfragen=(()=>{
  function optionen(werte) {
    return werte.map((wert,i)=>`<div class="wahlfeld">
      <input type="text" id="antwortoption-${i}" name="antwortoption" aria-label="Option ${i+1}" placeholder="Option ${i+1}" autocomplete="off" data-grenze="100" value="${text(wert)}">
      ${werte.length>2?`<button type="button" class="symbol" data-entfernen="${i}" aria-label="Option ${i+1} entfernen">${icon('schliessen',16)}</button>`:''}
    </div>`).join('')
  }

  function schalter(f) {
    return `<button type="button" id="umfrage-schalter" aria-controls="umfrage-felder" aria-expanded="${!!f.mitUmfrage}" class="sekundaer">
      ${icon('vergleich',16)} Umfrage ${icon(f.mitUmfrage?'haken':'plus',14)}</button>`
  }

  function editor(f,anhang=false,fest=false) {
    const werte=f.antworten??['','']
    return `<fieldset id="umfrage-felder" class="umfrage" ${f.mitUmfrage?'':'hidden disabled'}>
      <legend>Antwortmöglichkeiten</legend>
      <p class="leise">${anhang?'':'Der Titel ist deine Frage. '}Nach dem Veröffentlichen bleiben die Optionen und Einstellungen fest.</p>
      <div class="wahlfelder">${optionen(werte)}</div>
      <button type="button" class="weitere-wahl" ${werte.length>=10?'hidden':''}>${icon('plus',15)} Option hinzufügen</button>
      <div class="wahlregeln">
        <label><input name="mehrfach" type="checkbox" ${f.mehrfach?'checked':''}> Mehrere Antworten erlauben</label>
        <label><input name="ohneNamen" type="checkbox" ${f.ohneNamen?'checked':''}> Namen im Ergebnis ausblenden</label>
        ${anhang?'':`<label><input name="zentral" type="checkbox" ${fest?'disabled':''} ${f.zentral?'checked':''}> Unter „Abstimmungen“ und auf der Startseite zeigen</label>`}
        <label><span data-frist>${f.zentral?'Frist':'Frist (optional)'}</span><input type="datetime-local" name="frist" value="${text(f.frist||'')}"></label>
      </div>
      <small>Unverbindliches Meinungsbild. Ohne Namensanzeige sehen Mitglieder nur die Anzahl je Option. MITTE speichert die Auswahl pro Konto, damit du sie ändern kannst.</small>
    </fieldset>`
  }

  function verbinden(form) {
    const schalter=form.querySelector('#umfrage-schalter')
    const felder=form.querySelector('#umfrage-felder')
    if (!felder) return
    const zentral=form.elements.zentral
    if (zentral) {
      zentral.onchange=()=>{
        form.elements.frist.required=zentral.checked && !felder.disabled
        felder.querySelector('[data-frist]').textContent=zentral.checked?'Frist':'Frist (optional)'
      }
      zentral.onchange()
    }
    const liste=felder.querySelector('.wahlfelder')
    const mehr=felder.querySelector('.weitere-wahl')
    const sichern=()=>form.dispatchEvent(new Event('input'))
    if (schalter) schalter.onclick=()=>{
      felder.disabled=felder.hidden=!felder.hidden
      zentral?.onchange()
      schalter.setAttribute('aria-expanded',String(!felder.hidden))
      schalter.lastElementChild.outerHTML=icon(felder.hidden?'plus':'haken',14)
      sichern()
      if (!felder.hidden) liste.querySelector('input').focus()
    }
    function aendern(i) {
      const werte=new FormData(form).getAll('antwortoption')
      if (i===undefined) werte.push('')
      else werte.splice(i,1)
      liste.innerHTML=optionen(werte)
      mehr.hidden=werte.length>=10
      eingabenPruefen(liste)
      sichern()
      liste.querySelectorAll('input')[Math.min(i??werte.length-1,werte.length-1)].focus()
    }
    mehr.onclick=()=>aendern()
    liste.onclick=e=>{
      const knopf=e.target.closest('[data-entfernen]')
      if (knopf) aendern(Number(knopf.dataset.entfernen))
    }
    liste.onkeydown=e=>{
      if (e.key!=='Enter' || e.isComposing || e.ctrlKey || e.metaKey || e.target.name!=='antwortoption') return
      e.preventDefault()
      const naechstes=e.target.parentElement.nextElementSibling?.querySelector('input')
      if (naechstes) naechstes.focus()
      else if (!mehr.hidden) aendern()
    }
  }

  function entwurf(form,daten) {
    const felder=form.querySelector('#umfrage-felder')
    if (!felder) return
    daten.mitUmfrage=!felder.disabled
    daten.antworten=[...felder.querySelectorAll('[name=antwortoption]')].map(f=>f.value)
    daten.mehrfach=form.elements.mehrfach.checked
    daten.ohneNamen=form.elements.ohneNamen.checked
    if (form.elements.zentral) daten.zentral=form.elements.zentral.checked
    daten.frist=form.elements.frist.value
    delete daten.antwortoption
  }

  function vorgabe(f,melden=hinweis) {
    const optionen=f.antworten.map(s=>s.trim())
    const gesehen=new Set()
    for (const [i,wert] of optionen.entries()) {
      const key=wert.replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('de')
      if (!wert || gesehen.has(key)) {
        alle('#umfrage-felder [name=antwortoption]')[i].focus()
        melden(wert?'Diese Antwort gibt es schon.':'Bitte fülle die Option aus oder entferne sie.')
        return
      }
      gesehen.add(key)
    }
    const frist=f.frist?new Date(f.frist).getTime():null
    if ((f.frist || f.zentral) && !(frist>Date.now())) {
      $('#umfrage-felder [name=frist]').focus()
      melden('Bitte wähle eine Frist in der Zukunft.')
      return
    }
    return {optionen,mehrfach:f.mehrfach,ohneNamen:f.ohneNamen,frist,...f.zentral && {zentral:true}}
  }

  const ende=u=>u.frist?new Date(u.frist).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}):''

  function rahmen(e,pfad=e.id) {
    const u=e.umfrage
    if (!u) return ''
    const titel='umfragetitel-'+pfad.replaceAll('/','-')
    const haupt=!pfad.includes('/') || /^aufgaben\/[^/]+$/.test(pfad)
    return `<section ${haupt?'id="umfrage" ':''}class="umfrage" data-umfrage="${text(pfad)}" aria-labelledby="${text(titel)}">
      <div class="wahlkopf"><h2 id="${text(titel)}">${icon('vergleich',17)} ${text(u.zentral?'Abstimmung':u.titel||'Umfrage')}</h2><span>Unverbindliches Meinungsbild</span></div>
      <p class="leise">${u.mehrfach?'Mehrfachauswahl':'Eine Antwort'} · ${u.ohneNamen?'Ergebnis ohne Namen':'Dein Name ist im Ergebnis sichtbar'}${u.frist?' · Bis '+ende(u)+' Uhr':''}</p>
      <div class="wahlstand" aria-live="polite">Umfrage wird geladen …</div>
    </section>`
  }

  function personen(werte) {
    if (!werte?.length) return ''
    function verweis(k) {
      if (!k) return '<span class="wahlperson" title="Ehemaliges Mitglied" aria-label="Ehemaliges Mitglied">–</span>'
      const name=daten.konten.find(p=>p.konto===k.konto)?.name??k.name
      const foto=mitgliedskonto(name)?.konto===k.konto?bild(name):bild('')
      return `<a class="wahlperson" href="/os/mitglieder/${k.konto}" aria-label="${text(name)}">${foto}<span>${text(name)}</span></a>`
    }
    const rest=werte.length-5
    return `<div class="wahlpersonen">${werte.slice(0,5).map(verweis).join('')}${rest>0?`<details>
      <summary aria-label="${rest} weitere Personen">+${rest}</summary>
      <div>${werte.slice(5).map(verweis).join('')}</div></details>`:''}</div>`
  }

  const offenJeOrt=new Map()
  // In langen Verläufen nur Umfragen nahe am sichtbaren Ausschnitt anfordern.
  let beobachter
  function anzeigen() {
    beobachter?.disconnect()
    const felder=alle('#seite [data-umfrage]')
    const aktuell=new Set(felder.map(el=>el.dataset.umfrage))
    for (const [pfad,stand] of offenJeOrt) {
      if (aktuell.has(pfad) && stand.konto===profil().id) continue
      clearTimeout(stand.timer)
      offenJeOrt.delete(pfad)
    }
    if (!felder.length) return
    beobachter=new IntersectionObserver(eintraege=>{
      for (const eintrag of eintraege) {
        if (!eintrag.isIntersecting) continue
        const stand=offenJeOrt.get(eintrag.target.dataset.umfrage)
        if (stand?.ziel.parentElement!==eintrag.target) continue
        beobachter.unobserve(eintrag.target)
        stand.starten()
      }
    },{rootMargin:'500px 0px'})
    for (const el of felder) {
      const pfad=el.dataset.umfrage
      const [art,id,nr]=pfad.includes('/')?pfad.split('/'):['fragen',pfad]
      const e=daten[art].find(e=>e.id===id)
      const u=(nr?(e.beitraege??e.kommentare)[nr-1]:e).umfrage
      const stand=offenJeOrt.get(pfad)??{konto:profil().id}
      offenJeOrt.set(pfad,stand)
      stand.ziel=el.querySelector('.wahlstand')
      stand.fertig=art==='fragen' && istAbgeschlossen(e)
      stand.starten=verbindenStand(pfad,u,stand)
      beobachter.observe(el)
    }
  }

  function verbindenStand(pfad,u,stand) {
    const ziel=stand.ziel
    const aktiv=()=>offenJeOrt.get(pfad)===stand
    const kennung=pfad.replaceAll('/','-')
    function zeichnen(meldung='') {
      if (!aktiv() || !stand.ziel.isConnected) return
      const {eigene,teilnahmen,ergebnis,beendet}=stand.daten
      const zu=stand.fertig || beendet
      const zeigt=zu || (stand.zeigt??!!eigene.length)
      const auswahl=stand.wahl??eigene
      const inhalt=u.optionen.map((option,i)=>{
        const wert=ergebnis[i]
        const prozent=teilnahmen?Math.round(wert.anzahl/teilnahmen*100):0
        if (zeigt) return `<div class="wahlergebnis">
          <div class="wahlkopf"><span>${text(option)}${eigene.includes(i)?` <span class="gewaehlt">${icon('haken',14)} Deine Wahl</span>`:''}</span>
            <span>${wert.anzahl} · ${prozent} %</span></div>
          <progress aria-label="${text(option)}" value="${wert.anzahl}" max="${teilnahmen||1}"></progress>
          ${personen(wert.personen)}</div>`
        return `<label class="wahloption"><input name="wahl" id="wahl-${kennung}-${i}" type="${u.mehrfach?'checkbox':'radio'}" value="${i}" ${auswahl.includes(i)?'checked':''}>${text(option)}</label>`
      }).join('')
      stand.ziel.innerHTML=`<form id="umfrage-teilnahme-${kennung}" aria-labelledby="umfragetitel-${kennung}">${inhalt}
        <div class="wahlfuss">
          <span>${!teilnahmen?'Noch keine Stimmen':teilnahmen===1?'1 Person hat abgestimmt':teilnahmen+' Personen haben abgestimmt'}${zu?' · Beendet':''}</span>
          <div>
            ${zeigt?'<button type="button" class="weiter" data-neu>Aktualisieren</button>':'<button type="button" class="weiter" data-ergebnis>Ergebnis ansehen</button>'}
            ${zu?'':zeigt?`<button type="button" class="sekundaer" data-aendern>${eigene.length?'Auswahl ändern':'Zur Umfrage'}</button>`:
              `${eigene.length?'<button type="button" class="weiter" data-zurueckziehen>Zurückziehen</button>':''}
              <button type="submit" class="primaer" ${auswahl.length?'':'disabled'}>${eigene.length?'Speichern':'Abstimmen'}</button>`}
          </div>
        </div></form>
        ${zeigt && u.mehrfach?'<small>Die Prozentwerte beziehen sich auf alle Teilnehmenden. Mehrere Antworten pro Person sind möglich.</small>':''}
        ${!zeigt && u.ohneNamen?'<small>Nur die Anzahl je Option ist sichtbar. Deine Auswahl bleibt mit deinem Konto verknüpft.</small>':''}
        <div class="wahlmeldung" role="status">${text(meldung)}</div>`
      const form=stand.ziel.querySelector('form')
      const wahl=()=>new FormData(form).getAll('wahl').map(Number)
      form.onchange=()=>{
        stand.wahl=wahl()
        form.querySelector('[type=submit]').disabled=!stand.wahl.length
      }
      form.onsubmit=e=>{
        e.preventDefault()
        e.stopPropagation()
        if (!zeigt && wahl().length) laden(wahl())
      }
      form.onclick=e=>{
        if (e.target.closest('[data-zurueckziehen]')) laden([])
        if (e.target.closest('[data-neu]')) laden()
        if (e.target.closest('[data-ergebnis]')) { stand.zeigt=true; zeichnen(); laden() }
        if (e.target.closest('[data-aendern]')) {
          stand.zeigt=false
          zeichnen()
          const feld=stand.ziel.querySelector('input:checked') || stand.ziel.querySelector('input')
          feld?.focus({preventScroll:true})
        }
      }
      if (stand.laeuft) sperren()
      stand.ziel.dispatchEvent(new Event('umfragengroesse',{bubbles:true}))
    }
    function sperren() {
      for (const el of stand.ziel.querySelectorAll('button,input')) el.disabled=true
    }
    async function laden(auswahl) {
      if (stand.laeuft || !aktiv()) return
      const schreiben=auswahl!==undefined
      stand.laeuft=true
      sperren()
      try {
        const headers={'X-Mitte-Profil':String(stand.konto)}
        const optionen={headers,signal:AbortSignal.timeout(15000)}
        if (schreiben) {
          headers['Content-Type']='application/json'
          optionen.method='PUT'
          optionen.body=JSON.stringify({auswahl,vorher:stand.daten.eigene})
        }
        const antwort=await fetch('/api/umfragen/'+pfad,optionen)
        if (antwort.status===401) return zurStartseite()
        if (antwort.status===409 && schreiben) {
          stand.wahl=stand.zeigt=undefined
          stand.laeuft=false
          await laden()
          if (aktiv()) hinweis('Die Umfrage hat sich geändert. Bitte prüfe den aktuellen Stand.')
          return
        }
        if (!antwort.ok) throw new Error()
        const vorher=stand.daten?.eigene
        stand.daten=await antwort.json()
        stand.geladen=Date.now()
        stand.zuletztGeschlossen=stand.fertig
        if (!aktiv()) return
        if (schreiben || (vorher && String(vorher)!==String(stand.daten.eigene))) {
          stand.wahl=stand.zeigt=undefined
        }
        stand.laeuft=false
        zeichnen(schreiben?(auswahl.length?'Deine Auswahl ist gespeichert.':'Deine Stimme wurde zurückgezogen.'):'')
        clearTimeout(stand.timer)
        if (!stand.daten.beendet && u.frist) {
          const rest=u.frist-Date.now()
          if (rest>0) stand.timer=setTimeout(()=>laden(),Math.min(rest+100,2147483647))
        }
      } catch {
        if (!aktiv()) return
        stand.laeuft=false
        const meldung='Verbindung unterbrochen. Bitte versuche es erneut.'
        if (stand.daten) zeichnen(meldung)
        else {
          stand.ziel.innerHTML=`${meldung} <button type="button" class="sekundaer">Erneut versuchen</button>`
          stand.ziel.querySelector('button').onclick=()=>laden()
        }
      } finally { stand.laeuft=false }
    }
    if (stand.daten) zeichnen()
    // Die Frage kann schon angezeigt werden, während ihre erste Speicherung noch läuft.
    function starten() {
      if (!aktiv() || ziel!==stand.ziel || !ziel.isConnected) return
      if (schreibt || offen) {
        if (!stand.daten) ziel.textContent='Die Frage wird gespeichert …'
        return setTimeout(starten,300)
      }
      if (!stand.daten || stand.fertig!==stand.zuletztGeschlossen || (!stand.wahl && Date.now()-stand.geladen>15000)) laden()
    }
    return starten
  }
  return {schalter,editor,verbinden,entwurf,vorgabe,rahmen,anzeigen}
})()
