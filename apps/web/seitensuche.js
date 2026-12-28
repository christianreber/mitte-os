// Suche auf der aktuellen Seite im Arbeitsbereich (nur in #seite, ohne Seitenleiste).
// Nutzt CSS.highlights ohne das DOM zu verändern, sodass Entwürfe und Fokus geschützt bleiben.
const seitensuche = (() => {
  const maxBegriff = 500
  const bloecke = new Set(['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','BR','DD','DETAILS','DIALOG','DIV','DL','DT',
    'FIELDSET','FIGCAPTION','FIGURE','FOOTER','FORM','H1','H2','H3','H4','H5','H6','HEADER','HR','LI','MAIN',
    'NAV','OL','P','PRE','SECTION','SUMMARY','TABLE','TBODY','TD','TFOOT','TH','THEAD','TR','UL'])

  function sichtbar(el, cache) {
    if (!el) return false
    if (cache.has(el)) return cache.get(el)
    let ok = true
    if (typeof el.checkVisibility === 'function') ok = el.checkVisibility({visibilityProperty: true})
    else ok = el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
    cache.set(el, ok)
    return ok
  }

  function abschnitte(wurzel) {
    const gruppen = []
    const cache = new Map()
    let aktuell = [], block = null
    const abschliessen = () => {
      if (aktuell.length) {
        gruppen.push(aktuell)
        aktuell = []
      }
    }
    const blockVon = el => {
      let knoten = el
      while (knoten && knoten !== wurzel) {
        if (bloecke.has(knoten.tagName)) return knoten
        knoten = knoten.parentElement
      }
      return wurzel
    }
    const laeufer = document.createTreeWalker(wurzel, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(k) {
        if (k.nodeType === Node.ELEMENT_NODE) {
          if (k.tagName === 'BR') return NodeFilter.FILTER_ACCEPT
          // Textknoten in Eingabefeldern enthalten Vorgaben, etwa den alten Entwurf.
          // Die formatierte Schreibansicht gehört ebenfalls zum Entwurf.
          if (k.matches('[hidden], .nur-vorlesen, script, style, noscript, template, svg, textarea, input, select, [contenteditable]')) return NodeFilter.FILTER_REJECT
          return NodeFilter.FILTER_SKIP
        }
        return k.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
      }
    })
    let knoten
    while ((knoten = laeufer.nextNode())) {
      if (knoten.nodeType === Node.ELEMENT_NODE) {
        abschliessen()
        block = null
        continue
      }
      const el = knoten.parentElement
      if (!sichtbar(el, cache)) continue
      const b = blockVon(el)
      if (b !== block) {
        abschliessen()
        block = b
      }
      aktuell.push(knoten)
    }
    abschliessen()
    return gruppen
  }

  function stellenFinden(wurzel, begriff) {
    if (!begriff || !wurzel) return []
    // Im Original suchen. Beim Kleinschreiben kann ein Zeichen wie İ länger
    // werden und alle folgenden Positionen im Textknoten verschieben.
    const suche = new RegExp(begriff.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
    const ergebnisse = []
    for (const gruppe of abschnitte(wurzel)) {
      let gesamt = ''
      const teile = []
      for (const knoten of gruppe) {
        const start = gesamt.length
        gesamt += knoten.nodeValue
        teile.push({knoten, start, ende: gesamt.length})
      }
      for (const fund of gesamt.matchAll(suche)) {
        const pos = fund.index
        const endePos = pos + fund[0].length
        const startTeil = teile.find(t => pos >= t.start && pos < t.ende)
        const endeTeil = teile.find(t => endePos > t.start && endePos <= t.ende)
        if (startTeil && endeTeil) {
          const range = document.createRange()
          range.setStart(startTeil.knoten, pos - startTeil.start)
          range.setEnd(endeTeil.knoten, endePos - endeTeil.start)
          ergebnisse.push(range)
        }
      }
    }
    return ergebnisse
  }

  function scrollContainer(el) {
    let aktuell = el
    while (aktuell && aktuell !== document.body) {
      const stil = getComputedStyle(aktuell)
      if (/(auto|scroll)/.test(stil.overflowY) && aktuell.scrollHeight > aktuell.clientHeight + 1) return aktuell
      aktuell = aktuell.parentElement
    }
    return document.querySelector('main')
  }

  function inSichtBringen(range) {
    const el = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement
    if (!el) return
    const rect = range.getBoundingClientRect()
    if (!rect.width && !rect.height) return el.scrollIntoView({block: 'center'})
    const rahmen = scrollContainer(el)
    if (!rahmen) return el.scrollIntoView({block: 'center'})
    const grenzen = rahmen.getBoundingClientRect()
    // Oben Platz für die schwebende Suchleiste lassen.
    if (rect.top >= grenzen.top + 68 && rect.bottom <= grenzen.bottom - 24) return
    rahmen.scrollTop += rect.top - grenzen.top - Math.max(84, rahmen.clientHeight * 0.35)
  }

  const desktopAktiv = () => document.documentElement.dataset.desktopSuche === '1'
  // Filter und Sortierung können Zeilen ohne vollständigen Seitenaufbau ersetzen.
  const aenderungen = new MutationObserver(aktualisieren)
  let kasten, feld, stand, ansage, zurueck, weiter
  let offen = false, begriff = '', treffer = [], index = -1, rueckfokus = null

  function markieren() {
    if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') return
    if (!offen || !treffer.length) {
      CSS.highlights.delete('mitte-suche')
      CSS.highlights.delete('mitte-suche-aktiv')
      return
    }
    const aktuell = treffer[index]
    const uebrige = aktuell ? treffer.filter((_, i) => i !== index) : treffer
    if (uebrige.length) CSS.highlights.set('mitte-suche', new Highlight(...uebrige))
    else CSS.highlights.delete('mitte-suche')
    if (aktuell) {
      const aktiv = new Highlight(aktuell)
      aktiv.priority = 1
      CSS.highlights.set('mitte-suche-aktiv', aktiv)
    } else CSS.highlights.delete('mitte-suche-aktiv')
  }

  function anzeigeAktualisieren() {
    if (!kasten) return
    if (!begriff) {
      stand.textContent = ''
      ansage.textContent = ''
      kasten.classList.remove('leer')
      zurueck.disabled = weiter.disabled = true
    } else if (treffer.length) {
      const nr = index + 1
      stand.textContent = nr + ' / ' + treffer.length
      ansage.textContent = treffer.length === 1 ? '1 Treffer' : nr + ' von ' + treffer.length + ' Treffern'
      kasten.classList.remove('leer')
      zurueck.disabled = weiter.disabled = false
    } else {
      stand.textContent = '0 / 0'
      ansage.textContent = 'Keine Treffer'
      kasten.classList.add('leer')
      zurueck.disabled = weiter.disabled = true
    }
  }

  function suchen(behalteIndex = false, scrollen = true) {
    if (!offen) return
    const seite = $('#seite')
    aenderungen.disconnect()
    treffer = stellenFinden(seite, begriff)
    if (begriff && seite) aenderungen.observe(seite, {
      childList: true, characterData: true, subtree: true, attributeFilter: ['hidden', 'open']
    })
    if (!treffer.length) index = -1
    else if (behalteIndex && index >= 0) index = Math.min(index, treffer.length - 1)
    else index = 0
    markieren()
    anzeigeAktualisieren()
    if (scrollen && index >= 0) inSichtBringen(treffer[index])
  }

  function vorbereiten() {
    if (kasten) return
    kasten = document.createElement('div')
    kasten.id = 'seitensuche'
    kasten.setAttribute('role', 'search')
    kasten.setAttribute('aria-label', 'Auf Seite suchen')
    kasten.hidden = true
    kasten.innerHTML = `<svg class="lupe" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.5 10.5 3.2 3.2"/></svg>
      <input id="seitensuche-feld" type="text" maxlength="${maxBegriff}" aria-label="Suchbegriff" placeholder="Auf Seite suchen …" autocomplete="off" spellcheck="false">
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
    document.body.append(kasten)
    feld = kasten.querySelector('#seitensuche-feld')
    stand = kasten.querySelector('#seitensuche-stand')
    ansage = kasten.querySelector('#seitensuche-ansage')
    zurueck = kasten.querySelector('[data-suche=zurueck]')
    weiter = kasten.querySelector('[data-suche=weiter]')
    feld.addEventListener('input', () => {
      begriff = feld.value.slice(0, maxBegriff)
      suchen(false, true)
    })
    zurueck.addEventListener('click', () => springen(false))
    weiter.addEventListener('click', () => springen(true))
    kasten.querySelector('[data-suche=schliessen]').addEventListener('click', () => schliessen(true))
    kasten.addEventListener('keydown', e => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        schliessen(true)
      } else if (e.key === 'Enter' && e.target === feld) {
        e.preventDefault()
        springen(!e.shiftKey)
      }
    })
  }

  function oeffnen() {
    if (desktopAktiv()) return
    vorbereiten()
    if (!offen) {
      rueckfokus = fokusMerken(document.activeElement)
      offen = true
      kasten.hidden = false
      if (feld.value !== begriff) feld.value = begriff
      suchen(false, true)
    }
    feld.focus({preventScroll: true})
    feld.select()
  }

  function springen(vorwaerts = true) {
    if (desktopAktiv()) return
    if (!offen) return oeffnen()
    if (!begriff) {
      feld.focus({preventScroll: true})
      return
    }
    if (!treffer.length) {
      suchen(false, true)
      return
    }
    index = (index + (vorwaerts ? 1 : -1) + treffer.length) % treffer.length
    markieren()
    anzeigeAktualisieren()
    inSichtBringen(treffer[index])
  }

  function schliessen(fokusZurueck = true) {
    if (!offen) return
    offen = false
    aenderungen.disconnect()
    treffer = []
    index = -1
    if (kasten) kasten.hidden = true
    markieren()
    const wiederherstellen = rueckfokus
    rueckfokus = null
    if (fokusZurueck && !wiederherstellen()) document.querySelector('main')?.focus({preventScroll: true})
  }

  function aktualisieren() {
    if (!offen) return
    suchen(true, false)
  }

  function zuruecksetzen() {
    begriff = ''
    if (feld) feld.value = ''
    schliessen(false)
  }

  function taste(e) {
    if (desktopAktiv() || e.isComposing) return false
    const befehl = (e.metaKey || e.ctrlKey) && !e.altKey
    const zeichen = e.key.toLowerCase()
    if (befehl && zeichen === 'f') {
      e.preventDefault()
      oeffnen()
      return true
    }
    if ((befehl && zeichen === 'g') || (e.key === 'F3' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      if (!offen && !begriff) {
        e.preventDefault()
        oeffnen()
        return true
      }
      e.preventDefault()
      springen(!e.shiftKey)
      return true
    }
    if (e.key === 'Escape' && offen) {
      e.preventDefault()
      schliessen(true)
      return true
    }
    return false
  }

  return {oeffnen, springen, schliessen, aktualisieren, zuruecksetzen, taste, offen: () => offen}
})()
