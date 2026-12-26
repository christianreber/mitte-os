const umfrageanhaenge=(()=>{
  // Entwürfe bleiben im Tab, getrennt nach Konto, Gespräch und Formular.
  const anhaenge=new Map()
  const schluessel=form=>form.dataset.umfrageEntwurf
  function holen(form) {
    return anhaenge.get(schluessel(form))?.umfrage
  }
  function entfernen(form) {
    if (form) anhaenge.delete(schluessel(form))
  }

  function dialogOeffnen(form,aktualisieren) {
    const key=schluessel(form)
    const alt=anhaenge.get(key)
    const fenster=document.createElement('dialog')
    fenster.className='umfragedialog'
    fenster.setAttribute('aria-labelledby','umfrage-kopf')
    fenster.innerHTML=`<form>
      <h2 id="umfrage-kopf">${alt?'Umfrage bearbeiten':'Umfrage hinzufügen'}</h2>
      <label>Frage<input name="titel" type="text" required autofocus autocomplete="off" data-grenze="160"
         value="${text(alt?.titel??'')}" placeholder="Was möchtest du wissen?"></label>
      ${umfragen.editor({...alt,mitUmfrage:true},true)}
      <p class="umfragefehler" role="alert"></p>
      <div class="aktionen">
        <button type="button" class="weiter">Abbrechen</button>
        <button type="submit" class="primaer">${alt?'Übernehmen':'Hinzufügen'}</button>
      </div>
    </form>`
    document.body.append(fenster)
    const editor=fenster.querySelector('form')
    const fehler=meldung=>{editor.querySelector('.umfragefehler').textContent=meldung}
    umfragen.verbinden(editor)
    eingabenPruefen(editor)
    editor.querySelector('.weiter').onclick=()=>fenster.close()
    editor.onsubmit=e=>{
      e.preventDefault()
      const titel=editor.elements.titel.value.trim()
      if (!titel) {
        editor.elements.titel.focus()
        return fehler('Bitte gib eine Frage ein.')
      }
      const f={titel}
      umfragen.entwurf(editor,f)
      const u=umfragen.vorgabe(f,fehler)
      if (!u || !form.isConnected) return
      anhaenge.set(key,{...f,umfrage:{...u,titel}})
      fenster.close()
      aktualisieren()
    }
    fenster.onclose=()=>fenster.remove()
    fenster.showModal()
  }

  function verbinden(rahmen,feld) {
    const form=feld.form
    if (!form) return
    const frage=form.querySelector('#umfrage-schalter')
    const aufgabe=form.id==='aufgaben-editor'
    const antwort=form.id==='beitrag' && !findeFrage(id)?.vorstellung
    const kommentar=form.id==='kommentar' && seite==='aufgabe'
    const nachricht=form.id==='direktnachricht'
    const termin=termine.ausKommentar(form)
    const mitUmfrage=frage || aufgabe || antwort || kommentar || nachricht
    if (!mitUmfrage && !termin) return
    if (aufgabe && aufgaben.find(a=>a.id===id)?.umfrage) return
    const ort=aufgabe?entwurfSchluessel():nachricht?form.dataset.ziel:id
    form.dataset.umfrageEntwurf=JSON.stringify([profil().id,form.id,ort])
    const plus=rahmen.querySelector('[data-format=bild]')
    const menue=document.createElement('div')
    menue.id='hinzufuegen-'+neuId()
    menue.className='anhangmenue'
    menue.setAttribute('popover','auto')
    menue.innerHTML=`<button type="button" data-format="bild">${icon('bild',16)} Bild hinzufügen</button>
      ${mitUmfrage?`<button type="button" data-umfrage-wahl>${icon('vergleich',16)} Umfrage hinzufügen</button>`:''}
      ${termin?`<button type="button" data-termin-wahl>${icon('kalender',16)} Termin planen</button>`:''}`
    delete plus.dataset.format
    plus.classList.add('anhangwahl')
    plus.setAttribute('aria-label','Hinzufügen')
    plus.title='Hinzufügen'
    plus.innerHTML=icon('plus',16)
    plus.setAttribute('popovertarget',menue.id)
    rahmen.append(menue)
    const zeile=document.createElement('div')
    zeile.className='umfrageanhang'
    if (!frage) rahmen.prepend(zeile)
    function aktualisieren(gewaehlt=true) {
      const u=holen(form)
      zeile.innerHTML=u?`<button type="button" data-bearbeiten title="Umfrage bearbeiten">${icon('vergleich',16)} <span>${text(u.titel)}</span>${icon('stift',14)}</button>
        <button type="button" data-loeschen aria-label="Umfrage entfernen">${icon('schliessen',16)}</button>`:''
      if (antwort || kommentar || nachricht) feld.required=!u
      if (gewaehlt || u) feld.dispatchEvent(new Event('input',{bubbles:true}))
      if (gewaehlt) feld.focus()
    }
    if (!frage) aktualisieren(false)
    zeile.onclick=e=>{
      if (e.target.closest('[data-bearbeiten]')) dialogOeffnen(form,aktualisieren)
      if (e.target.closest('[data-loeschen]')) {
        entfernen(form)
        aktualisieren()
      }
    }
    menue.addEventListener('beforetoggle',e=>{
      if (e.newState!=='open') return
      const r=plus.getBoundingClientRect()
      menue.style.left=Math.max(8,Math.min(r.left,innerWidth-222))+'px'
      const oben=r.bottom+menue.children.length*44+18>innerHeight
      menue.style.top=oben?'auto':r.bottom+5+'px'
      menue.style.bottom=oben?innerHeight-r.top+5+'px':'auto'
      if (mitUmfrage) menue.querySelector('[data-umfrage-wahl]').lastChild.textContent=holen(form) || frage?.getAttribute('aria-expanded')==='true'?' Umfrage bearbeiten':' Umfrage hinzufügen'
    })
    menue.onclick=e=>{
      const taste=e.target.closest('button')
      if (!taste) return
      menue.hidePopover()
      if (taste.hasAttribute('data-termin-wahl')) return termin()
      if (!taste.hasAttribute('data-umfrage-wahl')) return
      if (!frage) return dialogOeffnen(form,aktualisieren)
      if (frage.getAttribute('aria-expanded')!=='true') frage.click()
      else form.querySelector('[name=antwortoption]').focus()
    }
  }

  function pruefen(form) {
    const u=holen(form)
    if (!u?.frist || u.frist>Date.now()) return true
    hinweis('Die Frist ist abgelaufen. Bitte bearbeite die Umfrage.')
    form.querySelector('[data-bearbeiten]')?.focus()
    return false
  }
  return {verbinden,holen,entfernen,pruefen,hatEntwurf:()=>anhaenge.size>0}
})()
