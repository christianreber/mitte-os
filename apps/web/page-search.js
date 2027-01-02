// Search on the current page in the workspace (only in #seite, without the sidebar). Uses
// CSS.highlights without changing the DOM, so drafts and focus stay protected.
const pageSearch = (() => {
  const maxTerm = 500
  const blocks = new Set(['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','BR','DD','DETAILS','DIALOG','DIV','DL','DT',
    'FIELDSET','FIGCAPTION','FIGURE','FOOTER','FORM','H1','H2','H3','H4','H5','H6','HEADER','HR','LI','MAIN',
    'NAV','OL','P','PRE','SECTION','SUMMARY','TABLE','TBODY','TD','TFOOT','TH','THEAD','TR','UL'])

  function visible(el, cache) {
    if (!el) return false
    if (cache.has(el)) return cache.get(el)
    let ok = true
    if (typeof el.checkVisibility === 'function') ok = el.checkVisibility({visibilityProperty: true})
    else ok = el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
    cache.set(el, ok)
    return ok
  }

  function sections(root) {
    const groups = []
    const cache = new Map()
    let current = [], block = null
    const complete = () => {
      if (current.length) {
        groups.push(current)
        current = []
      }
    }
    const blockFrom = el => {
      let node = el
      while (node && node !== root) {
        if (blocks.has(node.tagName)) return node
        node = node.parentElement
      }
      return root
    }
    const runner = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(k) {
        if (k.nodeType === Node.ELEMENT_NODE) {
          if (k.tagName === 'BR') return NodeFilter.FILTER_ACCEPT
          // Text nodes in input fields contain defaults, such as the old draft. The
          // formatted writing view is also part of the draft.
          if (k.matches('[hidden], .nur-vorlesen, script, style, noscript, template, svg, textarea, input, select, [contenteditable]')) return NodeFilter.FILTER_REJECT
          return NodeFilter.FILTER_SKIP
        }
        return k.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
      }
    })
    let node
    while ((node = runner.nextNode())) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        complete()
        block = null
        continue
      }
      const el = node.parentElement
      if (!visible(el, cache)) continue
      const b = blockFrom(el)
      if (b !== block) {
        complete()
        block = b
      }
      current.push(node)
    }
    complete()
    return groups
  }

  function findPlaces(root, term) {
    if (!term || !root) return []
    // Search in the original. When lowercasing, a character such as İ can
    // get longer and shift all following positions in the text node.
    const search = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
    const results = []
    for (const group of sections(root)) {
      let total = ''
      const parts = []
      for (const node of group) {
        const start = total.length
        total += node.nodeValue
        parts.push({knoten: node, start, ende: total.length})
      }
      for (const finding of total.matchAll(search)) {
        const pos = finding.index
        const endPos = pos + finding[0].length
        const startPart = parts.find(t => pos >= t.start && pos < t.ende)
        const endPart = parts.find(t => endPos > t.start && endPos <= t.ende)
        if (startPart && endPart) {
          const range = document.createRange()
          range.setStart(startPart.knoten, pos - startPart.start)
          range.setEnd(endPart.knoten, endPos - endPart.start)
          results.push(range)
        }
      }
    }
    return results
  }

  function scrollContainer(el) {
    let current = el
    while (current && current !== document.body) {
      const style = getComputedStyle(current)
      if (/(auto|scroll)/.test(style.overflowY) && current.scrollHeight > current.clientHeight + 1) return current
      current = current.parentElement
    }
    return document.querySelector('main')
  }

  function bringInView(range) {
    const el = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement
    if (!el) return
    const rect = range.getBoundingClientRect()
    if (!rect.width && !rect.height) return el.scrollIntoView({block: 'center'})
    const frame = scrollContainer(el)
    if (!frame) return el.scrollIntoView({block: 'center'})
    const limits = frame.getBoundingClientRect()
    // Leave room at the top for the floating search bar.
    if (rect.top >= limits.top + 68 && rect.bottom <= limits.bottom - 24) return
    frame.scrollTop += rect.top - limits.top - Math.max(84, frame.clientHeight * 0.35)
  }

  const desktopActive = () => document.documentElement.dataset.desktopSuche === '1'
  // Filtering and sorting can replace rows without a full page render.
  const changes = new MutationObserver(refresh)
  let box, field, state, announcement, back, next
  let isOpen = false, term = '', match = [], index = -1, returnFocus = null

  function mark() {
    if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') return
    if (!isOpen || !match.length) {
      CSS.highlights.delete('mitte-suche')
      CSS.highlights.delete('mitte-suche-aktiv')
      return
    }
    const current = match[index]
    const remaining = current ? match.filter((_, i) => i !== index) : match
    if (remaining.length) CSS.highlights.set('mitte-suche', new Highlight(...remaining))
    else CSS.highlights.delete('mitte-suche')
    if (current) {
      const active = new Highlight(current)
      active.priority = 1
      CSS.highlights.set('mitte-suche-aktiv', active)
    } else CSS.highlights.delete('mitte-suche-aktiv')
  }

  function refreshDisplay() {
    if (!box) return
    if (!term) {
      state.textContent = ''
      announcement.textContent = ''
      box.classList.remove('leer')
      back.disabled = next.disabled = true
    } else if (match.length) {
      const nr = index + 1
      state.textContent = nr + ' / ' + match.length
      announcement.textContent = match.length === 1 ? '1 Treffer' : nr + ' von ' + match.length + ' Treffern'
      box.classList.remove('leer')
      back.disabled = next.disabled = false
    } else {
      state.textContent = '0 / 0'
      announcement.textContent = 'Keine Treffer'
      box.classList.add('leer')
      back.disabled = next.disabled = true
    }
  }

  function search(keepIndex = false, scrollen = true) {
    if (!isOpen) return
    const page = $('#seite')
    changes.disconnect()
    match = findPlaces(page, term)
    if (term && page) changes.observe(page, {
      childList: true, characterData: true, subtree: true, attributeFilter: ['hidden', 'open']
    })
    if (!match.length) index = -1
    else if (keepIndex && index >= 0) index = Math.min(index, match.length - 1)
    else index = 0
    mark()
    refreshDisplay()
    if (scrollen && index >= 0) bringInView(match[index])
  }

  function prepare() {
    if (box) return
    box = document.createElement('div')
    box.id = 'seitensuche'
    box.setAttribute('role', 'search')
    box.setAttribute('aria-label', 'Auf Seite suchen')
    box.hidden = true
    box.innerHTML = `<svg class="lupe" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.5 10.5 3.2 3.2"/></svg>
      <input id="seitensuche-feld" type="text" maxlength="${maxTerm}" aria-label="Suchbegriff" placeholder="Auf Seite suchen …" autocomplete="off" spellcheck="false">
      <span id="seitensuche-stand" aria-hidden="true"></span>
      <span id="seitensuche-ansage" class="nur-vorlesen" role="status" aria-live="polite"></span>
      <span class="trenner" aria-hidden="true"></span>
      <button type="button" data-suche="zurueck" aria-label="Vorheriger Treffer" title="Vorheriger Treffer (⇧↵)" disabled>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.7 10 8 5.7 12.3 10"/></svg>
      </button>
      <button type="button" data-suche="weiter" aria-label="Nächster Treffer" title="Nächster Treffer (↵)" disabled>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.7 6 8 10.3 12.3 6"/></svg>
      </button>
      <button type="button" data-suche="schliessen" aria-label="Suche schließen" title="Schließen (Esc)">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.3 4.3 7.4 7.4m0-7.4-7.4 7.4"/></svg>
      </button>`
    document.body.append(box)
    field = box.querySelector('#seitensuche-feld')
    state = box.querySelector('#seitensuche-stand')
    announcement = box.querySelector('#seitensuche-ansage')
    back = box.querySelector('[data-suche=zurueck]')
    next = box.querySelector('[data-suche=weiter]')
    field.addEventListener('input', () => {
      term = field.value.slice(0, maxTerm)
      search(false, true)
    })
    back.addEventListener('click', () => jump(false))
    next.addEventListener('click', () => jump(true))
    box.querySelector('[data-suche=schliessen]').addEventListener('click', () => closeEntry(true))
    box.addEventListener('keydown', e => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeEntry(true)
      } else if (e.key === 'Enter' && e.target === field) {
        e.preventDefault()
        jump(!e.shiftKey)
      }
    })
  }

  function openEntry() {
    if (desktopActive()) return
    prepare()
    if (!isOpen) {
      returnFocus = rememberFocus(document.activeElement)
      isOpen = true
      box.hidden = false
      if (field.value !== term) field.value = term
      search(false, true)
    }
    field.focus({preventScroll: true})
    field.select()
  }

  function jump(forwards = true) {
    if (desktopActive()) return
    if (!isOpen) return openEntry()
    if (!term) {
      field.focus({preventScroll: true})
      return
    }
    if (!match.length) {
      search(false, true)
      return
    }
    index = (index + (forwards ? 1 : -1) + match.length) % match.length
    mark()
    refreshDisplay()
    bringInView(match[index])
  }

  function closeEntry(focusBack = true) {
    if (!isOpen) return
    isOpen = false
    changes.disconnect()
    match = []
    index = -1
    if (box) box.hidden = true
    mark()
    const restore = returnFocus
    returnFocus = null
    if (focusBack && !restore()) document.querySelector('main')?.focus({preventScroll: true})
  }

  function refresh() {
    if (!isOpen) return
    search(true, false)
  }

  function reset() {
    term = ''
    if (field) field.value = ''
    closeEntry(false)
  }

  function button(e) {
    if (desktopActive() || e.isComposing) return false
    const command = (e.metaKey || e.ctrlKey) && !e.altKey
    const sign = e.key.toLowerCase()
    if (command && sign === 'f') {
      e.preventDefault()
      openEntry()
      return true
    }
    if ((command && sign === 'g') || (e.key === 'F3' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      if (!isOpen && !term) {
        e.preventDefault()
        openEntry()
        return true
      }
      e.preventDefault()
      jump(!e.shiftKey)
      return true
    }
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault()
      closeEntry(true)
      return true
    }
    return false
  }

  return {oeffnen: openEntry, jump, schliessen: closeEntry, aktualisieren: refresh, zuruecksetzen: reset, taste: button, offen: () => isOpen}
})()
