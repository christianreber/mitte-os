// The title in the editor is in an attribute. This way the length of
// the name does not affect the cursor positions before and after the
// block.
const documentPreview=(()=>{
  const titleOf=kind=>fileTypes.arten[kind].titel
  function block(kind,id,name) {
    const title=titleOf(kind)
    name ||= 'Dokument.'+kind
    return `<button type="button" class="dokumentblock" data-art="${kind}" data-dokument="${id}" data-name="${text(name)}" aria-label="${title} ansehen · ${text(name)}">
      ${icon('seite',24)}<span data-groesse="${title}"></span>${icon('vorschau',18)}</button>`.replace(/>\s+</g,'><')
  }
  function setUp(button,file) {
    if (button.dataset.bereit) return
    button.dataset.bereit='ja'
    const source='/api/bilder/'+button.dataset.dokument
    const line=button.querySelector('span')
    const {name,art: kind}=button.dataset,title=titleOf(kind)
    function size(bytes) {
      if (!bytes) return
      const mb=bytes>=1024*1024
      const value=mb?bytes/1024/1024:Math.max(1,Math.round(bytes/1024))
      line.dataset.groesse=title+' · '+value.toLocaleString('de-DE',{maximumFractionDigits:1})+(mb?' MB':' KB')
      button.setAttribute('aria-label',title+' ansehen · '+name+' · '+line.dataset.groesse)
    }
    if (file) size(file.size)
    else fetch(source,{method:'HEAD'}).then(r=>{
      if (r.ok && matches(kind,r)) size(Number(r.headers.get('Content-Length')))
    }).catch(()=>{})
    button.onclick=e=>{
      e.preventDefault()
      e.stopPropagation()
      show(kind,name,file,source)
    }
  }

  const matches=(kind,reply)=>fileTypes.fromFormat(reply.headers.get('Content-Type')?.split(';')[0])===kind

  // Frame, download, and close are the same for all documents. After
  // that, the respective preview draws into the section.
  async function show(kind,name,file,source) {
    const title=titleOf(kind)
    const dialog=document.createElement('dialog')
    dialog.className='medienvorschau dokumentvorschau'
    dialog.dataset.art=kind
    dialog.setAttribute('aria-label',title+'-Vorschau · '+name)
    dialog.innerHTML=`<div><span>${text(name)}</span>
      <a hidden download aria-label="${title} herunterladen" title="${title} herunterladen">${icon('herunterladen',20)}</a>
      <button type="button" aria-label="Vorschau schließen" autofocus>${icon('schliessen',20)}</button></div>
      <section><p role="status">${title} wird geladen …</p></section>`
    const closeEntry=dialog.querySelector('button'),load=dialog.querySelector('a'),section=dialog.querySelector('section'),status=dialog.querySelector('p')
    const abort=new AbortController()
    closeEntry.onclick=()=>dialog.close()
    dialog.onclick=e=>{if (e.target===dialog) dialog.close()}
    dialog.addEventListener('close',()=>{
      abort.abort()
      if (load.href) URL.revokeObjectURL(load.href)
      dialog.remove()
    })
    document.body.append(dialog)
    dialog.showModal()

    function error() {
      if (!dialog.open) return
      section.replaceChildren(status)
      status.hidden=false
      status.textContent=(kind==='pdf'?'Dieses PDF':'Diese Datei')+' lässt sich hier nicht anzeigen.'+(load.hidden?'':' Du kannst '+(kind==='pdf'?'es':'sie')+' herunterladen.')
    }
    try {
      if (!file) {
        const reply=await fetch(source,{signal:abort.signal})
        if (!reply.ok || !matches(kind,reply)) throw new Error()
        file=await reply.blob()
      }
      if (!dialog.open) return
      const extension=fileTypes.arten[kind].endung||/\.pdf$/i
      load.download=extension.test(name)?name:name+'.'+kind
      load.href=URL.createObjectURL(new Blob([file],{type:'application/octet-stream'}))
      load.hidden=false
      if (kind==='md') await showMarkdown(dialog,section,file)
      else await showPdf(dialog,section,status,name,file,error)
    } catch { error() }
  }

  // The same rendering as for posts, without HTML and without automatically loaded images.
  async function showMarkdown(dialog,section,file) {
    const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    if (!dialog.open) return
    section.innerHTML=posts.readFile(content)
    section.tabIndex=0
    // Anchors of the file do not belong to the page behind it.
    section.addEventListener('click',e=>{ if (e.target.closest('a[href^="#"]')) e.preventDefault() })
  }

  async function showPdf(dialog,section,status,name,file,error) {
    const surface=document.createElement('canvas'),footer=document.createElement('footer')
    surface.hidden=footer.hidden=true
    section.prepend(surface)
    footer.innerHTML=`<button type="button" aria-label="Vorherige Seite">${icon('rechts',18)}</button>
      <output></output><button type="button" aria-label="Nächste Seite">${icon('rechts',18)}</button>`
    dialog.append(footer)
    const [back,next]=footer.querySelectorAll('button')
    let job,page=1,doc,drawing
    dialog.addEventListener('close',()=>{
      drawing?.cancel()
      job?.destroy()
    })
    async function draw(number) {
      if (drawing || !doc || number<1 || number>doc.numPages) return
      page=number
      back.disabled=number===1
      next.disabled=number===doc.numPages
      footer.querySelector('output').textContent=number+' von '+doc.numPages
      footer.hidden=doc.numPages===1
      status.hidden=false
      surface.hidden=true
      status.textContent='Seite wird geladen …'
      try {
        const sheet=await doc.getPage(number)
        if (!dialog.open || number!==page) return
        const {width,height}=sheet.getViewport({scale:1})
        const viewport=sheet.getViewport({scale:Math.min(1600/width,2400/height)})
        surface.width=Math.ceil(viewport.width)
        surface.height=Math.ceil(viewport.height)
        surface.setAttribute('aria-label',name+' · Seite '+number)
        drawing=sheet.render({canvasContext:surface.getContext('2d'),viewport})
        await drawing.promise
        status.hidden=true
        surface.hidden=false
        surface.parentElement.scrollTop=0
        sheet.cleanup()
      } catch { error() }
      finally { if (number===page) drawing=null }
    }
    back.onclick=()=>draw(page-1)
    next.onclick=()=>draw(page+1)
    dialog.onkeydown=e=>{
      if (['ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault()
        draw(page+(e.key==='ArrowRight'?1:-1))
      }
    }
    // Draw only the pages. Do not activate embedded actions, forms, or
    // external references. The browser receives the file as bytes.
    const [pdf,data]=await Promise.all([import('/os/pdf.js'),file.arrayBuffer()])
    if (!dialog.open) return
    pdf.GlobalWorkerOptions.workerSrc='/os/pdf.worker.js'
    job=pdf.getDocument({data:new Uint8Array(data),enableXfa:false,useWasm:false,
      maxImageSize:25000000,canvasMaxAreaInBytes:32000000})
    doc=await job.promise
    if (dialog.open) await draw(1)
  }
  return {block,einrichten: setUp}
})()
