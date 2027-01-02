const noticeSubject = {
  feedback: 'Neues Feedback zu MITTE OS',
  artikel: 'Neuer Kommentar zu einem Artikel',
  erwaehnung: 'Du wurdest erwähnt',
  zuweisung: 'Dir wurde eine Aufgabe zugewiesen',
  antwort: 'Es gibt eine neue Antwort',
  aufgabe: 'Eine Aufgabe wurde aktualisiert',
  diskussion: 'Eine neue Diskussion wurde eröffnet',
  entscheidung: 'Eine Entscheidung wurde festgehalten',
  projekt: 'Es gibt Neuigkeiten im Projekt'
}

const inboxTopic = target => String(target || '').split('?')[0].split('/').slice(0, 2).join('/')

// Only remember IDs for this session. The same incoming item can be
// reported both in the background and shortly afterwards when the app is
// shown.
function newMessages() {
  const known = new Set()
  let account, isOpen
  return function sync(state, active) {
    const fresh = []
    const change = !state || state.konto !== account
    if (change) known.clear()
    account = state?.konto
    for (const m of state?.post || []) {
      if (!change && !known.has(m.id) && !(active && state.offen?.ziel === m.ziel)) fresh.push(m)
      known.add(m.id)
    }
    // The website treats a visible conversation as read even when another app is in
    // the foreground.
    const now = state?.offen
    if (now?.id) {
      if (!change && !active && isOpen?.ziel === now.ziel && !known.has(now.id)) fresh.push(now)
      known.add(now.id)
    }
    isOpen = now
    return fresh
  }
}

function newNotices() {
  const known = new Set()
  let account
  return function sync(state, active) {
    const fresh = []
    const change = !state || state.konto !== account
    if (change) known.clear()
    account = state?.konto
    for (const h of state?.hinweise || []) {
      if (!change && !known.has(h.id) && !(active && state.thema && inboxTopic(h.ziel) === state.thema)) fresh.push(h)
      known.add(h.id)
    }
    return fresh
  }
}

function messageStatusMessage(fresh) {
  if (!fresh.length) return null
  const conversation = fresh[0]?.ziel
  const path = conversation && fresh.every(m => m.ziel === conversation) ? conversation : 'nachrichten'
  return {
    text: fresh.length === 1 ? 'Eine neue Nachricht' : fresh.length + ' neue Nachrichten',
    pfad: path
  }
}

function noticeStatusMessage(fresh) {
  if (!fresh.length) return null
  const topic = inboxTopic(fresh[0]?.ziel)
  const sameTopic = topic && fresh.every(h => inboxTopic(h.ziel) === topic)
  const path = fresh.length === 1
    ? fresh[0].ziel
    : sameTopic ? (fresh.find(h => h.art === 'erwaehnung')?.ziel || fresh[0].ziel) : 'start'
  return {
    text: fresh.length === 1
      ? noticeSubject[fresh[0].art] || 'Neuer Eintrag im Posteingang'
      : fresh.length + ' neue Hinweise im Posteingang',
    pfad: path
  }
}

function background(session, place, report, entry, noticeEntry) {
  let timer, request, comparison = ''
  async function load() {
    const run = new AbortController()
    request = run
    try {
      const reply = await session.fetch(place + '/api/stand?posteingang=1' + comparison, {
        credentials: 'include', redirect: 'error', cache: 'no-store',
        signal: AbortSignal.any([run.signal, AbortSignal.timeout(20000)])
      })
      if (run.signal.aborted) return
      if (reply.status === 401) {
        stop()
        report(null)
      } else if (reply.status === 200) {
        const state = await reply.json()
        if (run.signal.aborted || !state.konto || !Array.isArray(state.post) || !state.post.every(entry) ||
            (state.hinweise !== undefined && (!Array.isArray(state.hinweise) || (noticeEntry && !state.hinweise.every(noticeEntry))))) return
        comparison = '&' + new URLSearchParams({seit: state.version, privat: state.privat})
        report(state.post.length, state)
      }
    } catch {
      // Keep the last known count on network loss.
    } finally {
      if (!run.signal.aborted) timer = setTimeout(load, 10000)
    }
  }
  function stop() {
    clearTimeout(timer)
    request?.abort()
    comparison = ''
  }
  return {starten() { stop(); timer = setTimeout(load, 3000) }, stoppen: stop}
}

module.exports = {hinweisBetreff: noticeSubject, newMessages, newNotices, messageStatusMessage, noticeStatusMessage, hintergrund: background}
