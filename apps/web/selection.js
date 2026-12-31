// The select remains a form field. The browser handles opening, confirming, and canceling.
function selectionMotif(field, value) {
  switch (field.name || field.id) {
    case 'symbol': return icon(value,16,true)
    case 'art':
      if (field.closest('.bewerbungspost')) return icon(value==='frage'?'diskussion':value==='absage'?'schliessen':'post',16)
      return icon(value==='fehler'?'info':'plus',16)
    case 'status': return taskIcon(value)
    case 'stand': return stateIcon({geplant:4,entwicklung:0,pausiert:1,veroeffentlicht:3}[value])
    case 'release': return icon('verlauf',16)
    case 'phase': return stateIcon(Number(value))
    case 'prioritaet': return `<span class="prioritaet ${value}">${icon(value==='hoch'?'dringend':value,16)}</span>`
    case 'kontakt':
    case 'person': return value ? image(value) : icon('person',16)
    case 'team': return value ? teamImage(data.teams.find(t=>t.id===value),16) : icon('team',16)
    case 'filter':
    case 'planprojekt':
    case 'projekt':
      if (value==='allgemein' || (!value && field.closest('#fragen-editor'))) return icon('diskussion',16)
      if (!value && field.id==='filter') return icon('liste',16)
      return sign(findProject(value),16)
  }
  return ''
}

// In the open grid, arrow keys move focus in the respective direction.
function navigateIcon(e) {
  if (e.target.localName!=='option' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  const field=e.currentTarget
  const columns=Number(getComputedStyle(field).getPropertyValue('--spalten'))
  const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns}[e.key]
  if (!step) return
  e.preventDefault()
  const index=e.target.index
  const target=index+step
  if (Math.abs(step)===1 && Math.floor(index/columns)!==Math.floor(target/columns)) return
  field.options[target]?.focus()
}

function styleSelection(fields=all('#seite select')) {
  if (!CSS.supports('appearance','base-select')) return
  for (const field of fields) {
    const raster = field.matches('.symbolwahl')
    if (raster) field.addEventListener('keydown',navigateIcon)
    for (const entry of field.options) {
      const motif = selectionMotif(field,entry.value)
      if (raster) entry.title = entry.textContent
      entry.innerHTML = `<span class="auswahlmotiv" aria-hidden="true">${motif}</span><span class="auswahltext">${text(entry.textContent)}</span>${icon('haken',16)}`
    }
    field.insertAdjacentHTML('afterbegin',`<button type="button"><selectedcontent></selectedcontent>${icon('unten',14)}</button>`)
  }
}

// Recipients and members can also be found with "Muller" or "Mueller".
function searchForm(value) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ß','ss')
}
function searchWords(value) {
  const small=value.toLowerCase().normalize('NFC')
  const simple=searchForm(small)
  const alternative=searchForm(small.replaceAll('ä','ae').replaceAll('ö','oe').replaceAll('ü','ue'))
  return (simple===alternative?simple:simple+' '+alternative).split(/[\s-]+/)
}

// Prepare once per form. While typing, equally good matches keep alphabetical order.
function nameSearch(names,messages,me) {
  const order=new Intl.Collator('de',{sensitivity:'base',numeric:true})
  const last=new Map()
  for (const m of messages) {
    if (Array.isArray(m.an) || (m.von!==me && m.an!==me)) continue
    const name=m.von===me?m.an:m.von
    last.set(name,Math.max(last.get(name)||0,m.zeit))
  }
  const people=names.sort(order.compare).map(name=>({name,klein:name.toLowerCase(),woerter:searchWords(name)}))
  const contacts=people.filter(p=>last.has(p.name)).sort((a,b)=>last.get(b.name)-last.get(a.name))
  return (input,selection)=>{
    const value=input.trim().toLowerCase()
    if (!value) {
      const last=contacts.filter(p=>!selection.has(p.name)).slice(0,3)
      const further=people.filter(p=>!selection.has(p.name) && !last.includes(p))
      return {treffer:last.concat(further),anzahl:last.length}
    }
    const parts=searchForm(value).split(/[\s-]+/).filter(Boolean)
    if (!parts.length) return {treffer:[],anzahl:0}
    const exact=[],word=[],start=[],part=[]
    for (const p of people) {
      if (selection.has(p.name)) continue
      if (p.klein===value) exact.push(p)
      else if (parts.every(t=>p.woerter.includes(t))) word.push(p)
      else if (parts.every(t=>p.woerter.some(w=>w.startsWith(t)))) start.push(p)
      else if (parts.every(t=>p.woerter.some(w=>w.includes(t)))) part.push(p)
    }
    return {treffer:exact.concat(word,start,part),anzahl:0}
  }
}

