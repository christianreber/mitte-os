// Shared writing surface for articles, tasks, and
// conversations.
const posts = (() => {
  // https://www.npmjs.com/package/markdown-it/v/15.0.3, license in
  // markdown-it/LICENSE.
  const markdown = markdownit({html:false, breaks:true, linkify:true})
  // Markdown tables get CSS classes instead of inline styles.
  const alignment = {'text-align:left':'links','text-align:center':'mittig','text-align:right':'rechts'}
  markdown.renderer.rules.th_open = markdown.renderer.rules.td_open = (parts, i, options, environment, renderer) => {
    const cell = parts[i]
    const style = cell.attrIndex('style')
    if (style>=0) cell.attrs[style] = ['class','zelle-'+alignment[cell.attrGet('style')]]
    return renderer.renderToken(parts, i, options)
  }
  // Also detect domains without a protocol. An explicitly set http:// is preserved.
  const links = markdown.linkify
  links.set({fuzzyLink:true})
  links.tlds(['app','berlin','cloud','dev','digital','network','online','social','tech','tools','xyz'],true)
  const normalize = links.normalize.bind(links)
  links.normalize = match => {
    if (!match.schema) match.url='https://'+match.url
    else normalize(match)
  }
  const imageAddress = new RegExp('^('+fileTypes.namen+'):([a-f0-9]{16})$')
  const {verweis: reference}=fileTypes
  const allowed = /^(https?:\/\/|mailto:|\/os\/|#)/i
  markdown.validateLink = url => allowed.test(url) || imageAddress.test(url)
  markdown.renderer.rules.image = (parts, i, options, environment) => {
    const url = parts[i].attrGet('src')
    const title = text(parts[i].content || 'Bild')
    const local = imageAddress.exec(url)
    // An attached file must not embed further attachments.
    if (local && environment?.ausDatei) return title
    // Load external images only when someone explicitly opens the link.
    if (!local) return `<a href="${text(url)}" rel="noreferrer">${title}</a>`
    const [,kind,id] = local
    if (fileTypes.arten[kind].dokument) return documentPreview.block(kind,id,parts[i].content)
    if (kind==='video') return `<video controls playsinline preload="metadata" data-bild="${id}" aria-label="${title}"></video>`
    return `<img data-bild="${id}" alt="${title}" decoding="async" loading="lazy">`
  }
  // References with @ show the current name or title. Other links keep their text.
  markdown.core.ruler.push('verweise', ({tokens}) => {
    for (const {children} of tokens) children?.forEach((part, i) => {
      const linktext = children[i+1]?.content
      if (part.type!=='link_open' || !linktext?.startsWith('@')) return
      const target = references.display(part.attrGet('href'), linktext)
      if (!target) return
      const end = children.findIndex((t, n) => n>i && t.type==='link_close')
      children[i+1].content = target.titel
      children.splice(i+2, end-i-2)
      part.attrSet('class', 'seitenverweis')
      part.meta = target.symbol
    })
  })
  markdown.renderer.rules.link_open = (parts, i, options, environment, renderer) =>
    renderer.renderToken(parts, i, options)+(parts[i].meta ? icon(parts[i].meta, 16) : '')
  function read(content='') {
    return `<div class="lesefassung">${markdown.render(content)}</div>`
  }
  // Project goals and rationales used to be stored as plain text. A standalone
  // link definition would disappear completely in Markdown.
  function description(content='') {
    const html=markdown.render(content)
    return `<div class="lesefassung">${html.trim()?html:'<p>'+withLinks(content)+'</p>'}</div>`
  }
  // Show metadata at the start of a file as a block. Otherwise it would turn into a
  // heading.
  function readFile(content) {
    const readable=content.replace(/^\uFEFF/,'').replace(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?=\r?\n|$)/,(_t,details)=>'~~~~yaml\n'+details+'\n~~~~')
    return `<div class="lesefassung">${markdown.render(readable,{ausDatei:true})}</div>`
  }
  // In plain text fields, link only the web addresses and show the remaining text unchanged.
  function withLinks(content='') {
    let html='', start=0
    for (const match of links.match(content) || []) {
      const target=markdown.normalizeLink(match.url)
      if (!/^https?:\/\//i.test(target) || !markdown.validateLink(target)) continue
      html+=text(content.slice(start,match.index))
      html+=`<a class="textlink" href="${text(target)}" rel="noreferrer">${text(match.raw)}</a>`
      start=match.lastIndex
    }
    return html+text(content.slice(start))
  }
  // Search hides images and videos. The name of a document always stays readable.
  function short(content='',placeholder) {
    return fileTypes.kurz(markdown,content,placeholder)
  }

  // Images from drafts stay in this tab's memory until submission. Saved
  // revisions refer to the same file in the history too.
  const provisional = new Map()
  // Serialized change packets also contain the target unchanged, while
  // quotation marks in the optional title may be escaped.
  function used(content,id) {
    const file=provisional.get(id)
    return !!file && content.includes(fileTypes.fromFormat(file.type)+':'+id)
  }
  function imagePackage(content) {
    return [...provisional].filter(([id])=>used(content,id)).map(([id,file])=>
      new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onerror=()=>reject(reader.error)
        reader.onload=()=>resolve({id,format:file.type,inhalt:reader.result.split(',')[1]})
        reader.readAsDataURL(file)
      }))
  }
  function confirm(images) {
    for (const {id} of images) provisional.delete(id)
  }
  // Take over only files from this draft. Foreign IDs must not overwrite
  // drafts already open or send along other attachments.
  async function loadDraft(reason,images,old='',form) {
    if (!Array.isArray(images) || images.length>20) throw new Error()
    const fresh=new Map()
    let size=0
    for (const [,,kind,id] of reason.matchAll(reference)) {
      if (old.includes(kind+':'+id)) continue
      if (fresh.get(id)?.art===kind) continue
      const b=images.find(b=>b.id===id)
      if (!b || fileTypes.fromFormat(b.format)!==kind || typeof b.inhalt!=='string') throw new Error()
      const raw=atob(b.inhalt)
      const bytes=new Uint8Array(raw.length)
      for (let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i)
      size+=bytes.length
      if (!bytes.length || bytes.length>fileTypes.atMost(kind) || size>25*1024*1024) throw new Error()
      const file=new Blob([bytes],{type:b.format})
      await fileTypes.pruefen(file)
      fresh.set(id,{id:newId().replaceAll('-','').slice(0,16),art: kind,datei: file})
    }
    if (!form.isConnected) throw new Error()
    for (const n of fresh.values()) {
      provisional.set(n.id,n.datei)
      form.entwurfsbilder.add(n)
    }
    return reason.replace(reference,(match,name,kind,id)=>{
      if (!fresh.has(id)) return match
      const start=match.indexOf(kind+':',name.length+2)+kind.length+1
      return match.slice(0,start)+fresh.get(id).id+match.slice(start+id.length)
    })
  }
  const addresses = new Map()
  function showImages() {
    for (const button of all('button[data-dokument]')) showImage(button)
    const images = all('[data-bild]')
    const visible = new Set(images.map(b => b.dataset.bild))
    for (const [id,address] of addresses) {
      if (!visible.has(id)) {
        URL.revokeObjectURL(address)
        addresses.delete(id)
      }
    }
    images.forEach(showImage)
  }
  function showImage(image) {
    if (image.dataset.dokument) return documentPreview.einrichten(image,provisional.get(image.dataset.dokument))
    if (image.hasAttribute('src')) return
    const id=image.dataset.bild
    const file=provisional.get(id)
    if (file && !addresses.has(id)) addresses.set(id,URL.createObjectURL(file))
    image.onerror=()=>{
      // The editor counts a media item as one character, even if the file is
      // missing.
      if (image.closest('.schreibmedium')) return image.classList.add('fehlt')
      if (image.tagName!=='VIDEO') return image.replaceWith(document.createTextNode(image.alt+' (Bild nicht verfügbar)'))
      if (!image.controls) return image.replaceWith(document.createTextNode('Video'))
      const link=document.createElement('a')
      link.href=image.src
      link.download='Video'
      link.textContent='Video herunterladen'
      image.replaceWith(link)
    }
    image.src=addresses.get(id) || '/api/bilder/'+id
  }
  function viewAttachment(button) {
    const source=button.querySelector('img')
    if (!source) return notice('Die Datei ist nicht verfügbar.')
    const dialog=document.createElement('dialog')
    dialog.className='medienvorschau'
    const title=source.alt || 'Bild'
    dialog.setAttribute('aria-label',title)
    dialog.innerHTML=`<div><span>${text(title)}</span><button type="button" aria-label="Vorschau schließen" autofocus>${icon('schliessen',20)}</button></div>`
    const medium=document.createElement('img')
    medium.alt=title
    medium.dataset.bild=button.dataset.ansehen
    dialog.append(medium)
    showImage(medium)
    dialog.querySelector('button').onclick=()=>dialog.close()
    dialog.onclick=e=>{if (e.target===dialog) dialog.close()}
    dialog.onclose=()=>dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
  }
  const tools = {
    fett:'Fett', kursiv:'Kursiv', link:'Link einfügen', liste:'Aufzählung', vorschau:'Markdown-Vorschau'
  }
  // The shared editor. With senden it sits compactly in one line, for example for comments.
  // All other pages use the same large version, lang gives articles more height.
  function editor({name='inhalt',bezeichnung: label,platzhalter: placeholder=label,wert: value='',pflicht: required=false,beschreibung: description='',lang: long=false,senden: send='',zeilen: lines=send?1:5}) {
    // The first line break is part of the HTML syntax. This preserves blank lines at the start of the
    // text.
    const input = `<textarea name="${name}" aria-label="${text(label)}" placeholder="${text(placeholder)}" ${description?`aria-describedby="${description}"`:''} rows="${lines}" ${required?'required':''}>\n${text(value)}</textarea>`
    const files = `<input type="file" accept="${fileTypes.auswahl}" aria-label="Dateien anhängen" multiple hidden>`
    const identifier = newId()
    const bar = 'formatierung-'+identifier, menu = 'hinzufuegen-'+identifier
    const plus = `<button type="button" class="anhangwahl" popovertarget="${menu}" title="Hinzufügen" aria-label="Hinzufügen">${icon('plus',16)}</button>`
    const attachmentMenu = `<div id="${menu}" class="anhangmenue" popover="auto">
      <button type="button" data-format="datei">${icon('seite',16)}<span>Datei anhängen<small>Bild, PDF, Video oder .md</small></span></button>
    </div>`
    const formatting = `<div id="${bar}" class="schreibleiste" role="group" aria-label="Mit Markdown formatieren" ${send?'hidden':''}>
        ${send?'':plus}
        ${Object.entries(tools).map(([name,title]) => `<button type="button" class="symbol" data-format="${name}" title="${title}" aria-label="${title}" ${name==='vorschau'?'aria-pressed="false"':''}>
          ${icon(name,16)}
          ${name==='vorschau'?'<span>Vorschau</span>':''}
        </button>`).join('')}
        <button type="button" data-format="markdown" aria-pressed="false" title="Markdown-Quelltext anzeigen" aria-label="Markdown-Quelltext anzeigen">${icon('code',16)}<span>Markdown</span></button>
      </div>`
    const preview = '<div class="schreibvorschau" hidden></div>'
    if (!send) return `<div class="schreibfeld${lines>2?' gross':''}${long?' lang':''}">${files}${input}${preview}${formatting}${attachmentMenu}</div>`
    return `<div class="schreibfeld kurzbeitrag">
      ${files}
      <div class="eingabezeile">
        ${plus}
        ${input}${preview}
        <button type="button" class="formatwahl" aria-expanded="false" aria-controls="${bar}" aria-label="Textformatierung und Vorschau" title="Textformatierung und Vorschau">
          <span>Aa</span>${icon('unten',12)}
        </button>
        ${send}
      </div>
      ${formatting}${attachmentMenu}
    </div>`
  }
  function connectMenu(frame) {
    const menu=frame.querySelector('.anhangmenue'),plus=frame.querySelector('.anhangwahl')
    menu.addEventListener('beforetoggle',e=>{
      if (e.newState!=='open') return
      const r=plus.getBoundingClientRect()
      menu.style.left=Math.max(8,Math.min(r.left,innerWidth-238))+'px'
      const top=r.bottom+menu.children.length*44+34>innerHeight
      menu.style.top=top?'auto':r.bottom+5+'px'
      menu.style.bottom=top?innerHeight-r.top+5+'px':'auto'
    })
    menu.addEventListener('click',e=>{ if (e.target.closest('button')) menu.hidePopover() })
    return menu
  }
  function connect(frame) {
    const field = frame.querySelector('textarea')
    const draft=field.form?.hasAttribute('data-korrektur') && corrections.get(key(field.form.dataset.korrektur))
    const ticket=page==='feedback' && !draft
    const files = frame.querySelector('input[type=file]')
    const preview = frame.querySelector('.schreibvorschau')
    const previewButton = frame.querySelector('[data-format=vorschau]')
    const editor=writingView.verbinden(field,markdown,showImage)
    field.editor=editor
    pollAttachments.verbinden(frame,field,connectMenu(frame))
    const formatting = frame.querySelectorAll('[data-format]:not([data-format=vorschau])')
    const formatChoice = frame.querySelector('.formatwahl')
    const bar = frame.querySelector('.schreibleiste')
    function showTools(isOpen) {
      if (!isOpen && field.hidden) toggle(false)
      bar.hidden = !isOpen
      formatChoice.setAttribute('aria-expanded',String(isOpen))
      if (isOpen) bar.scrollIntoView({block:'nearest'})
    }
    function insert(content,selection) {
      const start = field.selectionStart
      field.setRangeText(content,start,field.selectionEnd,'end')
      if (selection) field.setSelectionRange(start+selection[0],start+selection[1])
      field.dispatchEvent(new Event('input',{bubbles:true}))
      editor.fokus()
    }
    function insertLink(selection) {
      const dialog=document.createElement('dialog')
      dialog.className='linkeingabe'
      dialog.setAttribute('aria-label','Link einfügen')
      dialog.innerHTML=`<form method="dialog">
        <label>Linktext<input name="titel" value="${text(selection)}" placeholder="Wie soll der Link heißen?"></label>
        <label>Adresse<input name="adresse" placeholder="https://" autofocus required></label>
        <div class="aktionen"><button type="button" class="sekundaer">Abbrechen</button><button type="submit" class="primaer">Link einfügen</button></div></form>`
      const form=dialog.firstElementChild
      const {adresse: address,titel: title}=form.elements
      form.querySelector('button').onclick=()=>dialog.close()
      address.oninput=()=>address.setCustomValidity('')
      form.onsubmit=e=>{
        e.preventDefault()
        const url=address.value.trim()
        if (!allowed.test(url) || /[\s<>]/.test(url)) {
          address.setCustomValidity('Gib eine vollständige Webadresse, einen MITTE-Link oder einen E-Mail-Link ein.')
          return address.reportValidity()
        }
        const label=(title.value.trim()||url).replace(/[\\[\]]/g,'\\$&')
        dialog.close()
        insert('['+label+']('+url.replaceAll('(','%28').replaceAll(')','%29')+')')
      }
      dialog.onclose=()=>{dialog.remove();editor.fokus()}
      document.body.append(dialog)
      dialog.showModal()
    }
    function format(name) {
      if (editor.endFormat(name)) return editor.fokus()
      const selection = field.value.slice(field.selectionStart,field.selectionEnd)
      const content = selection || 'Text'
      if (name==='liste') {
        const before = field.value.slice(0,field.selectionStart)
        const prefix = before && !before.endsWith('\n') ? '\n' : ''
        const list = prefix+content.replace(/^/gm,'- ')
        return insert(list,[prefix.length+2,list.length])
      }
      if (name==='link') return insertLink(selection)
      if (name==='markdown') return editor.wechsel()
      const sign = name==='fett' ? '**' : '*'
      if (selection.length>sign.length*2 && selection.startsWith(sign) && selection.endsWith(sign)) {
        const without=selection.slice(sign.length,-sign.length)
        return insert(without,[0,without.length])
      }
      // Leave paragraph boundaries, list numbers, and whitespace outside the Markdown
      // characters.
      const formatted=content.split('\n').map((line,i)=>{
        const start=i || !field.selectionStart || field.value[field.selectionStart-1]==='\n'
        const prefix=start?line.match(/^\s*(?:>\s*)*(?:(?:\d+[.)]|[-+*]|#{1,6})\s+)?/)[0]:''
        const core=line.slice(prefix.length).trim()
        if (!core) return line
        const pos=line.indexOf(core,prefix.length)
        return line.slice(0,pos)+sign+core+sign+line.slice(pos+core.length)
      }).join('\n')
      if (formatted===content) return
      const beginning=formatted.indexOf(sign)+sign.length
      insert(formatted,[beginning,formatted.lastIndexOf(sign)])
    }
    function toggle(enableReading) {
      field.hidden = enableReading
      preview.hidden = !enableReading
      preview.innerHTML = enableReading ? read(field.value) : ''
      for (const button of formatting) button.disabled = enableReading
      previewButton.setAttribute('aria-pressed',String(enableReading))
      previewButton.title = enableReading ? 'Weiterschreiben' : 'Markdown-Vorschau'
      previewButton.querySelector('span').textContent = enableReading ? 'Weiterschreiben' : 'Vorschau'
      editor.draw(!enableReading)
      showImages()
    }
    async function addImages(images) {
      if (frame.ariaBusy==='true') return
      frame.ariaBusy='true'
      try {
        for (const selection of images) {
          const kind=fileTypes.determine(selection)
          if (!kind) {
            notice(fileTypes.hilfe)
            continue
          }
          const file=fileTypes.uniform(selection,kind),limit=fileTypes.atMost(kind)
          if (!file.size || file.size>limit) {
            notice(`Bitte wähle eine ${kind==='md'?'.md-Datei':'Datei'} mit höchstens ${limit/1024/1024} MB.`)
            continue
          }
          const existing=[...provisional].filter(([id])=>used(field.value,id))
          if (existing.length>=20 || existing.reduce((sum,[,image])=>sum+image.size,file.size)>25*1024*1024) {
            notice('Pro Beitrag sind höchstens 20 Dateien und insgesamt 25 MB möglich.')
            continue
          }
          try { await fileTypes.pruefen(file) }
          catch { notice('Die Datei konnte nicht gelesen werden. Bitte prüfe das Format.'); continue }
          const fileId = newId().replaceAll('-','').slice(0,16)
          const base=(selection.name||'').replace(/[\[\]\\\p{Cc}]/gu,' ').trim()
          const name=fileTypes.arten[kind].dokument?base||'Dokument.'+kind:kind==='video'?'Video':ticket?'Bild':base.replace(/\.[^.]+$/,'')||'Bild'
          if (!field.isConnected) return
          if (field.hidden) toggle(false)
          provisional.set(fileId,file)
          field.form?.entwurfsbilder?.add({id:fileId})
          if (draft) draft.dateien.add(fileId)
          const before = field.value.slice(0,field.selectionStart)
          const separator = before && !before.endsWith('\n') ? '\n' : ''
          insert(`${separator}![${name}](${kind}:${fileId})\n`)
        }
      } catch {
        notice('Die Datei konnte nicht eingefügt werden.')
      } finally {
        frame.ariaBusy='false'
      }
    }
    let mediaState=''
    function adjust() {
      const content=field.value
      previewButton.disabled = (field.name!=='ziel' && !checkLength(field,content,100000)) || !content.trim()
      if (draft) {
        draft.inhalt=content
        field.form.querySelector('[type=submit]').disabled=previewButton.disabled || draft.basis===content ||
          field.form.hasAttribute('data-konflikt')
      }
      if (field.rows<=2 && !CSS.supports('field-sizing','content')) {
        field.style.height='auto'
        field.style.height=field.scrollHeight+'px'
      }
      const state=[...content.matchAll(reference)].map(t=>t[3]).join()
      if (state!==mediaState) {
        mediaState=state
        showImages()
      }
    }
    frame.addEventListener('click',e => {
      const view=e.target.closest('[data-ansehen]')
      if (view) return viewAttachment(view)
      const button = e.target.closest('button')
      if (!button) return
      if (button===formatChoice) return showTools(bar.hidden)
      const {format:name,entfernen: remove} = button.dataset
      if (remove) return editor.removeMedium(button)
      if (name==='datei') files.click()
      else if (name==='vorschau') toggle(preview.hidden)
      else if (name) format(name)
    })
    if (formatChoice) frame.addEventListener('keydown',e => {
      if (e.key!=='Escape' || bar.hidden) return
      e.stopPropagation()
      showTools(false)
      editor.fokus()
    })
    references.verbinden(field,insert,editor.ansicht)
    frame.addEventListener('keydown',e => {
      if (![field,editor.ansicht].includes(e.target)) return
      if (e.target===editor.ansicht && e.key==='Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && field.onkeydown) return field.onkeydown(e)
      if (!(e.metaKey || e.ctrlKey) || e.isComposing) return
      const action = {b:'fett',i:'kursiv'}[e.key.toLowerCase()]
      if (!action) return
      e.preventDefault()
      format(action)
    })
    field.addEventListener('input',() => {
      if (field.hidden) toggle(false)
      adjust()
    })
    files.addEventListener('change',() => {
      addImages([...files.files])
      files.value=''
    })
    frame.addEventListener('paste',e => {
      if (!e.clipboardData.files.length) return
      e.preventDefault()
      addImages([...e.clipboardData.files])
    })
    frame.addEventListener('dragover',e => {
      if (e.dataTransfer.types.includes('Files')) e.preventDefault()
    })
    frame.addEventListener('drop',e => {
      if (!e.dataTransfer.files.length) return
      e.preventDefault()
      addImages([...e.dataTransfer.files])
    })
    field.form?.addEventListener('submit',e => {
      const images=new Set([...provisional.keys()].filter(id=>used(field.value,id)))
      const size=[...images].reduce((sum,id)=>sum+provisional.get(id).size,0)
      if (frame.ariaBusy!=='true' && size<=25*1024*1024 && images.size<=20) return
      e.preventDefault()
      e.stopImmediatePropagation()
      notice(images.size>20?'Bitte füge höchstens 20 Dateien ein.':size>25*1024*1024?'Bitte füge höchstens 25 MB an Dateien auf einmal hinzu.':'Die Datei wird noch verarbeitet.')
    },true)
    adjust()
  }
  // Drafts of one's own corrections stay in the current tab during data sync.
  const corrections=new Map()
  const key=i=>noteKey()+'/'+i
  function comment(i) {
    const list={aufgabe:tasks,feedback:data.feedback,wissen:data.dokumente}[page]
    return question?question.beitraege[i]:list?.find(e=>e.id===id)?.kommentare?.[i]
  }
  // After a discussion is closed, only the admins can still delete.
  const mayDelete=(k,closed)=>!k.geloescht && (!!profile().verwaltung || (k.person===profile().name && !closed))
  function correction(k,i,closed) {
    const own=k.person===profile().name
    const draft=own && corrections.get(key(i))
    if (!draft) {
      if (k.geloescht) return {stift:'',inhalt:`<p class="geloescht">${deletions.wortlaut}</p>`}
      const pencil=(own && !closed?button('kommentar-aendern','stift','Kommentar bearbeiten',i):'')+
        (mayDelete(k,closed)?button('kommentar-loeschen','loeschen','Kommentar löschen',i):'')
      return {stift: pencil,inhalt:k.umfrage && k.umfrage.titel===k.inhalt?'':read(k.inhalt)}
    }
    const conflict=closed || k.geloescht || k.inhalt!==draft.basis
    const statusMessage=k.geloescht?deletions.wortlaut:closed?'Die Diskussion wurde inzwischen abgeschlossen.':'Dieser Kommentar wurde inzwischen geändert.'
    return {stift:'',inhalt:`<form id="korrektur-${i}" data-korrektur="${i}" ${conflict?'data-konflikt':''}>
      ${conflict?'<p role="alert">'+statusMessage+' Kopiere deinen Entwurf vor dem Abbrechen.</p>':''}
      ${editor({bezeichnung:'Kommentar bearbeiten',platzhalter:'',wert:draft.inhalt,pflicht:true,zeilen:2})}
      <div class="aktionen">
        ${buttonElement('kommentar-verwerfen','Abbrechen',i,'dezent')}
        <button type="submit" class="primaer" disabled>Speichern</button>
      </div>
    </form>`}
  }
  function edit(i) {
    const k=comment(i)
    if (!k || k.geloescht || k.person!==profile().name || (question && isCompleted(question))) return
    corrections.set(key(i),{basis:k.inhalt,inhalt:k.inhalt,dateien:new Set()})
    draw()
    const input=$('#korrektur-'+i+' textarea')
    input.setSelectionRange(input.value.length,input.value.length)
    input.editor.fokus({preventScroll:true})
  }
  function finish(i,saved='') {
    for (const id of corrections.get(key(i)).dateien) {
      if (!used(saved,id)) provisional.delete(id)
    }
    corrections.delete(key(i))
    draw()
    $(`[data-aktion="kommentar-aendern"][data-wert="${i}"]`)?.focus({preventScroll:true})
  }
  function save(form) {
    const i=form.dataset.korrektur
    const draft=corrections.get(key(i))
    const k=comment(i)
    if (!k || k.person!==profile().name || k.inhalt!==draft?.basis || (question && isCompleted(question))) return
    const content=form.elements.inhalt.value
    if (!content.trim() || content===k.inhalt) return
    k.inhalt=content
    k.bearbeitet=true
    backUp()
    finish(i,content)
  }
  function remove(i) {
    const k=comment(i), place=noteKey()
    if (!k || !mayDelete(k,question && isCompleted(question))) return
    const state=JSON.stringify([k.person,k.zeit,k.inhalt])
    const dialog=document.createElement('dialog')
    dialog.className='linkeingabe loeschfrage'
    dialog.setAttribute('aria-labelledby','loeschfrage')
    dialog.innerHTML=`<form method="dialog">
      <h2 id="loeschfrage">Kommentar löschen?</h2>
      <p>${k.person===profile().name?'Dein Kommentar':'Der Kommentar von '+text(k.person)} wird für alle entfernt${k.umfrage?', auch die Umfrage und ihre Stimmen':''}. Das lässt sich nicht rückgängig machen.</p>
      <div class="aktionen"><button type="button" class="sekundaer" autofocus>Abbrechen</button><button type="submit" class="primaer">Löschen</button></div></form>`
    dialog.querySelector('button').onclick=()=>dialog.close()
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault()
      dialog.close()
      // Sync keeps running while the confirmation prompt is open. Delete only the state
      // that was shown.
      const now=noteKey()===place && comment(i)
      if (!now || !mayDelete(now,question && isCompleted(question)) || JSON.stringify([now.person,now.zeit,now.inhalt])!==state) {
        return notice('Der Kommentar wurde inzwischen geändert. Bitte prüfe ihn noch einmal.')
      }
      const list=question?question.beitraege:{aufgabe:tasks,feedback:data.feedback,wissen:data.dokumente}[page].find(e=>e.id===id).kommentare
      list[i]=deletions.leeren(now)
      backUp()
      draw()
      const line=all('.austausch .beitragszeile')[i]
      line.tabIndex=-1
      line.focus({preventScroll:true})
    }
    dialog.onclose=()=>dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
  }
  function afterwards(postStays) {
    for (const frame of all('.schreibfeld')) {
      if (!postStays || !frame.closest('#beitrag')) connect(frame)
    }
    showImages()
  }
  const hasDraft=()=>pollAttachments.hasDraft() || corrections.size>0 || provisional.size>0
  return {hasDraft,lesen: read,beschreibung: description,readFile,withLinks,kurz: short,editor,nachher: afterwards,imagePackage,used,bestaetigen: confirm,loadDraft,korrektur: correction,bearbeiten: edit,beenden: finish,speichern: save,loeschen: remove}
})()
