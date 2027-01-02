const polls=(()=>{
  function options(values) {
    return values.map((value,i)=>`<div class="wahlfeld">
      <input type="text" id="antwortoption-${i}" name="antwortoption" aria-label="Option ${i+1}" placeholder="Option ${i+1}" autocomplete="off" data-grenze="100" value="${text(value)}">
      ${values.length>2?`<button type="button" class="symbol" data-entfernen="${i}" aria-label="Option ${i+1} entfernen">${icon('schliessen',16)}</button>`:''}
    </div>`).join('')
  }

  function toggle(f) {
    return `<button type="button" id="umfrage-schalter" aria-controls="umfrage-felder" aria-expanded="${!!f.mitUmfrage}" class="sekundaer">
      ${icon('vergleich',16)} Umfrage ${icon(f.mitUmfrage?'haken':'plus',14)}</button>`
  }

  function editor(f,attachment=false,fixed=false) {
    const values=f.antworten??['','']
    return `<fieldset id="umfrage-felder" class="umfrage" ${f.mitUmfrage?'':'hidden disabled'}>
      <legend>Antwortmöglichkeiten</legend>
      <p class="leise">${attachment?'':'Der Titel ist deine Frage. '}Nach dem Veröffentlichen bleiben die Optionen und Einstellungen fest.</p>
      <div class="wahlfelder">${options(values)}</div>
      <button type="button" class="weitere-wahl" ${values.length>=10?'hidden':''}>${icon('plus',15)} Option hinzufügen</button>
      <div class="wahlregeln">
        <label><input name="mehrfach" type="checkbox" ${f.mehrfach?'checked':''}> Mehrere Antworten erlauben</label>
        <label><input name="ohneNamen" type="checkbox" ${f.ohneNamen?'checked':''}> Namen im Ergebnis ausblenden</label>
        ${attachment?'':`<label><input name="zentral" type="checkbox" ${fixed?'disabled':''} ${f.zentral?'checked':''}> Unter „Abstimmungen“ und auf der Startseite zeigen</label>`}
        <label><span data-frist>${f.zentral?'Frist':'Frist (optional)'}</span><input type="datetime-local" name="frist" value="${text(f.frist||'')}"></label>
      </div>
      <small>Unverbindliches Meinungsbild. Ohne Namensanzeige sehen Mitglieder nur die Anzahl je Option. MITTE speichert die Auswahl pro Konto, damit du sie ändern kannst.</small>
    </fieldset>`
  }

  function connect(form) {
    const toggle=form.querySelector('#umfrage-schalter')
    const fields=form.querySelector('#umfrage-felder')
    if (!fields) return
    const central=form.elements.zentral
    if (central) {
      central.onchange=()=>{
        form.elements.frist.required=central.checked && !fields.disabled
        fields.querySelector('[data-frist]').textContent=central.checked?'Frist':'Frist (optional)'
      }
      central.onchange()
    }
    const list=fields.querySelector('.wahlfelder')
    const more=fields.querySelector('.weitere-wahl')
    const backUp=()=>form.dispatchEvent(new Event('input'))
    if (toggle) toggle.onclick=()=>{
      fields.disabled=fields.hidden=!fields.hidden
      central?.onchange()
      toggle.setAttribute('aria-expanded',String(!fields.hidden))
      toggle.lastElementChild.outerHTML=icon(fields.hidden?'plus':'haken',14)
      backUp()
      if (!fields.hidden) list.querySelector('input').focus()
    }
    function change(i) {
      const values=new FormData(form).getAll('antwortoption')
      if (i===undefined) values.push('')
      else values.splice(i,1)
      list.innerHTML=options(values)
      more.hidden=values.length>=10
      checkInputs(list)
      backUp()
      list.querySelectorAll('input')[Math.min(i??values.length-1,values.length-1)].focus()
    }
    more.onclick=()=>change()
    list.onclick=e=>{
      const button=e.target.closest('[data-entfernen]')
      if (button) change(Number(button.dataset.entfernen))
    }
    list.onkeydown=e=>{
      if (e.key!=='Enter' || e.isComposing || e.ctrlKey || e.metaKey || e.target.name!=='antwortoption') return
      e.preventDefault()
      const next=e.target.parentElement.nextElementSibling?.querySelector('input')
      if (next) next.focus()
      else if (!more.hidden) change()
    }
  }

  function draft(form,data) {
    const fields=form.querySelector('#umfrage-felder')
    if (!fields) return
    data.mitUmfrage=!fields.disabled
    data.antworten=[...fields.querySelectorAll('[name=antwortoption]')].map(f=>f.value)
    data.mehrfach=form.elements.mehrfach.checked
    data.ohneNamen=form.elements.ohneNamen.checked
    if (form.elements.zentral) data.zentral=form.elements.zentral.checked
    data.frist=form.elements.frist.value
    delete data.antwortoption
  }

  // A still incomplete poll can also be saved as a draft.
  function matchingDraft(u) {
    return Array.isArray(u.antworten) && u.antworten.length>=2 && u.antworten.length<=10 &&
      u.antworten.every(w=>typeof w==='string' && w.length<=100) &&
      [u.mehrfach,u.ohneNamen,u.zentral].every(w=>typeof w==='boolean') &&
      typeof u.frist==='string' && u.frist.length<=32
  }
  function restore(form,u) {
    const button=form.querySelector('#umfrage-schalter')
    const f={...u,mitUmfrage:true,zentral:!button || u.zentral}
    if (button) button.outerHTML=toggle(f)
    form.querySelector('#umfrage-felder').outerHTML=editor(f,false,!button)
    connect(form)
    checkInputs(form.querySelector('#umfrage-felder'))
  }

  function samePreset(a,b) {
    if (!a || !b) return a===b
    return a.zentral===b.zentral && a.mehrfach===b.mehrfach && a.ohneNamen===b.ohneNamen &&
      a.frist===b.frist && a.optionen.length===b.optionen.length && a.optionen.every((w,i)=>w===b.optionen[i])
  }

  function preset(f,report=notice) {
    const options=f.antworten.map(s=>s.trim())
    const seen=new Set()
    for (const [i,value] of options.entries()) {
      const key=value.replace(/\s+/gu,' ').normalize('NFC').toLocaleLowerCase('de')
      if (!value || seen.has(key)) {
        all('#umfrage-felder [name=antwortoption]')[i].focus()
        report(value?'Diese Antwort gibt es schon.':'Bitte fülle die Option aus oder entferne sie.')
        return
      }
      seen.add(key)
    }
    const deadline=f.frist?new Date(f.frist).getTime():null
    if ((f.frist || f.zentral) && !(deadline>Date.now())) {
      $('#umfrage-felder [name=frist]').focus()
      report('Bitte wähle eine Frist in der Zukunft.')
      return
    }
    return {optionen: options,mehrfach:f.mehrfach,ohneNamen:f.ohneNamen,frist: deadline,...f.zentral && {zentral:true}}
  }

  const end=u=>u.frist?new Date(u.frist).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'}):''

  function frame(e,path=e.id) {
    const u=e.umfrage
    if (!u) return ''
    const title='umfragetitel-'+path.replaceAll('/','-')
    const main=!path.includes('/') || /^aufgaben\/[^/]+$/.test(path)
    return `<section ${main?'id="umfrage" ':''}class="umfrage" data-umfrage="${text(path)}" aria-labelledby="${text(title)}">
      <div class="wahlkopf"><h2 id="${text(title)}">${icon('vergleich',17)} ${text(u.zentral?'Abstimmung':u.titel||'Umfrage')}</h2><span>Unverbindliches Meinungsbild</span></div>
      <p class="leise">${u.mehrfach?'Mehrfachauswahl':'Eine Antwort'} · ${u.ohneNamen?'Ergebnis ohne Namen':'Dein Name ist im Ergebnis sichtbar'}${u.frist?' · Bis '+end(u)+' Uhr':''}</p>
      <div class="wahlstand" aria-live="polite">Umfrage wird geladen …</div>
    </section>`
  }

  function people(values) {
    if (!values?.length) return ''
    function reference(k) {
      if (!k) return '<span class="wahlperson" title="Ehemaliges Mitglied" aria-label="Ehemaliges Mitglied">–</span>'
      const name=data.konten.find(p=>p.konto===k.konto)?.name??k.name
      const photo=memberAccount(name)?.konto===k.konto?image(name):image('')
      return `<a class="wahlperson" href="/os/mitglieder/${k.konto}" aria-label="${text(name)}">${photo}<span>${text(name)}</span></a>`
    }
    const remainder=values.length-5
    return `<div class="wahlpersonen">${values.slice(0,5).map(reference).join('')}${remainder>0?`<details>
      <summary aria-label="${remainder} weitere Personen">+${remainder}</summary>
      <div>${values.slice(5).map(reference).join('')}</div></details>`:''}</div>`
  }

  const openPerPlace=new Map()
  // In long histories, only request polls near the visible area.
  let observer
  function show() {
    observer?.disconnect()
    const fields=all('#seite [data-umfrage]')
    const current=new Set(fields.map(el=>el.dataset.umfrage))
    for (const [path,state] of openPerPlace) {
      if (current.has(path) && state.konto===profile().id) continue
      clearTimeout(state.timer)
      openPerPlace.delete(path)
    }
    if (!fields.length) return
    observer=new IntersectionObserver(entries=>{
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const state=openPerPlace.get(entry.target.dataset.umfrage)
        if (state?.ziel.parentElement!==entry.target) continue
        observer.unobserve(entry.target)
        state.starten()
      }
    },{rootMargin:'500px 0px'})
    for (const el of fields) {
      const path=el.dataset.umfrage
      const [kind,id,nr]=path.includes('/')?path.split('/'):['fragen',path]
      const e=data[kind].find(e=>e.id===id)
      const u=(nr?(e.beitraege??e.kommentare)[nr-1]:e).umfrage
      const state=openPerPlace.get(path)??{konto:profile().id}
      openPerPlace.set(path,state)
      state.ziel=el.querySelector('.wahlstand')
      state.fertig=kind==='fragen' && isCompleted(e)
      state.starten=connectState(path,u,state)
      observer.observe(el)
    }
  }

  function connectState(path,u,state) {
    const target=state.ziel
    const active=()=>openPerPlace.get(path)===state
    const identifier=path.replaceAll('/','-')
    function draw(statusMessage='') {
      if (!active() || !state.ziel.isConnected) return
      const {eigene: own,teilnahmen: participations,ergebnis: result,beendet: ended}=state.daten
      const to=state.fertig || ended
      const shows=to || (state.zeigt??!!own.length)
      const selection=state.wahl??own
      const content=u.optionen.map((option,i)=>{
        const value=result[i]
        const percent=participations?Math.round(value.anzahl/participations*100):0
        if (shows) return `<div class="wahlergebnis">
          <div class="wahlkopf"><span>${text(option)}${own.includes(i)?` <span class="gewaehlt">${icon('haken',14)} Deine Wahl</span>`:''}</span>
            <span>${value.anzahl} · ${percent} %</span></div>
          <progress aria-label="${text(option)}" value="${value.anzahl}" max="${participations||1}"></progress>
          ${people(value.personen)}</div>`
        return `<label class="wahloption"><input name="wahl" id="wahl-${identifier}-${i}" type="${u.mehrfach?'checkbox':'radio'}" value="${i}" ${selection.includes(i)?'checked':''}>${text(option)}</label>`
      }).join('')
      state.ziel.innerHTML=`<form id="umfrage-teilnahme-${identifier}" aria-labelledby="umfragetitel-${identifier}">${content}
        <div class="wahlfuss">
          <span>${!participations?'Noch keine Stimmen':participations===1?'1 Person hat abgestimmt':participations+' Personen haben abgestimmt'}${to?' · Beendet':''}</span>
          <div>
            ${shows?'<button type="button" class="weiter" data-neu>Aktualisieren</button>':'<button type="button" class="weiter" data-ergebnis>Ergebnis ansehen</button>'}
            ${to?'':shows?`<button type="button" class="sekundaer" data-aendern>${own.length?'Auswahl ändern':'Zur Umfrage'}</button>`:
              `${own.length?'<button type="button" class="weiter" data-zurueckziehen>Zurückziehen</button>':''}
              <button type="submit" class="primaer" ${selection.length?'':'disabled'}>${own.length?'Speichern':'Abstimmen'}</button>`}
          </div>
        </div></form>
        ${shows && u.mehrfach?'<small>Die Prozentwerte beziehen sich auf alle Teilnehmenden. Mehrere Antworten pro Person sind möglich.</small>':''}
        ${!shows && u.ohneNamen?'<small>Nur die Anzahl je Option ist sichtbar. Deine Auswahl bleibt mit deinem Konto verknüpft.</small>':''}
        <div class="wahlmeldung" role="status">${text(statusMessage)}</div>`
      const form=state.ziel.querySelector('form')
      const choice=()=>new FormData(form).getAll('wahl').map(Number)
      form.onchange=()=>{
        state.wahl=choice()
        form.querySelector('[type=submit]').disabled=!state.wahl.length
      }
      form.onsubmit=e=>{
        e.preventDefault()
        e.stopPropagation()
        if (!shows && choice().length) load(choice())
      }
      form.onclick=e=>{
        if (e.target.closest('[data-zurueckziehen]')) load([])
        if (e.target.closest('[data-neu]')) load()
        if (e.target.closest('[data-ergebnis]')) { state.zeigt=true; draw(); load() }
        if (e.target.closest('[data-aendern]')) {
          state.zeigt=false
          draw()
          const field=state.ziel.querySelector('input:checked') || state.ziel.querySelector('input')
          field?.focus({preventScroll:true})
        }
      }
      if (state.laeuft) lock()
      state.ziel.dispatchEvent(new Event('umfragengroesse',{bubbles:true}))
    }
    function lock() {
      for (const el of state.ziel.querySelectorAll('button,input')) el.disabled=true
    }
    async function load(selection) {
      if (state.laeuft || !active()) return
      const write=selection!==undefined
      state.laeuft=true
      lock()
      try {
        const headers={'X-Mitte-Profil':String(state.konto)}
        const command=write?{auswahl: selection,vorher:state.daten.eigene}:undefined
        const options={headers,signal:AbortSignal.timeout(15000)}
        if (write) {
          headers['Content-Type']='application/json'
          options.method='PUT'
          options.body=JSON.stringify(command)
        }
        const reply=await fetch('/api/umfragen/'+path,options)
        if (reply.status===401) return toHomePage()
        if (reply.status===412) {
          state.laeuft=false
          if (active()) draw('Dein Arbeitsbereich ist gesperrt. Bitte lade die Seite neu.')
          return
        }
        if (reply.status===409 && write) {
          state.wahl=state.zeigt=undefined
          state.laeuft=false
          await load()
          if (active()) notice('Die Umfrage hat sich geändert. Bitte prüfe den aktuellen Stand.')
          return
        }
        if (!reply.ok) throw new Error()
        const before=state.daten?.eigene
        state.daten=await reply.json()
        state.geladen=Date.now()
        state.zuletztGeschlossen=state.fertig
        if (!active()) return
        if (write || (before && String(before)!==String(state.daten.eigene))) {
          state.wahl=state.zeigt=undefined
        }
        state.laeuft=false
        draw(write?(selection.length?'Deine Auswahl ist gespeichert.':'Deine Stimme wurde zurückgezogen.'):'')
        clearTimeout(state.timer)
        if (!state.daten.beendet && u.frist) {
          const remainder=u.frist-Date.now()
          if (remainder>0) state.timer=setTimeout(()=>load(),Math.min(remainder+100,2147483647))
        }
      } catch {
        if (!active()) return
        state.laeuft=false
        const statusMessage='Verbindung unterbrochen. Bitte versuche es erneut.'
        if (state.daten) draw(statusMessage)
        else {
          state.ziel.innerHTML=`${statusMessage} <button type="button" class="sekundaer">Erneut versuchen</button>`
          state.ziel.querySelector('button').onclick=()=>load()
        }
      } finally { state.laeuft=false }
    }
    if (state.daten) draw()
    // The question can already be shown while its first save is still running.
    function launch() {
      if (!active() || target!==state.ziel || !target.isConnected) return
      if (typing || isOpen) {
        if (!state.daten) target.textContent='Die Frage wird gespeichert …'
        return setTimeout(launch,300)
      }
      if (!state.daten || state.fertig!==state.zuletztGeschlossen || (!state.wahl && Date.now()-state.geladen>15000)) load()
    }
    return launch
  }
  return {schalter: toggle,editor,verbinden: connect,entwurf: draft,matchingDraft,wiederherstellen: restore,samePreset,vorgabe: preset,rahmen: frame,anzeigen: show}
})()
