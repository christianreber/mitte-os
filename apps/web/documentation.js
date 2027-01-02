const documentation = (() => {
  // Article drafts stay in the tab. Comments belong to the article across all revisions.
  const drafts = new Map()
  const accessKey = id => JSON.stringify([profile().name,id])
  const find = id => data.dokumente.find(a => a.id === id)
  function current(article) {
    const revision=article.fassungen.at(-1)
    const guide=revision.id==='vorlage' && template(article.id)
    if (guide) revision.inhalt=guide[3]+'\n\n'+guide[4]
    return revision
  }
  const template = id => manual.find(entry => entry[0] === id)

  function initialize() {
    data.dokumente ??= []
    const exampleAuthors = {projekte:paul, fragen:sara, teams:lea}
    const time = Date.now()
    for (const [id,title,,one,two] of manual) {
      const person = exampleAuthors[id] || lea
      data.dokumente.push({id, fassungen:[{id:'vorlage', titel: title, inhalt:one+'\n\n'+two, person, zeit: time}]})
    }
  }
  function title(id) {
    if (id === 'neu') return 'Neuer Artikel'
    const article = find(id)
    return article ? current(article).titel : ''
  }
  function searchable() {
    return data.dokumente.map(article => {
      const {titel: title,inhalt: content,person} = current(article)
      return ['wissen/'+article.id, title, [title,content,person,...deletions.vorhandene(article.kommentare).map(k=>k.inhalt)]]
    })
  }

  function author(revision) {
    return `<span class="doku-autor">${image(revision.person)}${text(revision.person)}</span>`
  }
  function instant(time) {
    const timeValue = new Date(time)
    const clock = timeValue.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})
    const long = date(time)+', '+clock+' Uhr'
    return `<time datetime="${timeValue.toISOString()}">${long}</time>`
  }
  function list() {
    const fresh = drafts.has(accessKey('neu')) ? 'Entwurf fortsetzen' : 'Neuer Artikel'
    const article = [...data.dokumente].sort((a,b) => current(b).zeit - current(a).zeit)
    return header('Dokumentation',`<a href="/os/wissen/neu" class="primaer doku-knopf">${icon('plus',16)}${fresh}</a>`) +
      `<div class="liste">${article.map(a => {
        const {titel: title} = current(a), count = deletions.vorhandene(a.kommentare).length
        return `<a class="reihe doku-titel" href="/os/wissen/${a.id}" title="${text(title)}">
          ${icon(template(a.id)?.[2] || 'buch',17)}
          <span class="kurz">${text(title)}</span>
          ${drafts.has(accessKey(a.id)) ? '<span class="markierung">Entwurf</span>' : ''}
          ${count ? `<span class="doku-anzahl" aria-label="${count} ${count===1?'Kommentar':'Kommentare'}">${icon('chat',15)}${count}</span>` : ''}
        </a>`
      }).join('')}</div>`
  }

  function history(article,selection) {
    const target = 'wissen/'+article.id
    return `<ol class="doku-historie" aria-label="Versionshistorie">
      ${article.fassungen.map((f,i) => `<li>
        <a href="/os/${withOnboarding(target+'/v'+(i+1))}" ${f === selection ? 'aria-current="true"' : ''}>
          <span>Version ${i+1}${f === current(article) ? ' · Aktuell' : ''}</span>
          ${author(f)}${instant(f.zeit)}
        </a>
      </li>`).reverse().join('')}
    </ol>`
  }
  function read(article,tabBar) {
    const {id,fassungen: revisions,kommentare: comments=[]} = article
    const count = deletions.vorhandene(comments).length
    const index = /^v\d+$/.test(tabBar) ? Number(tabBar.slice(1))-1 : -1
    const revision = revisions[index] || current(article)
    const isOpen = tabBar === 'historie' || !!revisions[index]
    const target = 'wissen/'+id
    const change = drafts.has(accessKey(id)) ? 'Weiter bearbeiten' : 'Bearbeiten'
    const isCurrent = revision === current(article)
    const action = isCurrent
      ? `<a href="/os/${withOnboarding(target+'/bearbeiten')}" class="sekundaer doku-knopf">${icon('stift',15)}${change}</a>`
      : `<a href="/os/${withOnboarding(target)}" class="sekundaer doku-knopf">Aktuelle Version</a>`
    const link = template(id)
    return `<article class="doku-artikel">
      ${header(text(revision.titel),toastRegion.gruppe(action,toastRegion.flag('dokumente',id,revision.person,-(revisions.indexOf(revision)+1))))}
      <div class="doku-angaben">
        ${profileReference(revision.person)}${point}${instant(revision.zeit)}
        ${revision.id === 'vorlage' ? '<span class="markierung">Beispiel</span>' : ''}
        <div class="doku-verweise">
          ${isCurrent ? `<a class="weiter" href="/os/${withOnboarding(target+'/kommentare')}">
            ${icon('chat',16)} ${count?'Kommentare ('+count+')':'Kommentieren'}
          </a>` : ''}
          <a class="weiter" href="/os/${withOnboarding(target+(isOpen ? '' : '/historie'))}" aria-expanded="${isOpen}">
            ${icon('verlauf',16)} Historie (${revisions.length})
          </a>
        </div>
      </div>
      ${isOpen ? history(article,revision) : ''}
      ${toastRegion.stelle('dokumente',id,-(revisions.indexOf(revision)+1))}
      <div class="doku-inhalt">${toastRegion.gesperrt('dokumente',id,-(revisions.indexOf(revision)+1))?'':posts.lesen(revision.inhalt)}</div>
      ${link ? `<a class="weiter" href="${link[5]}">${text(link[6])} ${icon('pfeil',16)}</a>` : ''}
      ${isCurrent ? discussionHistory(comments) : ''}
    </article>`
  }

  function edit(id,article) {
    const base = article && current(article)
    const draft = drafts.get(accessKey(id)) || {
      basis:base?.id, titel:base?.titel || '', inhalt:base?.inhalt || ''
    }
    const conflict = draft.basis !== base?.id
    const buttons = `<div class="zeile">
      ${buttonElement('artikel-abbrechen',conflict ? 'Verwerfen' : 'Abbrechen',id,'weiter')}
      <button type="submit" class="primaer">${conflict ? 'Als Kopie speichern' : 'Speichern'}</button>
    </div>`
    return `<form id="artikel-editor" class="doku-artikel" data-id="${id}" data-basis="${draft.basis || ''}">
      ${header(article ? 'Artikel bearbeiten' : 'Neuer Artikel',buttons)}
      ${conflict ? `<p class="doku-konflikt" role="alert">${text(base.person)} hat inzwischen eine neue Version gespeichert. Du kannst deinen Entwurf als eigenen Artikel sichern oder die <a href="/os/wissen/${id}">aktuelle Version ansehen</a>.</p>` : ''}
      <input type="text" name="titel" required data-grenze="160" aria-label="Titel" placeholder="Titel" value="${text(draft.titel)}">
      ${posts.editor({bezeichnung:'Artikeltext',platzhalter:'Schreib deinen Artikel …',wert:draft.inhalt,pflicht:true,lang:true})}
    </form>`
  }
  function afterwards() {
    const form = $('#artikel-editor')
    if (!form) return
    const {id,basis: base} = form.dataset
    const key = accessKey(id)
    const {titel: title,inhalt: content} = form.elements
    form.addEventListener('input', () => {
      drafts.set(key,{basis:base || undefined, titel:title.value, inhalt:content.value})
    })
    form.addEventListener('keydown', e => {
      if (e.isComposing) return
      if (e.key === 'Enter' && e.target === title) {
        e.preventDefault()
        content.focus()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        form.requestSubmit()
      }
    })
    form.addEventListener('submit', e => {
      e.preventDefault()
      e.stopPropagation()
      if (key !== accessKey(id)) return
      for (const field of [title,content]) {
        if (!field.value.trim()) {
          field.focus()
          return notice('Bitte fülle Titel und Artikeltext aus.')
        }
      }
      let article = find(id)
      const old = article && current(article)
      const conflict = old && old.id !== base
      const revision = {id:newId(), titel:title.value.trim(), inhalt:content.value.trimEnd(), person:profile().name, zeit:Date.now()}
      if (!old || conflict) {
        if (conflict && revision.titel === old.titel) {
          const copy=revision.titel+' (Kopie)'
          if (copy.length>Number(title.dataset.grenze)) {
            title.focus()
            return notice('Bitte wähle für die Kopie einen eigenen Titel.')
          }
          revision.titel=copy
        }
        article = {id:newId(),fassungen:[],kommentare:[]}
        data.dokumente.unshift(article)
      }
      if (!old || conflict || old.titel !== revision.titel || old.inhalt !== revision.inhalt) {
        article.fassungen.push(revision)
        backUp()
      }
      drafts.delete(key)
      replacePage(withOnboarding('wissen/'+article.id))
    })
    queueMicrotask(() => {
      if (form.isConnected && [document.body,mainPart].includes(document.activeElement)) {
        const field = id === 'neu' && !title.value ? title : content
        writingView.focus(field,{preventScroll:true})
      }
    })
  }
  function action(name,id) {
    if (name !== 'artikel-abbrechen') return false
    drafts.delete(accessKey(id))
    replacePage(id === 'neu' ? onboarding() || 'wissen' : withOnboarding('wissen/'+id))
    return true
  }
  function page(id,tabBar) {
    if (id === 'neu') return edit(id)
    const article = find(id)
    if (!article) return list()
    return tabBar === 'bearbeiten' ? edit(id,article) : read(article,tabBar)
  }
  const hasDraft=()=>drafts.size>0
  return {hasDraft,initialize,seite: page,nachher: afterwards,aktion: action,searchable,titel: title}
})()
