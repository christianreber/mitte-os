// The same menu behavior for @ references and the recipient
// search.
function alignSuggestions(list,place) {
  // On the phone, the keyboard only shrinks the visible area.
  const view = window.visualViewport || {offsetLeft:0,offsetTop:0,width:innerWidth,height:innerHeight}
  const distance = 6, edge = 8
  const below = view.offsetTop+view.height-edge-place.unten-distance
  const above = place.oben-distance-view.offsetTop-edge
  list.style.maxHeight = ''
  list.style.maxWidth = view.width-2*edge+'px'
  const height = list.offsetHeight
  const toBottom = below>=height || below>=above
  const space = Math.max(0,Math.min(height,toBottom ? below : above))
  list.style.maxHeight = space+'px'
  list.style.top = (toBottom ? place.unten+distance : place.oben-distance-space)+'px'
  list.style.left = Math.max(view.offsetLeft+edge,Math.min(place.links,view.offsetLeft+view.width-edge-list.offsetWidth))+'px'
}

// References to members and pages are stored in the text as Markdown links, for example [@Kim](/os/mitglieder/1). The @ at the
// start of the link text marks them. The ID in the address counts, the current name or title is shown.
const references = (() => {
  const pageKinds = {
    wissen:{liste:()=>data.dokumente, titel:a=>a.fassungen.at(-1).titel, symbol:()=>'buch', art:()=>'Dokumentation'},
    projekt:{liste:()=>projects, titel:p=>p.titel, symbol:p=>projectMotif(p), art:()=>'Projekt'},
    aufgabe:{liste:()=>tasks, titel:a=>a.titel, symbol:()=>'aufgaben', art:a=>shortcut(a)},
    frage:{liste:()=>questions, titel:f=>f.titel, symbol:()=>'diskussion', art:f=>isCompleted(f)?'Abgeschlossen':'Offene Frage'},
    entscheidung:{liste:()=>questions.filter(f=>resolution(f)), titel:f=>f.titel, symbol:()=>'entscheidung', art:()=>'Entscheidung'},
    feedback:{liste:()=>data.feedback||[], titel:t=>t.titel, symbol:()=>'chat', art:()=>'Feedback'},
    teams:{liste:()=>data.teams, titel:t=>t.name, symbol:()=>'teams', art:()=>'Team'}
  }

  // A deleted target keeps the title that is in the text.
  function display(address,linktext) {
    const [,kind,id] = /^\/os\/([a-z]+)\/([^/?#]+)$/.exec(address) || []
    if (kind==='mitglieder') {
      const account = data.konten.find(k => String(k.konto)===id)
      return {titel:account ? '@'+account.name : linktext}
    }
    if (!Object.hasOwn(pageKinds,kind)) return null
    const {liste: list,titel: title,symbol: icon} = pageKinds[kind]
    const entry = list().find(e => e.id===id)
    return entry ? {titel:title(entry), symbol:icon(entry)} : {titel:linktext.slice(1)}
  }

  function match(value) {
    const search = value.toLowerCase()
    const rank = title => {
      const name = title.toLowerCase()
      return name===search ? 0 : name.startsWith(search) ? 1 : name.includes(' '+search) ? 2 : 3
    }
    const selection = (list,count) => list.sort((a,b) => rank(a.titel)-rank(b.titel)).slice(0,count)
      .map(e => ({...e, titel:e.titel.replace(/\s+/g,' ')}))
    const members = data.konten.filter(k => k.status==='aktiv' && k.konto && (!k.bot || shared.botsPossible()) && k.name.toLowerCase().includes(search))
      .map(k => ({gruppe:'Mitglieder', ziel:'mitglieder/'+k.konto, titel:k.name, motiv:image(k.name), art:'', bot:!!k.bot}))
    const pages = Object.entries(pageKinds).flatMap(([area,{liste: list,titel: title,symbol: symbolIcon,art: kind}]) => list()
      // A decided question appears once, namely as a decision.
      .filter(e => (area!=='frage' || !resolution(e)) && (title(e).toLowerCase().includes(search) ||
        area==='aufgabe' && /\d/.test(search) && shortcut(e).toLowerCase().startsWith(search)))
      .map(e => ({gruppe:'Seiten', ziel:area+'/'+e.id, titel:title(e), motiv:icon(symbolIcon(e),16), art:kind(e)})))
    return [...selection(members,5), ...selection(pages,8)]
  }
  const asMarkdown = ({ziel: target,titel: title}) => `[@${title.replace(/[\\[\]*_`~<&]/g,'\\$&')}](/os/${target})`

  // Nothing that belongs to an email address, a link or a finished reference may precede the @.
  function input(field) {
    const end = field.selectionStart
    if (end!==field.selectionEnd) return null
    const finding = /(?:^|[^\p{L}\p{N}_.+%/[-])@((?:[^\s@][^\n@]{0,79})?)$/u.exec(field.value.slice(Math.max(0,end-100),end))
    return finding && {anfang:end-finding[1].length-1, ende: end, suche:finding[1]}
  }

  // Position of a character in the text field. An invisible mirror wraps lines at the same places.
  function place(field,index) {
    const surface=inputArea(field)
    if (surface!==field) {
      const frame=surface.getBoundingClientRect()
      const sign=field.editor.charPosition(index)
      // Even during a re-render, only use the visible writing area as the reference.
      const place=sign?.height && sign.bottom>frame.top && sign.top<frame.bottom?sign:frame
      return {oben:place.top,unten:place.bottom,links:place.left}
    }
    const style = getComputedStyle(field)
    const image = document.createElement('div')
    for (const name of ['font','letterSpacing','wordSpacing','lineHeight','tabSize','textIndent','padding','borderWidth','borderStyle']) {
      image.style[name] = style[name]
    }
    Object.assign(image.style,{position:'fixed',top:'0',left:'0',visibility:'hidden',boxSizing:'border-box',
      width:field.offsetWidth+'px',whiteSpace:'pre-wrap',overflowWrap:'break-word'})
    const marker = document.createElement('span')
    marker.textContent = field.value.slice(index).split(/\s/,1)[0] || '@'
    image.append(field.value.slice(0,index),marker)
    document.body.append(image)
    const sign = marker.getClientRects()[0]
    const outside = image.getBoundingClientRect()
    image.remove()
    const frame = field.getBoundingClientRect()
    const top = Math.min(Math.max(frame.top+sign.top-outside.top-field.scrollTop,frame.top),frame.bottom-sign.height)
    return {links:frame.left+sign.left-outside.left, oben: top, unten:top+sign.height}
  }

  // At most one search is open. When the page re-renders, the list disappears along with its text field.
  let search = null
  const inputArea=field=>field.editor && !field.editor.ansicht.hidden?field.editor.ansicht:field
  function closeEntry() {
    if (!search) return
    const {feld: field,liste: list,ende: end} = search
    search = null
    end.abort()
    list.remove()
    for (const el of [field,field.editor?.ansicht]) {
      for (const name of ['aria-controls','aria-activedescendant','aria-autocomplete']) el?.removeAttribute(name)
    }
  }
  function align() {
    if (!search) return
    const {feld: field,liste: list,anfang: start} = search
    if (!field.isConnected) return closeEntry()
    alignSuggestions(list,place(field,start))
  }
  function mark(index) {
    const {feld: field,liste: list,eintraege: entries} = search
    search.marke = (index+entries.length)%entries.length
    list.querySelector('[aria-selected="true"]')?.setAttribute('aria-selected','false')
    const entry = $('#verweis-'+search.marke)
    entry.setAttribute('aria-selected','true')
    inputArea(field).setAttribute('aria-activedescendant',entry.id)
    entry.scrollIntoView({block:'nearest'})
  }
  function adopt(index) {
    const {feld: field,einfuegen: insert,anfang: start,position,eintraege: entries} = search
    closeEntry()
    // Otherwise an open text composition on the phone would insert the search text again.
    if (field.dataset.eingabe) inputArea(field).blur()
    field.setSelectionRange(start,position)
    const distance = /^[\s.,;:!?)]/.test(field.value.slice(position)) ? '' : ' '
    insert(asMarkdown(entries[index])+distance)
  }
  function openEntry(field,insert,target) {
    const finding = input(field)
    if (finding?.anfang!==Number(field.dataset.verworfen)) delete field.dataset.verworfen
    const entries = finding && !field.dataset.verworfen ? match(finding.suche) : []
    if (!entries.length) return closeEntry()
    if (search?.feld!==field) {
      closeEntry()
      const list = document.createElement('div')
      list.id = 'verweissuche'
      list.setAttribute('role','listbox')
      list.setAttribute('aria-label','Mitglieder und Seiten')
      list.setAttribute('popover','manual')
      field.closest('.schreibfeld').append(list)
      list.showPopover?.()
      // Focus stays in the text field, even when someone clicks or taps an entry.
      list.onmousedown = e => e.preventDefault()
      list.onpointermove = e => {
        const number = e.target.closest('[role=option]')?.dataset.nummer
        if (number && e.pointerType==='mouse' && Number(number)!==search.marke) mark(Number(number))
      }
      list.onclick = e => {
        const entry = e.target.closest('[role=option]')
        if (entry) adopt(Number(entry.dataset.nummer))
      }
      const end = new AbortController()
      const {signal} = end
      window.addEventListener('scroll',e => { if (e.target!==list) align() },{capture:true,signal})
      for (const event of ['resize','scroll']) window.visualViewport?.addEventListener(event,align,{signal})
      search = {feld: field,einfuegen: insert,liste: list,ende: end}
      inputArea(field).setAttribute('aria-autocomplete','list')
      inputArea(field).setAttribute('aria-controls',list.id)
    }
    Object.assign(search,{anfang:finding.anfang, position:finding.ende, eintraege: entries})
    const numbers = new Map(entries.map((e,i) => [e,i]))
    search.liste.innerHTML = Object.entries(Object.groupBy(entries,e => e.gruppe)).map(([group,list]) =>
      `<div role="group" aria-label="${group}"><div class="verweisgruppe" aria-hidden="true">${group}</div>${list.map(e =>
        `<div role="option" id="verweis-${numbers.get(e)}" data-nummer="${numbers.get(e)}" aria-selected="false">
          <span class="verweismotiv" aria-hidden="true">${e.motiv}</span><span class="verweistitel">${text(e.titel)}</span>${e.bot?botBadge:''}${e.art?`<small>${text(e.art)}</small>`:''}
        </div>`).join('')}</div>`).join('')
    align()
    mark(Math.max(0,entries.findIndex(e => e.ziel===target)))
  }

  function connect(field,insert,view) {
    for (const target of [field,view].filter(Boolean)) {
      target.addEventListener('compositionstart',() => field.dataset.eingabe='offen')
      target.addEventListener('compositionend',() => delete field.dataset.eingabe)
      // Phones report almost every letter as an ongoing text composition. That is why isComposing counts
      // here too.
      target.addEventListener('input',e => { if (e.isTrusted) openEntry(field,insert) })
      target.addEventListener('verweissuche',e => openEntry(field,insert,e.detail))
      target.addEventListener('blur',closeEntry)
      target.addEventListener('click',() => { if (search) openEntry(field,insert) })
      target.addEventListener('keyup',e => {
        if (search && ['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) openEntry(field,insert)
      })
      target.addEventListener('keydown',e => {
        if (search?.feld!==field || e.isComposing) return
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) {
          if (e.key==='Enter') closeEntry()
          return
        }
        const step = {ArrowDown:1,ArrowUp:-1}[e.key]
        if (!step && !['Enter','Tab','Escape'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        if (step) mark(search.marke+step)
        else if (e.key==='Escape') {
          // After Escape, the search stays closed for this @.
          field.dataset.verworfen = search.anfang
          closeEntry()
        } else adopt(search.marke)
      })
    }
  }
  // New data re-renders the page. An open search then continues at the same place.
  const isOpen = () => search && search.eintraege[search.marke].ziel
  const resume = (field,target) => field?.dispatchEvent(new CustomEvent('verweissuche',{detail:target}))
  return {display,treffer: match,eingabe: input,asMarkdown,verbinden: connect,offen: isOpen,resume}
})()
