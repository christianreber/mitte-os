// Control of find on the current page. Separates request numbers,
// match status, and closing from the window setup.
const maxTerm = 500

function position(targetWidth, targetHeight) {
  const edge = 12
  const top = 6
  const bar = Math.min(352, Math.max(240, targetWidth - 32))
  const width = Math.min(targetWidth, bar + edge * 2)
  const height = 42 + top + edge
  const x = Math.max(0, Math.min(targetWidth - width, targetWidth - bar - 16 - edge))
  const y = Math.max(0, Math.min(54, targetHeight - height))
  return {x, y, width, height}
}

function pageSearch(web, report) {
  let isOpen = false, term = '', request = 0, active = 0, match = 0, done = false

  function state(focus = false) {
    return {offen: isOpen, begriff: term, aktiv: active, treffer: match, fertig: done, fokus: focus}
  }

  web.on('found-in-page', (_event, result) => {
    if (!isOpen || !term || !result || result.requestId !== request) return
    active = result.activeMatchOrdinal || 0
    match = result.matches || 0
    done = !!result.finalUpdate
    report(state())
  })

  function launch(fresh) {
    active = 0
    match = 0
    done = false
    request = web.findInPage(term, {forward: true, findNext: fresh})
  }

  function openEntry() {
    const wasOpen = isOpen
    isOpen = true
    if (!wasOpen && term) launch(true)
    report(state(true))
  }

  function search(text) {
    if (!isOpen || typeof text !== 'string') return
    term = text.slice(0, maxTerm)
    if (!term) {
      request = 0
      active = 0
      match = 0
      done = false
      web.stopFindInPage('clearSelection')
      report(state())
      return
    }
    launch(true)
    report(state())
  }

  function next(forwards = true) {
    if (!isOpen) return openEntry()
    if (!term) return report(state(true))
    request = web.findInPage(term, {forward: !!forwards, findNext: false})
  }

  function closeEntry(focusBack = true) {
    if (!isOpen) return
    isOpen = false
    request = 0
    active = 0
    match = 0
    done = false
    web.stopFindInPage('clearSelection')
    report(state())
    if (focusBack) web.focus()
  }

  function reset() {
    if (!isOpen && !term) return
    term = ''
    if (isOpen) closeEntry(false)
    else report(state())
  }

  return {oeffnen: openEntry, suchen: search, weiter: next, schliessen: closeEntry, zuruecksetzen: reset, offen: () => isOpen}
}

module.exports = {seitensuche: pageSearch, position}
