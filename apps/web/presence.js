// Only real input or opening the window counts as activity. A visible
// but unused tab only fetches the list.
const presence=(()=>{
  // In the video, activity still counts, the member list stays in the workspace.
  const reportOnly=document.currentScript.hasAttribute('data-nur-melden')
  const singleAccount=Number(document.body.dataset.konto)
  let contacts=[],last=0,active=true,account,request,view,pointer='',delay,fixed=false
  function show() {
    const button=document.querySelector('#anwesend')
    if (!button) return
    if (singleAccount) {
      button.hidden=!contacts.length
      button.textContent=contacts.length+' online'
      button.title=contacts.length+' online in MITTE OS · Mitglieder anzeigen'
      button.setAttribute('aria-label',button.title)
      return
    }
    const visible=new Set(contacts)
    const people=data.konten.filter(p=>p.status==='aktiv' && visible.has(p.konto))
      .sort((a,b)=>a.name.localeCompare(b.name,'de'))
    button.hidden=!people.length
    const title=people.length+' online'
    button.setAttribute('aria-label',title+' · Mitglieder anzeigen')
    const avatars=people.slice(0,4).map(p=>memberImage(p.name,p.foto)).join('')+
      (people.length>4?'<span class="weitere">+'+(people.length-4)+'</span>':'')+
      `<span class="onlinetext" data-anzahl="${people.length}">Online</span>`
    if (button.vorlage!==avatars) button.innerHTML=button.vorlage=avatars
    button.setAttribute('aria-expanded',String(!!view))
    // With the mouse, hovering is enough, a click changes nothing. Keyboard and screen
    // readers trigger a click without a pointer, and tapping has no hover.
    button.onmousedown=e=>{ if (pointer==='mouse') e.preventDefault() }
    button.onclick=e=>{
      if (pointer==='mouse' && e.detail) return
      if (view) closeEntry()
      else {
        fixed=true
        openEntry(!e.detail || pointer==='')
      }
    }
    if (view) {
      if (people.length) list(people)
      else closeEntry()
    }
    if (people.length && location.pathname==='/os/mitglieder' && location.search==='?online=1') {
      history.replaceState(history.state,'',location.pathname)
      fixed=true
      openEntry()
    }
  }
  function list(people) {
    const ul=view.querySelector('ul')
    const html=people.map(p=>`<li><a href="/os/mitglieder/${p.konto}">${memberImage(p.name,p.foto)}${text(p.name)}</a>
      ${p.konto===account?'<small>Du</small>':`<span class="zeile"><a href="/os/${text(shared.direkt(p.name))}" class="symbol" aria-label="Nachricht an ${text(p.name)}" title="Nachricht schreiben">${icon('post',18)}</a>${calls.taste(p.konto,p.name,true)}</span>`}</li>`).join('')
    if (ul.vorlage===html) return
    const name=el=>el.getAttribute('href')??el.dataset.wert
    const focus=ul.contains(document.activeElement)?name(document.activeElement):null
    ul.innerHTML=ul.vorlage=html
    if (focus) Array.from(ul.querySelectorAll('a,button')).find(el=>name(el)===focus)?.focus({preventScroll:true})
  }
  function align() {
    const place=document.querySelector('#anwesend')?.getBoundingClientRect()
    if (!view || !place?.width) return
    view.style.top=place.bottom+6+'px'
    view.style.right=Math.max(12,Math.min(innerWidth-place.right,innerWidth-view.offsetWidth-12))+'px'
  }
  // The list lies outside the header because the header is rebuilt on every sync.
  function openEntry(withFocus=false) {
    clearTimeout(delay)
    delay=undefined
    if (view) return
    view=document.createElement('div')
    view.className='onlinefenster'
    view.popover='manual'
    view.setAttribute('role','dialog')
    view.setAttribute('aria-labelledby','onlinetitel')
    view.innerHTML=`<h2 id="onlinetitel">Gerade online</h2><ul></ul>`
    view.onclick=e=>{ if (e.target.closest('a,[data-aktion]')) closeEntry() }
    view.onfocusout=e=>{ if (e.relatedTarget && !e.relatedTarget.closest('.onlinefenster,#anwesend')) closeEntry() }
    document.body.append(view)
    show()
    if (!view) return
    view.showPopover()
    align()
    if (withFocus) view.querySelector('a').focus()
  }
  function closeEntry() {
    clearTimeout(delay)
    delay=undefined
    if (!view) return
    fixed=false
    const old=view,back=old.contains(document.activeElement)
    view=null
    const button=document.querySelector('#anwesend')
    button?.setAttribute('aria-expanded','false')
    if (back) button?.focus()
    old.remove()
  }
  // Short pauses prevent flicker when passing by and on the way into the list.
  function hover(e) {
    if (e.pointerType!=='mouse' || fixed) return
    const inside=e.type==='pointerover' && e.target.closest?.('.onlinefenster,#anwesend')
    if (!!inside===!!view) {
      clearTimeout(delay)
      delay=undefined
    } else delay??=setTimeout(inside?openEntry:closeEntry,inside?100:250)
  }
  async function retrieve() {
    if (!account || document.hidden || request) return
    if (reportOnly ? !active : !document.querySelector('#anwesend')) return
    const nr=account,report=active
    active=false
    last=Date.now()
    request=true
    try {
      const reply=await fetch('/api/anwesenheit',{method:report?'PUT':'GET',headers:{'X-Mitte-Profil':String(nr)}})
      if (reportOnly) return
      if (!reply.ok) throw new Error()
      const list=await reply.json()
      if ((singleAccount || profile().id)!==nr) return
      contacts=list
    } catch { contacts=[] }
    finally { request=false }
    show()
  }
  function refresh() {
    if (account!==profile().id) {
      closeEntry()
      account=profile().id
      contacts=[]
      active=true
      last=0
    }
    show()
    if (Date.now()-last>10000) void retrieve()
  }
  function report() {
    if (document.hidden) return
    active=true
    if (Date.now()-last>20000) void retrieve()
  }
  for (const kind of ['keydown','pointerdown','wheel','touchmove']) {
    document.addEventListener(kind,report,{passive:true,capture:true})
  }
  document.addEventListener('visibilitychange',report)
  setInterval(retrieve,20000)
  if (!singleAccount) {
    document.addEventListener('pointerover',hover)
    document.documentElement.addEventListener('pointerleave',hover)
    document.addEventListener('pointerdown',e=>{
      pointer=e.pointerType
      if (view && !e.target.closest('.onlinefenster,#anwesend')) closeEntry()
    },true)
    document.addEventListener('keydown',e=>{
      pointer=''
      if (e.key!=='Escape' || !view) return
      e.stopPropagation()
      closeEntry()
    },true)
    addEventListener('resize',align)
  }
  if (singleAccount && !reportOnly) {
    const link=document.createElement('a')
    link.id='anwesend'
    link.hidden=true
    link.href='/os/mitglieder?online=1'
    link.target='_blank'
    link.rel='noopener noreferrer'
    document.querySelector('header').append(link)
  }
  if (singleAccount) {
    account=singleAccount
    void retrieve()
  }
  return {aktualisieren: refresh}
})()
