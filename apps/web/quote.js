// The selected wording stays in the post as Markdown. The link points to
// the current revision of the source, even if it is corrected later.
const quote=(()=>{
  let selection,button
  function closeEntry() {
    button?.remove()
    button=selection=null
  }
  function adopt() {
    const field=document.querySelector('#beitrag textarea')
    if (!field || !selection || selection.id!==id || isCompleted(question)) return closeEntry()
    const {nummer: number,person,wortlaut: wording}=selection
    const source='/os/frage/'+id+(number?'?kommentar='+number:'')
    const name=person.replace(/[\[\]\\]/g,'\\$&')
    // Do not create formatting, links or new media from the copied wording.
    const quote=wording.replace(/[\\*`_~\[\]<>#|]/g,'\\$&').replace(/\n/g,'\n> ')
    const block='> ['+name+']('+source+')\n> '+quote+'\n\n'
    closeEntry()
    if (field.hidden) document.querySelector('#beitrag [data-format=vorschau]').click()
    if (block.length+field.value.length>100000) return notice('Bitte wähle eine kürzere Textstelle.')
    const position=field.selectionEnd
    field.setRangeText(block,0,0,'start')
    field.setSelectionRange(position+block.length,position+block.length)
    field.dispatchEvent(new Event('input',{bubbles:true}))
    field.editor.fokus()
    field.closest('form').scrollIntoView({block:'nearest'})
  }
  function offer() {
    if (button && document.activeElement===button) return
    const s=getSelection()
    if (page!=='frage' || !question || !document.querySelector('#beitrag') || s.isCollapsed || !s.rangeCount) return closeEntry()
    const area=s.getRangeAt(0)
    const node=area.commonAncestorContainer
    const section=(node.nodeType===1?node:node.parentElement)?.closest('#seite>.lesefassung,.beitragszeile>.wortlaut>.lesefassung')
    if (!section || section.closest('form')) return closeEntry()
    const wording=s.toString().trim()
    if (!wording) return closeEntry()
    const line=section.closest('.beitragszeile')
    const number=line?Number(line.dataset.leseziel.slice(8))+1:0
    const person=number?question.beitraege[number-1]?.person:question.person
    if (!person) return closeEntry()
    selection={id,nummer: number,person,wortlaut: wording}
    if (!button) {
      button=document.createElement('button')
      button.type='button'
      button.className='primaer zitieren'
      button.textContent='Zitieren'
      button.setAttribute('aria-keyshortcuts','Alt+Q')
      button.onpointerdown=e=>e.preventDefault()
      button.onclick=adopt
      document.body.append(button)
    }
    const place=area.getBoundingClientRect()
    button.style.left=Math.max(8,Math.min(innerWidth-button.offsetWidth-8,place.left+(place.width-button.offsetWidth)/2))+'px'
    button.style.top=Math.max(8,Math.min(innerHeight-button.offsetHeight-8,place.top>56?place.top-button.offsetHeight-8:place.bottom+8))+'px'
  }
  document.addEventListener('selectionchange',offer)
  document.addEventListener('keydown',e=>{
    if (!button || e.isComposing) return
    if (e.key==='Escape') closeEntry()
    else if (e.key==='Tab' && document.activeElement!==button) {
      e.preventDefault()
      button.focus({preventScroll:true})
    } else if (e.altKey && e.code==='KeyQ') {
      e.preventDefault()
      adopt()
    }
  })
  document.addEventListener('scroll',closeEntry,true)
  window.addEventListener('resize',closeEntry)
  return {schliessen: closeEntry}
})()
