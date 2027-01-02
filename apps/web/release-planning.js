// Releases belong to the project. References from tasks stay valid after a rename.
const releaseStatus={geplant:'Geplant',entwicklung:'In Entwicklung',pausiert:'Pausiert',veroeffentlicht:'Veröffentlicht'}
const openPlans=new Map()
const mayPlan=p=>profile().verwaltung || p.person===profile().name
const planProject=()=>findProject(tabBar) || projects.find(p=>p.titel.toUpperCase()==='MITTE OS') ||
  projects.find(p=>p.releases?.length) || sortedProjects()[0]

function versions(p) {
  return [...(p?.releases||[])].sort((a,b)=>a.version.localeCompare(b.version,'de',{numeric:true}))
}
function releaseMarker(a) {
  const r=findProject(a.projekt)?.releases?.find(r=>r.id===a.release)
  return r?`<span class="versionsmarke" title="${text(r.titel)}">${text(r.version)}</span>`:''
}
function releaseField(project,value) {
  const list=versions(findProject(project))
  return `<select name="release" aria-label="Release" ${list.length?'':'disabled'}
    title="${!project?'Wähle zuerst ein Projekt.':!list.length?'Für dieses Projekt gibt es noch keine Releases.':'Release auswählen'}">
    ${option('','Ohne Release',value)}
    ${list.map(r=>option(r.id,r.version+' · '+r.titel,value)).join('')}
  </select>`
}

function releaseChange(a,list) {
  const empty=a.release?'Ohne Release':'Einplanen'
  return `<select name="planrelease" data-aufgabe="${a.id}" aria-label="Release für ${shortcut(a)}">
    ${option('',empty,a.release||'')}
    ${list.map(r=>option(r.id,r.version,a.release)).join('')}
  </select>`
}
function releaseLine(p,r,list) {
  const done=list.filter(a=>a.fertig).length
  const key=p.id+'/'+(r?.id||'ohne')
  const isOpen=openPlans.get(key)??false
  const target='aufgabe/neu/'+p.id+'?aus=aufgaben/roadmap/'+p.id+(r?'&amp;release='+r.id:'')
  const date=r?.datum?new Date(r.datum+'T12:00:00').toLocaleDateString('de-DE',{day:'numeric',month:'short',year:'numeric'}):''
  const state=r?`<span class="releasestand ${r.status}">${releaseStatus[r.status]}</span>`:''
  return `<section class="planzeile">
    <div class="plankopf">
      <button type="button" class="planinhalt" data-plan="${key}" aria-expanded="${isOpen}" aria-controls="plan-${r?.id||'ohne'}">
        ${icon('rechts',15)}
        <span class="planziel">
          <span class="plantitel"><strong>${r?text(r.version)+' · '+text(r.titel):'Ohne Release'}</strong>${state}</span>
          ${r?.ziel?`<span class="plantext">${text(r.ziel)}</span>`:''}
          ${date?`<span class="plantext">Zieltermin · ${date}</span>`:''}
        </span>
        ${r?`<span class="planfortschritt"><progress aria-hidden="true" value="${done}" max="${list.length||1}"></progress>
          <span>${list.length?done+' von '+list.length+' erledigt':'Keine Aufgaben'}</span></span>`:
          `<span class="plantext">${list.length===1?'1 offene Aufgabe':list.length+' offene Aufgaben'}</span>`}
      </button>
      ${r?toastRegion.flag('projekte',p.id,p.person,-(p.releases.findIndex(x=>x.id===r.id)+1)):''}
      ${r && mayPlan(p)?button('release','stift',text(r.version)+' bearbeiten',r.id):''}
    </div>
    <div class="planaufgaben" id="plan-${r?.id||'ohne'}" ${isOpen?'':'hidden'}>
      ${isOpen && list.length?taskList(list,versions(p)):''}
      <a class="weiter" href="/os/${target}">${icon('plus',15)} ${r?'Aufgabe für '+text(r.version)+' erstellen':'Aufgabe erstellen'}</a>
    </div>
  </section>`
}

function planGroups(p,plan) {
  const groups=new Map(plan.map(r=>[r.id,[]]))
  const free=[]
  for (const a of tasks) {
    if (a.projekt!==p.id || a.status==='abgelehnt') continue
    if (groups.has(a.release)) groups.get(a.release).push(a)
    else if (!a.fertig) free.push(a)
  }
  groups.set('ohne',free)
  return groups
}

