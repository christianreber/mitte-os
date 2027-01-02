const pollAttachments=(()=>{
  // Drafts stay in the tab, separated by account, conversation and form.
  const attachments=new Map()
  const accessKey=form=>form.dataset.umfrageEntwurf
  function fetchData(form) {
    return attachments.get(accessKey(form))?.umfrage
  }
  function remove(form) {
    if (form) attachments.delete(accessKey(form))
  }

  function openDialog(form,refresh) {
    const key=accessKey(form)
    const old=attachments.get(key)
    const view=document.createElement('dialog')
    view.className='umfragedialog'
    view.setAttribute('aria-labelledby','umfrage-kopf')
    view.innerHTML=`<form>
      <h2 id="umfrage-kopf">${old?'Umfrage bearbeiten':'Umfrage hinzufügen'}</h2>
      <label>Frage<input name="titel" type="text" required autofocus autocomplete="off" data-grenze="160"
         value="${text(old?.titel??'')}" placeholder="Was möchtest du wissen?"></label>
      ${polls.editor({...old,mitUmfrage:true},true)}
      <p class="umfragefehler" role="alert"></p>
      <div class="aktionen">
        <button type="button" class="weiter">Abbrechen</button>
        <button type="submit" class="primaer">${old?'Übernehmen':'Hinzufügen'}</button>
      </div>
    </form>`
    document.body.append(view)
    const editor=view.querySelector('form')
    const error=statusMessage=>{editor.querySelector('.umfragefehler').textContent=statusMessage}
    polls.verbinden(editor)
    checkInputs(editor)
    editor.querySelector('.weiter').onclick=()=>view.close()
    editor.onsubmit=e=>{
      e.preventDefault()
      const title=editor.elements.titel.value.trim()
      if (!title) {
        editor.elements.titel.focus()
        return error('Bitte gib eine Frage ein.')
      }
      const f={titel: title}
      polls.entwurf(editor,f)
      const u=polls.vorgabe(f,error)
      if (!u || !form.isConnected) return
      attachments.set(key,{...f,umfrage:{...u,titel: title}})
      view.close()
      refresh()
    }
    view.onclose=()=>view.remove()
    view.showModal()
  }

  // Adds poll and event to the editor's shared plus menu.
  function connect(frame,field,menu) {
    const form=field.form
    if (!form) return
    const question=form.querySelector('#umfrage-schalter')
    const task=form.id==='aufgaben-editor'
    const reply=form.id==='beitrag' && !findQuestion(id)?.vorstellung
    const comment=form.id==='kommentar' && page==='aufgabe'
    const message=form.id==='direktnachricht'
    const event=events.ausKommentar(form)
    const withPoll=question || task || reply || comment || message
    if (!withPoll && !event) return
    if (task && tasks.find(a=>a.id===id)?.umfrage) return
    const place=task?draftKey():message?form.dataset.ziel:id
    form.dataset.umfrageEntwurf=JSON.stringify([profile().id,form.id,place])
    menu.insertAdjacentHTML('beforeend',`${withPoll?`<button type="button" data-umfrage-wahl>${icon('vergleich',16)} Umfrage hinzufügen</button>`:''}
      ${event?`<button type="button" data-termin-wahl>${icon('kalender',16)} Termin planen</button>`:''}`)
    const line=document.createElement('div')
    line.className='umfrageanhang'
    if (!question) frame.prepend(line)
    function refresh(chosen=true) {
      const u=fetchData(form)
      line.innerHTML=u?`<button type="button" data-bearbeiten title="Umfrage bearbeiten">${icon('vergleich',16)} <span>${text(u.titel)}</span>${icon('stift',14)}</button>
        <button type="button" data-loeschen aria-label="Umfrage entfernen">${icon('schliessen',16)}</button>`:''
      if (reply || comment || message) field.required=!u
      if (chosen || u) field.dispatchEvent(new Event('input',{bubbles:true}))
      if (chosen) field.focus()
    }
    if (!question) refresh(false)
    line.onclick=e=>{
      if (e.target.closest('[data-bearbeiten]')) openDialog(form,refresh)
      if (e.target.closest('[data-loeschen]')) {
        remove(form)
        refresh()
      }
    }
    if (withPoll) menu.addEventListener('beforetoggle',e=>{
      if (e.newState==='open') menu.querySelector('[data-umfrage-wahl]').lastChild.textContent=fetchData(form) || question?.getAttribute('aria-expanded')==='true'?' Umfrage bearbeiten':' Umfrage hinzufügen'
    })
    menu.onclick=e=>{
      const button=e.target.closest('button')
      if (!button) return
      if (button.hasAttribute('data-termin-wahl')) return event()
      if (!button.hasAttribute('data-umfrage-wahl')) return
      if (!question) return openDialog(form,refresh)
      if (question.getAttribute('aria-expanded')!=='true') question.click()
      else form.querySelector('[name=antwortoption]').focus()
    }
  }

  function check(form) {
    const u=fetchData(form)
    if (!u?.frist || u.frist>Date.now()) return true
    notice('Die Frist ist abgelaufen. Bitte bearbeite die Umfrage.')
    form.querySelector('[data-bearbeiten]')?.focus()
    return false
  }
  return {verbinden: connect,holen: fetchData,entfernen: remove,pruefen: check,hasDraft:()=>attachments.size>0}
})()
