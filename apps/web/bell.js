// The bell shows the unread topics from the inbox on every page. Direct and group
// messages keep their own counter in the sidebar.
const bell=(()=>{
  const limit=6
  // Toggle and menu persist when the header is redrawn.
  const toggle=document.createElement('button')
  toggle.type='button'
  toggle.id='glocke'
  toggle.className='symbol'
  toggle.setAttribute('popovertarget','glockenmenue')
  toggle.setAttribute('aria-haspopup','dialog')
  toggle.setAttribute('aria-expanded','false')
  toggle.innerHTML=icon('glocke')+'<span class="glockenzahl" aria-hidden="true" hidden></span>'
  const number=toggle.lastChild
  const menu=document.createElement('div')
  menu.id='glockenmenue'
  menu.tabIndex=-1
  menu.autofocus=true
  menu.setAttribute('popover','auto')
  menu.setAttribute('role','dialog')
  menu.setAttribute('aria-label','Posteingang')
  document.body.append(menu)
  let template='', isOpen=false

  function content(topics) {
    const list=[...topics].slice(0,limit)
    return `<div class="verteilt"><h2>Posteingang</h2>
        ${topics.size?buttonElement('post-lesen','Alle als gelesen markieren','','weiter'):''}</div>
      ${list.length?`<div class="liste">${list.map(e=>inboxLine(e,'glocke-')).join('')}</div>`:
        '<p class="leer">Keine ungelesenen Hinweise.</p>'}
      <div class="verteilt glockenfuss">
        ${topics.size>limit?buttonElement('post-alle','Alle '+topics.size+' ansehen','','weiter'):''}
        <a class="weiter" href="/os/konto/benachrichtigungen">Benachrichtigungen einstellen</a></div>`
  }
  function draw(topics) {
    const html=content(topics)
    if (html===template) return
    const active=menu.contains(document.activeElement)?document.activeElement:null
    const target=active?.getAttribute('href'), action=active?.dataset.aktion
    menu.innerHTML=template=html
    // New notices must not interrupt keyboard operation in the open menu.
    if (active && active!==menu) {
      const fresh=[...menu.querySelectorAll('a,button')].find(e=>target?e.getAttribute('href')===target:e.dataset.aktion===action)
      ;(fresh||menu).focus({preventScroll:true})
    }
  }
  menu.addEventListener('beforetoggle',e=>{
    isOpen=e.newState==='open'
    toggle.setAttribute('aria-expanded',String(isOpen))
    if (isOpen) draw(inboxTopics())
  })
  menu.addEventListener('toggle',()=>{
    // When closed, nothing remains that would duplicate IDs or jump targets of the home page.
    if (!isOpen) menu.innerHTML=template=''
  })

  function refresh(focus) {
    const topics=inboxTopics()
    const count=topics.size
    number.textContent=count>9?'9+':String(count)
    number.hidden=!count
    const title=count?`Posteingang · ${count} ${count===1?'ungelesenes Thema':'ungelesene Themen'}`:'Posteingang'
    toggle.title=title
    toggle.setAttribute('aria-label',title)
    $('header .oben').append(toggle)
    if (focus) toggle.focus({preventScroll:true})
    if (isOpen) draw(topics)
  }
  function closeEntry() {
    if (isOpen) menu.hidePopover()
  }
  return {aktualisieren: refresh,schliessen: closeEntry,focused:()=>document.activeElement===toggle}
})()