function roadmap() {
  const p=planProject()
  if (!p) return '<p class="leer">Lege zuerst ein <a class="textlink" href="/os/projekt/neu">Projekt</a> für deine Roadmap an.</p>'
  const plan=versions(p)
  const groups=planGroups(p,plan)
  return `<div class="verteilt planwerkzeuge">
      ${property('planprojekt','Projekt für die Roadmap',projectOptions(p.id))}
      ${mayPlan(p)?buttonElement('release',icon('plus',15)+' Neues Release'):''}
    </div>
    ${plan.length?'':'<p class="leer">Für dieses Projekt sind noch keine Releases geplant. Die Projektleitung und die Verwaltung können Releases anlegen.</p>'}
    <div class="planliste">
      ${plan.map(r=>releaseLine(p,r,groups.get(r.id))).join('')}
      ${releaseLine(p,null,groups.get('ohne'))}
    </div>`
}
function connectRoadmap() {
  const field=$('[name=planprojekt]')
  if (!field) return
  field.onchange=()=>navigate('aufgaben/roadmap/'+field.value)
  connectPlanSelection(all('[name=planrelease]'))
  const p=planProject()
  const plan=versions(p)
  let groups
  for (const button of all('[data-plan]')) {
    button.onclick=()=>{
      // Keep the header along with focus and reading place. Only reload the tasks.
      const list=document.getElementById(button.getAttribute('aria-controls'))
      const isOpen=list.hidden
      if (isOpen && !list.querySelector('.vorgaenge')) {
        groups??=planGroups(p,plan)
        const entries=groups.get(button.dataset.plan.split('/')[1])
        if (entries.length) {
          list.insertAdjacentHTML('afterbegin',taskList(entries,plan))
          const fields=list.querySelectorAll('[name=planrelease]')
          styleSelection(fields)
          connectPlanSelection(fields)
        }
      }
      openPlans.set(button.dataset.plan,isOpen)
      button.setAttribute('aria-expanded',String(isOpen))
      list.hidden=!isOpen
    }
  }
}

function connectPlanSelection(fields) {
  for (const selection of fields) {
    selection.onchange=()=>{
      const a=tasks.find(a=>a.id===selection.dataset.aufgabe)
      const group=selection.closest('.planzeile')
      const next=selection.closest('.vorgang').nextElementSibling?.querySelector('[name=planrelease]')
      const key=group.querySelector('[data-plan]').dataset.plan
      const version=planProject().releases.find(r=>r.id===selection.value)?.version
      a.release=selection.value
      backUp()
      draw()
      const target=next && $('[data-aufgabe="'+next.dataset.aufgabe+'"]')
      const focus=target || all('[data-plan]').find(k=>k.dataset.plan===key)
      focus?.focus({preventScroll:true})
      notice(shortcut(a)+(version?' für '+version+' eingeplant.':' aus dem Release genommen.'))
    }
  }
}

function releaseDialog(identifier) {
  const p=planProject()
  if (!p || !mayPlan(p) || $('#release-editor')) return
  const r=p.releases?.find(r=>r.id===identifier)
  if (identifier && !r) return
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
  styleSelection(form.querySelectorAll('select'))
  form.querySelector('button.weiter').onclick=()=>dialog.close()
  dialog.onclose=()=>dialog.remove()
  form.onsubmit=e=>{
    e.preventDefault()
    const {version,titel: title,ziel: target,datum: date,stand: state}=Object.fromEntries(new FormData(form))
    const number='v'+version.trim().replace(/^v/i,'')
    function error(statusMessage,name) {
      const help=form.querySelector('p')
      help.textContent=statusMessage
      help.hidden=false
      form.elements[name].focus()
    }
    if (!/^v\d{1,4}(?:\.\d{1,4}){1,3}$/.test(number)) return error('Gib eine Version wie v0.4 oder v0.4.1 ein.','version')
    if (!title.trim()) return error('Gib dem Release einen Namen.','titel')
    if (p.releases?.some(e=>e.id!==r?.id && e.version===number)) return error('Diese Version gibt es in diesem Projekt schon.','version')
    if (!r && p.releases?.length>=100) return error('Dieses Projekt hat bereits 100 Releases.','version')
    if (!dialog.open || !mayPlan(p)) return
    const fresh={id:r?.id||newId(),version:number,status:state,titel:title.trim(),ziel:target.trim(),datum: date}
    if (r) Object.assign(r,fresh)
    else (p.releases??=[]).push(fresh)
    openPlans.set(p.id+'/'+fresh.id,true)
    backUp()
    dialog.close()
    draw()
    $('#plan-'+fresh.id)?.previousElementSibling.querySelector('button').focus()
  }
  dialog.showModal()
}
