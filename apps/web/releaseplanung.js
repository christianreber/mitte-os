// Releases gehören zum Projekt. Verweise aus Aufgaben bleiben bei einer Umbenennung gültig.
const releaseStatus={geplant:'Geplant',entwicklung:'In Entwicklung',pausiert:'Pausiert',veroeffentlicht:'Veröffentlicht'}
const offenePlaene=new Map()
const darfPlanen=p=>profil().verwaltung || p.person===profil().name
const planProjekt=()=>findeProjekt(reiter) || projekte.find(p=>p.titel.toUpperCase()==='MITTE OS') ||
  projekte.find(p=>p.releases?.length) || sortierteProjekte()[0]

function versionen(p) {
  return [...(p?.releases||[])].sort((a,b)=>a.version.localeCompare(b.version,'de',{numeric:true}))
}
function releaseMarke(a) {
  const r=findeProjekt(a.projekt)?.releases?.find(r=>r.id===a.release)
  return r?`<span class="versionsmarke" title="${text(r.titel)}">${text(r.version)}</span>`:''
}
function releaseFeld(projekt,wert) {
  const liste=versionen(findeProjekt(projekt))
  return `<select name="release" aria-label="Release" ${liste.length?'':'disabled'}
    title="${!projekt?'Wähle zuerst ein Projekt.':!liste.length?'Für dieses Projekt gibt es noch keine Releases.':'Release auswählen'}">
    ${option('','Ohne Release',wert)}
    ${liste.map(r=>option(r.id,r.version+' · '+r.titel,wert)).join('')}
  </select>`
}

function releaseWechsel(a,liste) {
  const leer=a.release?'Ohne Release':'Einplanen'
  return `<select name="planrelease" data-aufgabe="${a.id}" aria-label="Release für ${kuerzel(a)}">
    ${option('',leer,a.release||'')}
    ${liste.map(r=>option(r.id,r.version,a.release)).join('')}
  </select>`
}
function releaseZeile(p,r,liste) {
  const fertig=liste.filter(a=>a.fertig).length
  const key=p.id+'/'+(r?.id||'ohne')
  const offen=offenePlaene.get(key)??false
  const ziel='aufgabe/neu/'+p.id+'?aus=aufgaben/roadmap/'+p.id+(r?'&amp;release='+r.id:'')
  const datum=r?.datum?new Date(r.datum+'T12:00:00').toLocaleDateString('de-DE',{day:'numeric',month:'short',year:'numeric'}):''
  const stand=r?`<span class="releasestand ${r.status}">${releaseStatus[r.status]}</span>`:''
  return `<section class="planzeile">
    <div class="plankopf">
      <button type="button" class="planinhalt" data-plan="${key}" aria-expanded="${offen}" aria-controls="plan-${r?.id||'ohne'}">
        ${icon('rechts',15)}
        <span class="planziel">
          <span class="plantitel"><strong>${r?text(r.version)+' · '+text(r.titel):'Ohne Release'}</strong>${stand}</span>
          ${r?.ziel?`<span class="plantext">${text(r.ziel)}</span>`:''}
          ${datum?`<span class="plantext">Zieltermin · ${datum}</span>`:''}
        </span>
        ${r?`<span class="planfortschritt"><progress aria-hidden="true" value="${fertig}" max="${liste.length||1}"></progress>
          <span>${liste.length?fertig+' von '+liste.length+' erledigt':'Keine Aufgaben'}</span></span>`:
          `<span class="plantext">${liste.length===1?'1 offene Aufgabe':liste.length+' offene Aufgaben'}</span>`}
      </button>
      ${r && darfPlanen(p)?taste('release','stift',text(r.version)+' bearbeiten',r.id):''}
    </div>
    <div class="planaufgaben" id="plan-${r?.id||'ohne'}" ${offen?'':'hidden'}>
      ${offen && liste.length?aufgabenliste(liste,versionen(p)):''}
      <a class="weiter" href="/os/${ziel}">${icon('plus',15)} ${r?'Aufgabe für '+text(r.version)+' erstellen':'Aufgabe erstellen'}</a>
    </div>
  </section>`
}

function planGruppen(p,plan) {
  const gruppen=new Map(plan.map(r=>[r.id,[]]))
  const frei=[]
  for (const a of aufgaben) {
    if (a.projekt!==p.id || a.status==='abgelehnt') continue
    if (gruppen.has(a.release)) gruppen.get(a.release).push(a)
    else if (!a.fertig) frei.push(a)
  }
  gruppen.set('ohne',frei)
  return gruppen
}