function connectReceiver(field,selection,choose,remember) {
  const list=document.getElementById('empfangsliste')
  const me=profile().name
  const search=nameSearch(teamNames(true).filter(n=>n!==me),data.nachrichten,me)
  let match,count,loaded,index,end
  function closeEntry() {
    end?.abort()
    end=null
    list.hidden=true
    if (list.isConnected) list.hidePopover?.()
    field.setAttribute('aria-expanded','false')
    field.removeAttribute('aria-activedescendant')
  }
  function align() {
    const {left,top,bottom}=field.getBoundingClientRect()
    alignSuggestions(list,{links:left,oben:top,unten:bottom})
  }
  // Large directories can also be browsed without a search term.
  function more() {
    let html=''
    for (const {name} of match.slice(loaded,loaded+12)) {
      if (count && (!loaded || loaded===count)) {
        html+='<div class="verweisgruppe" role="presentation">'+(loaded?'Mitglieder':'Letzte Kontakte')+'</div>'
      }
      html+='<div role="option" aria-selected="false" id="empfang-'+loaded+'" data-index="'+loaded+
        '" aria-posinset="'+(loaded+1)+'" aria-setsize="'+match.length+'">'+image(name)+'<strong>'+text(name)+'</strong>'+botMark(name)+'</div>'
      loaded++
    }
    list.insertAdjacentHTML('beforeend',html)
  }
  function mark(i,scrollen=true) {
    list.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false')
    if (i>=loaded) more()
    index=i
    const active=list.querySelector('#empfang-'+i)
    active.setAttribute('aria-selected','true')
    field.setAttribute('aria-activedescendant',active.id)
    if (scrollen) active.scrollIntoView({block:'nearest'})
  }
  function show() {
    if (!end) {
      end=new AbortController()
      const {signal}=end
      window.addEventListener('scroll',e=>{if (e.target!==list) align()},{capture:true,signal})
      for (const kind of ['resize','scroll']) window.visualViewport?.addEventListener(kind,align,{signal})
      list.hidden=false
      list.showPopover?.()
      field.setAttribute('aria-expanded','true')
    }
    ;({treffer: match,anzahl: count}=search(field.value,selection))
    loaded=0
    index=-1
    field.removeAttribute('aria-activedescendant')
    list.replaceChildren()
    if (match.length) more()
    else list.innerHTML='<div class="verweisgruppe" role="status">Keine passenden Mitglieder gefunden.</div>'
    list.scrollTop=0
    align()
    if (field.value.trim() && match.length) mark(0)
  }
  function select(i) {
    if (list.hidden || !match[i]) return
    closeEntry()
    field.value=''
    choose(match[i].name)
  }
  field.oninput=field.onfocus=show
  field.onclick=()=>{if (list.hidden) show()}
  field.onblur=closeEntry
  field.onkeydown=e=>{
    if (e.isComposing || !['ArrowUp','ArrowDown','Enter','Escape'].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.key==='Escape') {
      field.value=''
      closeEntry()
      remember()
      return
    }
    if (e.key==='Enter') return select(index)
    if (list.hidden) show()
    if (match.length) mark(Math.max(0,Math.min(index+(e.key==='ArrowDown'?1:-1),match.length-1)))
  }
  list.onscroll=()=>{
    if (loaded<match.length && list.scrollHeight-list.scrollTop-list.clientHeight<80) more()
  }
  list.onmousedown=e=>e.preventDefault()
  list.onpointermove=e=>{
    const option=e.target.closest('[role=option]')
    if (e.pointerType==='mouse' && option && Number(option.dataset.index)!==index) mark(Number(option.dataset.index),false)
  }
  list.onclick=e=>{
    const option=e.target.closest('[role=option]')
    if (option) select(Number(option.dataset.index))
  }
  return closeEntry
}
