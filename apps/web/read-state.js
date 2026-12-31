// The same rules for the web view and for the background sync with the server.
const messageRules = (() => {
  const direct = name => 'nachrichten/mitglied-' + encodeURIComponent(name)
  const nameList = new Intl.ListFormat('de')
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
  const commentNumber = h => Number(new URLSearchParams(String(h?.ziel || '').split('?')[1]).get('kommentar'))

  function isNewNotice(account, h) {
    if (!h || !Object.hasOwn(noticeSubject, h.art)) return false
    const p = account?.persoenlich || {}
    const id = String(h.id)
    if (p.post?.includes(id)) return false
    // Only before the switch was reading progress also a confirmation. A
    // later mention in the same post remains a separate notice.
    if (h.art === 'antwort' || h.art === 'diskussion') {
      const [area, identifier] = inboxTopic(h.ziel).split('/')
      const old = p.frueherGelesen ?? p.gelesen
      const read = area === 'frage' && old?.[identifier]
      if (read && (h.art === 'diskussion' || read >= (commentNumber(h) || Infinity))) return false
    }
    return true
  }

  function openNotices(account, list = []) {
    return (list || []).filter(h => isNewNotice(account, h)).slice(0, 100)
      .map(({id, art: kind, ziel: target}) => ({id: String(id), art: kind, ziel: target}))
  }

  // A conversation belongs to exactly this set of people, regardless of sender and order.
  function conversations(account, messages, names, isOpen) {
    const me = account.name
    const rooms = new Map()
    for (const name of names) {
      if (name !== me) rooms.set(JSON.stringify([name]), {name, an:[name], ziel:direct(name), verlauf:[], neu:[]})
    }
    for (const m of messages) {
      // A bot replies as a guest. The message names everyone involved, the circle stays without the bot.
      const guest = m.bot==='gast'
      const group = Array.isArray(m.an)
      const all = guest ? m.an : group ? [m.von,...m.an] : [m.von,m.an]
      if (!all.includes(me)) continue
      const to = all.filter(n=>n!==me).sort()
      const key = JSON.stringify(to)
      if (group && !rooms.has(key)) {
        const name = to.length<=3 ? nameList.format(to) : to.slice(0,2).join(', ')+' und '+(to.length-2)+' weitere'
        rooms.set(key,{name,an: to,ziel:'nachrichten/gruppe-'+m.id,start:m.id,verlauf:[],neu:[],eingang:0})
      }
      const g = rooms.get(key)
      if (!g) continue
      // When the same round starts simultaneously, the previously opened link also stays
      // valid.
      if (group && isOpen==='nachrichten/gruppe-'+m.id) g.ziel=isOpen
      g.verlauf.push(m)
      if (m.von===me) continue
      if (group) g.eingang++
      const fresh = group ? g.eingang>(account.persoenlich?.gruppen?.[g.start]||0) : !m.gelesen.includes(me)
      if (fresh) g.neu.push(m)
    }
    return [...rooms.values()]
  }

  function readState(account, rooms, current, noticeList, topic) {
    const mails = []
    let isOpen
    for (const g of rooms) {
      const target = g.ziel
      if (target === current) {
        const last = g.verlauf.at(-1)
        isOpen = {ziel: target, id: last?.von === account.name ? undefined : last?.id}
      } else {
        for (const m of g.neu) mails.push({id:m.id, ziel: target})
      }
    }
    const result = {konto:account.id, post: mails, offen: isOpen}
    if (noticeList !== undefined) result.hinweise = openNotices(account, noticeList)
    if (topic) result.thema = topic
    return result
  }

  // Only IDs, jump targets, and version states go to the app.
  function inbox(profile, messages, names, version, noticeList = []) {
    const rooms = conversations(profile, messages, names)
    const {konto: account, post: mails} = readState(profile, rooms)
    return {
      konto: account, post: mails, hinweise: openNotices(profile, noticeList),
      version, privat: profile.persoenlich?.stand || 0
    }
  }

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
        if (!change && !known.has(h.id) && !(active && state.thema && inboxTopic(h.ziel) === state.thema)) {
          fresh.push(h)
        }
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

  return {
    direkt: direct, gespraeche: conversations, lesestand: readState, posteingang: inbox, hinweisBetreff: noticeSubject, inboxTopic, commentNumber,
    isNewNotice, openNotices, newMessages, newNotices, messageStatusMessage, noticeStatusMessage
  }
})()

if (typeof module !== 'undefined') module.exports = messageRules