function roadmap() {
  const p=planProjekt()
  if (!p) return '<p class="leer">Lege zuerst ein <a class="textlink" href="/os/projekt/neu">Projekt</a> für deine Roadmap an.</p>'
  const plan=versionen(p)
  const gruppen=planGruppen(p,plan)
  return `<div class="verteilt planwerkzeuge">
      ${eigenschaft('planprojekt','Projekt für die Roadmap',projektOptionen(p.id))}
      ${darfPlanen(p)?knopf('release',icon('plus',15)+' Neues Release'):''}
    </div>
    ${plan.length?'':'<p class="leer">Für dieses Projekt sind noch keine Releases geplant. Die Projektleitung und die Verwaltung können Releases anlegen.</p>'}
    <div class="planliste">
      ${plan.map(r=>releaseZeile(p,r,gruppen.get(r.id))).join('')}
      ${releaseZeile(p,null,gruppen.get('ohne'))}
    </div>`
}
function roadmapVerbinden() {
  const feld=$('[name=planprojekt]')
  if (!feld) return
  feld.onchange=()=>navigieren('aufgaben/roadmap/'+feld.value)
  planAuswahlVerbinden(alle('[name=planrelease]'))
  const p=planProjekt()
  const plan=versionen(p)
  let gruppen
  for (const taste of alle('[data-plan]')) {
    taste.onclick=()=>{
      // Den Kopf samt Fokus und Leseposition behalten. Nur die Aufgaben nachladen.
      const liste=document.getElementById(taste.getAttribute('aria-controls'))
      const offen=liste.hidden
      if (offen && !liste.querySelector('.vorgaenge')) {
        gruppen??=planGruppen(p,plan)
        const eintraege=gruppen.get(taste.dataset.plan.split('/')[1])
        if (eintraege.length) {
          liste.insertAdjacentHTML('afterbegin',aufgabenliste(eintraege,plan))
          const felder=liste.querySelectorAll('[name=planrelease]')
          auswahlGestalten(felder)
          planAuswahlVerbinden(felder)
        }
      }
      offenePlaene.set(taste.dataset.plan,offen)
      taste.setAttribute('aria-expanded',String(offen))
      liste.hidden=!offen
    }
  }
}

function planAuswahlVerbinden(felder) {
  for (const auswahl of felder) {
    auswahl.onchange=()=>{
      const a=aufgaben.find(a=>a.id===auswahl.dataset.aufgabe)
      const gruppe=auswahl.closest('.planzeile')
      const naechste=auswahl.closest('.vorgang').nextElementSibling?.querySelector('[name=planrelease]')
      const key=gruppe.querySelector('[data-plan]').dataset.plan
      const version=planProjekt().releases.find(r=>r.id===auswahl.value)?.version
      a.release=auswahl.value
      sichern()
      zeichnen()
      const ziel=naechste && $('[data-aufgabe="'+naechste.dataset.aufgabe+'"]')
      const fokus=ziel || alle('[data-plan]').find(k=>k.dataset.plan===key)
      fokus?.focus({preventScroll:true})
      hinweis(kuerzel(a)+(version?' für '+version+' eingeplant.':' aus dem Release genommen.'))
    }
  }
}

function releaseDialog(kennung) {
  const p=planProjekt()
  if (!p || !darfPlanen(p) || $('#release-editor')) return
  const r=p.releases?.find(r=>r.id===kennung)
  if (kennung && !r) return
  const dialog=document.createElement('dialog')
  dialog.id='release-editor'
  dialog.setAttribute('aria-labelledby','release-titel')
  dialog.innerHTML=`<form>
    <div><h2 id="release-titel">${r?'Release bearbeiten':'Neues Release'}</h2><small>${text(p.titel)}</small></div>
    <div class="planfelder">
      <label>Version<input autofocus name="version" placeholder="v0.4" required maxlength="20" value="${text(r?.version||'')}"></label>
      <label>Status<select name="stand">${Object.entries(releaseStatus).map(([k,t])=>option(k,t,r?.status)).join('')}</select></label>
    </div>
    <label>Name<input name="titel" placeholder="Besser zusammenarbeiten" required maxlength="80" value="${text(r?.titel||'')}"></label>
    <label>Ziel (optional)<textarea name="ziel" rows="3" maxlength="500" placeholder="Was soll dieses Release ermöglichen?">${text(r?.ziel||'')}</textarea></label>
    <label>Zieltermin (optional)<input name="datum" type="date" max="9999-12-31" value="${text(r?.datum||'')}"></label>
    <p role="alert" hidden></p>
    <div class="aktionen"><button type="button" class="weiter">Abbrechen</button><button type="submit" class="primaer">${r?'Speichern':'Release erstellen'}</button></div>
  </form>`
  document.body.append(dialog)
  const form=dialog.querySelector('form')
  auswahlGestalten(form.querySelectorAll('select'))
  form.querySelector('button.weiter').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  form.onsubmit=e=>{
    e.preventDefault()
    const {version,titel,ziel,datum,stand}=Object.fromEntries(new FormData(form))
    const nummer='v'+version.trim().replace(/^v/i,'')
    function fehler(meldung,name) {
      const hilfe=form.querySelector('p')
      hilfe.textContent=meldung
      hilfe.hidden=false
      form.elements[name].focus()
    }
    if (!/^v\d{1,4}(?:\.\d{1,4}){1,3}$/.test(nummer)) return fehler('Gib eine Version wie v0.4 oder v0.4.1 ein.','version')
    if (!titel.trim()) return fehler('Gib dem Release einen Namen.','titel')
    if (p.releases?.some(e=>e.id!==r?.id && e.version===nummer)) return fehler('Diese Version gibt es in diesem Projekt schon.','version')
    if (!r && p.releases?.length>=100) return fehler('Dieses Projekt hat bereits 100 Releases.','version')
    if (!dialog.open || !darfPlanen(p)) return
    const neu={id:r?.id||neuId(),version:nummer,status:stand,titel:titel.trim(),ziel:ziel.trim(),datum}
    if (r) Object.assign(r,neu)
    else (p.releases??=[]).push(neu)
    offenePlaene.set(p.id+'/'+neu.id,true)
    sichern()
    dialog.close()
    zeichnen()
    $('#plan-'+neu.id)?.previousElementSibling.querySelector('button').focus()
  }
  dialog.showModal()
}
