// Optional system notifications in the browser (separate for messages and inbox). In the
// desktop app, the main process handles native notifications.
const systemNotices = (() => {
  const settingKey = account => 'mitte-systemhinweise-' + account
  const seenKey = account => 'mitte-systemhinweise-gesehen-' + account
  const retrievalKey = account => 'mitte-systemhinweise-abruf-' + account
  const messagesSync = messageRules.newMessages()
  const inboxSync = messageRules.newNotices()
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('mitte-systemhinweise') : null
  const divided = {nachrichten: new Set(), posteingang: new Set()}
  let currentAccount, messageNotice, inboxMessage
  let latestMessages = 0, latestNotices = 0
  let timer, request, comparison = '', ownRetrieval
  let openOperation = 0, cancelVisibility

  channel?.addEventListener('message', e => {
    const data = e.data
    if (!data || data.konto !== currentAccount) return
    if (data.abgemeldet) return reset(false)
    for (const kind of Object.keys(divided)) {
      if (Array.isArray(data[kind]) && active(kind, data.konto)) {
        for (const id of data[kind]) divided[kind].add(id)
      }
    }
  })

  const supported = () => !inDesktopApp() && typeof Notification === 'function'

  function read(account = profile().id) {
    if (!account) return {nachrichten: false, posteingang: false}
    try {
      const raw = localStorage.getItem(settingKey(account))
      const values = raw ? JSON.parse(raw) : null
      return {
        nachrichten: values?.nachrichten === true,
        posteingang: values?.posteingang === true
      }
    } catch {
      return {nachrichten: false, posteingang: false}
    }
  }

  function save(account, values) {
    if (!account) return false
    try {
      const key = settingKey(account)
      const value = JSON.stringify(values)
      localStorage.setItem(key, value)
      return localStorage.getItem(key) === value
    } catch {
      return false
    }
  }

  function active(kind, account = profile().id) {
    return supported() && Notification.permission === 'granted' && read(account)[kind]
  }

  function anyActive(account = profile().id) {
    return active('nachrichten', account) || active('posteingang', account)
  }

  function readSeen(account) {
    try {
      const raw = localStorage.getItem(seenKey(account))
      const values = raw ? JSON.parse(raw) : null
      return {
        nachrichten: Array.isArray(values?.nachrichten) ? values.nachrichten : [],
        posteingang: Array.isArray(values?.posteingang) ? values.posteingang : []
      }
    } catch {
      return {nachrichten: [], posteingang: []}
    }
  }

  function saveSeen(account, data) {
    try {
      localStorage.setItem(seenKey(account), JSON.stringify({
        nachrichten: data.nachrichten.slice(-200),
        posteingang: data.posteingang.slice(-200)
      }))
    } catch { /* Storage is optional. */ }
  }

  function clearCache(account) {
    if (!account) return
    try {
      localStorage.removeItem(seenKey(account))
      localStorage.removeItem(retrievalKey(account))
    } catch { /* The browser blocks storage. */ }
  }

  // The initial set belongs to this tab only. Other tabs only learn about
  // notifications actually shown or a target being actively read.
  function report({konto: account, version}, kind, fresh, read, build) {
    if ((!fresh.length && !read.length) || !active(kind, account)) return
    const state = readSeen(account)
    const known = new Set([...state[kind], ...divided[kind]])
    const renewed = fresh.filter(e => e.id && !known.has(e.id))
    const ids = new Set(read.filter(id => id && !known.has(id)))
    if (renewed.length && show(kind, build(renewed), account, version)) {
      for (const e of renewed) ids.add(e.id)
    }
    if (!ids.size) return
    for (const id of ids) {
      divided[kind].add(id)
      state[kind].push(id)
    }
    saveSeen(account, state)
    try { channel?.postMessage({konto: account, [kind]: [...ids]}) } catch {}
  }

  function secured(account, work) {
    if (navigator.locks?.request) {
      void navigator.locks.request('mitte-systemhinweise-' + account, work).catch(() => {})
    } else {
      work()
    }
  }

  function closeEntry(kind) {
    if (!kind || kind === 'nachrichten') {
      messageNotice?.close()
      messageNotice = undefined
    }
    if (!kind || kind === 'posteingang') {
      inboxMessage?.close()
      inboxMessage = undefined
    }
  }

  const guarded = '#konto-formular[data-geaendert], #release-editor[open], #nachweis:not(:empty), #passkey-bestaetigung:not([hidden]), #aufgabenstart[open], .termin-dialog[open], [data-terminantwort][data-eingabe], .umfragedialog[open], .schreibfeld[aria-busy="true"]'

  function guardNotice() {
    // The same area shows the confirmation form before the codes.
    const codes = !!document.querySelector('#nachweis pre')
    notice(codes
      ? 'Bitte sichere zuerst die angezeigten Codes. Das Ziel findest du danach im Posteingang oder in den Nachrichten.'
      : 'Bitte schließe zuerst deine Eingabe ab. Das Ziel findest du danach im Posteingang oder in den Nachrichten.')
  }

  async function openEntry(path, account, minVersion) {
    const operation = ++openOperation
    cancelVisibility?.()
    if (document.hidden) {
      await new Promise(resolve => {
        const done = () => {
          clearTimeout(deadline)
          document.removeEventListener('visibilitychange', check)
          if (cancelVisibility === done) cancelVisibility = undefined
          resolve()
        }
        const check = () => { if (!document.hidden) done() }
        const deadline = setTimeout(done, 5000)
        cancelVisibility = done
        document.addEventListener('visibilitychange', check)
      })
    }
    if (operation !== openOperation || document.hidden || leave || (account && profile().id !== account)) return
    if (document.querySelector(guarded)) return guardNotice()
    if (minVersion > version) {
      const end = Date.now() + 3000
      let attempts = 0
      while (minVersion > version && Date.now() < end && attempts < 2) {
        if (operation !== openOperation || document.hidden || leave || (account && profile().id !== account)) return
        if (document.querySelector(guarded)) return guardNotice()
        if (reads) {
          await reads
          continue
        }
        if (pending) {
          await new Promise(resolve => setTimeout(resolve, 100))
          continue
        }
        attempts++
        const run = refresh()
        if (!run) break
        await run
        if (errorPause) break
      }
      if (operation !== openOperation || document.hidden || leave || (account && profile().id !== account)) return
      if (document.querySelector(guarded)) return guardNotice()
      if (minVersion > version) {
        return notice('Das Ziel ist noch nicht geladen. Öffne es nach dem Abgleich im Posteingang oder in den Nachrichten.')
      }
    }
    navigate(path)
  }

  function show(kind, statusMessage, account, minVersion) {
    if (!statusMessage || !active(kind, account)) return
    const before = kind === 'nachrichten' ? messageNotice : inboxMessage
    before?.close()
    const icon = document.querySelector('link[rel=icon]')?.href
    try {
      const notice = new Notification('MITTE OS', {
        body: statusMessage.text,
        tag: 'mitte-' + kind + '-' + account,
        ...(icon ? {icon: icon} : {})
      })
      if (kind === 'nachrichten') messageNotice = notice
      else inboxMessage = notice
      notice.onclick = () => {
        window.focus()
        notice.close()
        return openEntry(statusMessage.pfad, account, minVersion)
      }
      notice.onclose = () => {
        if (kind === 'nachrichten' && messageNotice === notice) messageNotice = undefined
        if (kind === 'posteingang' && inboxMessage === notice) inboxMessage = undefined
      }
    } catch { return false }
    return true
  }

  function sync(state, fromBackground = false) {
    if (inDesktopApp() || leave) return
    if (!state?.konto) {
      reset()
      return
    }
    if (currentAccount && state.konto !== currentAccount) reset()
    currentAccount = state.konto
    const activeNow = !document.hidden && document.hasFocus()
    latestMessages = (state.post || []).length
    latestNotices = (state.hinweise || []).length
    if (!latestMessages && activeNow) closeEntry('nachrichten')
    if (!latestNotices && activeNow) closeEntry('posteingang')

    const newMsgs = messagesSync(state, activeNow)
    const newMail = Array.isArray(state.hinweise) ? inboxSync(state, activeNow) : []
    if (!anyActive(state.konto)) return stopBackground()
    if (!fromBackground && !document.hidden) {
      ownRetrieval = Date.now()
      try { localStorage.setItem(retrievalKey(state.konto), String(ownRetrieval)) } catch {}
    }
    const read = activeNow && state.offen?.id ? [state.offen.id] : []
    const readMail = activeNow && state.thema ? (state.hinweise || [])
      .filter(h => messageRules.inboxTopic(h.ziel) === state.thema).map(h => h.id) : []
    secured(state.konto, () => {
      if (currentAccount !== state.konto) return
      report(state, 'nachrichten', newMsgs, read, messageRules.messageStatusMessage)
      report(state, 'posteingang', newMail, readMail, messageRules.noticeStatusMessage)
    })
    checkBackground()
  }

  function stopBackground() {
    clearTimeout(timer)
    timer = undefined
    request?.abort()
    request = undefined
    comparison = ''
  }

  async function loadBackground() {
    timer = undefined
    const account = currentAccount
    if (!document.hidden || !account || !anyActive(account)) return stopBackground()
    // Multiple tabs share the same polling interval. The tab's own sync before hiding
    // does not delay the first background fetch.
    try {
      const last = Number(localStorage.getItem(retrievalKey(account)) || 0)
      if (last !== ownRetrieval && Date.now() - last < 10000) {
        timer = setTimeout(loadBackground, 15000)
        return
      }
      localStorage.setItem(retrievalKey(account), String(Date.now()))
    } catch { /* Poll normally without localStorage. */ }
    const run = new AbortController()
    request = run
    try {
      const extra = comparison || (typeof version === 'number' && version
        ? '&' + new URLSearchParams({seit: version, privat: profile().persoenlich?.stand || 0}) : '')
      const reply = await fetch('/api/stand?posteingang=1' + extra, {
        credentials: 'include', redirect: 'error', cache: 'no-store',
        headers: {'X-Mitte-Profil': String(account)},
        signal: AbortSignal.any([run.signal, AbortSignal.timeout(20000)])
      })
      if (run.signal.aborted) return
      if (reply.status === 401) {
        reset()
        return
      }
      if (reply.status === 200) {
        const state = await reply.json()
        if (run.signal.aborted || state.konto !== account) return
        comparison = '&' + new URLSearchParams({seit: state.version, privat: state.privat})
        sync(state, true)
      }
    } catch {
      // On network loss in the background, calmly wait for the next attempt.
    } finally {
      if (request === run) request = undefined
      if (!run.signal.aborted && document.hidden && anyActive(account)) {
        timer = setTimeout(loadBackground, 15000)
      }
    }
  }

  function checkBackground() {
    const account = currentAccount
    if (document.hidden && account && anyActive(account)) {
      if (!timer && !request) timer = setTimeout(loadBackground, 5000)
    } else {
      stopBackground()
    }
  }

  function reset(share = true) {
    ++openOperation
    cancelVisibility?.()
    if (share && currentAccount) channel?.postMessage({konto: currentAccount, abgemeldet: true})
    stopBackground()
    clearCache(currentAccount)
    currentAccount = undefined
    latestMessages = 0
    latestNotices = 0
    divided.nachrichten.clear()
    divided.posteingang.clear()
    messagesSync(null)
    inboxSync(null)
    closeEntry()
  }

  function selectionHtml() {
    if (inDesktopApp()) {
      const notice = document.documentElement.dataset.desktopPosteingang === '1'
        ? 'Im Menü „Mitte“ schaltest du Mitteilungen für Nachrichten und den Posteingang getrennt ein oder aus.'
        : 'Im Menü „Mitte“ kannst du Mitteilungen für Nachrichten ein- oder ausschalten. Für Mitteilungen zum Posteingang brauchst du ein Update der App.'
      return `<section class="mailwahl" id="systemhinweise"><h2>Systembenachrichtigungen</h2>
        <p class="leise">${notice}</p></section>`
    }
    if (!supported()) {
      return `<section class="mailwahl" id="systemhinweise"><h2>Systembenachrichtigungen im Browser</h2>
        <p class="leise">Dieser Browser unterstützt keine Systembenachrichtigungen.</p></section>`
    }
    const account = profile().id
    const values = read(account)
    const allowed = Notification.permission === 'granted'
    const blocked = Notification.permission === 'denied'
    const noticeText = blocked
      ? 'Systembenachrichtigungen sind für diese Seite im Browser blockiert. Erlaube sie in den Browser-Einstellungen.'
      : ''
    return `<section class="mailwahl" id="systemhinweise"><h2>Systembenachrichtigungen im Browser</h2>
      <label><input id="system-nachrichten" type="checkbox" data-system="nachrichten" ${allowed && values.nachrichten ? 'checked' : ''}>Direkt- und Gruppennachrichten</label>
      <label><input id="system-posteingang" type="checkbox" data-system="posteingang" ${allowed && values.posteingang ? 'checked' : ''}>Posteingang (Erwähnungen, Antworten, Zuweisungen und weitere Hinweise)</label>
      <small>Gilt für diesen Browser, solange ein MITTE-OS-Tab geöffnet ist. Die Meldungen zeigen keine Nachrichtentexte.</small>
      <small role="status" id="systemstatus">${noticeText}</small></section>`
  }

  function synchronizeSwitch() {
    const area = $('#systemhinweise')
    if (!area || !supported()) return
    const account = profile().id
    const values = read(account)
    const allowed = Notification.permission === 'granted'
    const msg = $('#system-nachrichten')
    const mails = $('#system-posteingang')
    if (msg) msg.checked = allowed && values.nachrichten
    if (mails) mails.checked = allowed && values.posteingang
  }

  function connect() {
    const area = $('#systemhinweise')
    if (!area || !supported()) return
    const fields = [...area.querySelectorAll('input[data-system]')]
    const info = $('#systemstatus')
    for (const field of fields) {
      field.onchange = async () => {
        const account = profile().id
        const kind = field.dataset.system
        const to = field.checked
        const form = field.form
        if (to && Notification.permission === 'denied') {
          field.checked = false
          info.textContent = 'Systembenachrichtigungen sind im Browser blockiert. Erlaube sie in den Browser-Einstellungen.'
          return
        }
        if (to && Notification.permission !== 'granted') {
          for (const f of fields) f.disabled = true
          form?.setAttribute('data-geaendert', '')
          info.textContent = 'Berechtigung wird im Browser angefragt …'
          let result = 'default'
          try {
            result = await Notification.requestPermission()
          } catch {
            result = 'denied'
          } finally {
            for (const f of fields) f.disabled = false
            form?.removeAttribute('data-geaendert')
          }
          // During the request, the session can end or the account can change.
          if (leave || profile().id !== account) return
          if (result !== 'granted') {
            field.checked = false
            info.textContent = result === 'denied'
              ? 'Systembenachrichtigungen wurden blockiert. Du kannst sie in den Browser-Einstellungen erlauben.'
              : 'Keine Berechtigung erteilt.'
            return
          }
        }
        const fresh = {...read(account), [kind]: to}
        if (!save(account, fresh)) {
          synchronizeSwitch()
          info.textContent = 'Die Einstellung konnte nicht gespeichert werden. Prüfe den Website-Speicher im Browser und versuche es erneut.'
          return
        }
        if (to) sync(shared.lesestand())
        else {
          closeEntry(kind)
          divided[kind].clear()
          if (!anyActive(account)) clearCache(account)
          else {
            const state = readSeen(account)
            if (state[kind].length) saveSeen(account, {...state, [kind]: []})
          }
        }
        checkBackground()
        info.textContent = to ? 'Aktiviert' : 'Ausgeschaltet'
      }
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && document.hasFocus()) {
      if (!latestMessages) closeEntry('nachrichten')
      if (!latestNotices) closeEntry('posteingang')
    }
    checkBackground()
  })
  window.addEventListener('focus', () => {
    if (!latestMessages) closeEntry('nachrichten')
    if (!latestNotices) closeEntry('posteingang')
  })
  window.addEventListener('storage', e => {
    const account = currentAccount
    if (!account || e.key !== settingKey(account)) return
    for (const kind of Object.keys(divided)) {
      if (active(kind, account)) continue
      closeEntry(kind)
      divided[kind].clear()
    }
    synchronizeSwitch()
    checkBackground()
  })

  return {selectionHtml, verbinden: connect, sync, zuruecksetzen: reset, oeffnen: openEntry}
})()

// Installed desktop apps call these names inside the page. They cannot be updated together
// with the web version, so the former names have to stay available. Version 0.2.0 reads the
// inbox itself and needs the last two.
const systemhinweise = systemNotices, gemeinsam = shared, navigieren = navigate, profil = profile, weg = route
