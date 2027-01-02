const {ipcRenderer, contextBridge} = require('electron')

// Only the signed Mac app starts this query. The web page gets no access to the
// native interface, not even through an embedded frame.
if (process.isMainFrame && process.platform === 'darwin' && process.argv.includes('--mitte-passkey') &&
    location.origin === 'https://mitte.de' && ['/anmelden', '/zweiter-faktor'].includes(location.pathname)) {
  let run
  function cancel() {
    if (!run) return
    run.abort()
    run = null
    const button = document.getElementById('passkey-anmelden')
    if (button) button.disabled = false
    ipcRenderer.send('passkey-abbrechen')
  }
  window.addEventListener('pagehide', cancel)
  window.addEventListener('submit', e => { if (e.target.id === 'anmeldung') cancel() }, true)
  window.addEventListener('click', async e => {
    const button = e.target.closest?.('#passkey-anmelden')
    const formElement = document.getElementById('anmeldung')
    if (!button || !formElement) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (!e.isTrusted || run || button.disabled) return
    const statusMessage = document.querySelector('#passkey-anmelden + [role=alert]')
    if (statusMessage) statusMessage.textContent = ''
    const operation = run = new AbortController()
    button.disabled = true
    let sent = false
    const deadline = setTimeout(() => operation.abort(), 15000)
    try {
      const r = await fetch('/api/passkeys/anmelden', {method: 'PUT', signal: operation.signal, redirect: 'error'})
      if (r.status === 429) {
        if (statusMessage && run === operation) statusMessage.textContent = 'Zu viele Anmeldeversuche. Bitte warte einen Moment.'
        return
      }
      if (!r.ok) throw new Error()
      const options = await r.json()
      clearTimeout(deadline)
      if (operation.signal.aborted) throw new Error()
      const {passkey, fehler: error} = await ipcRenderer.invoke('passkey', options)
      if (run !== operation) return
      if (!passkey) {
        if (statusMessage) statusMessage.textContent = error === 'abbruch' ?
          'Es wurde kein Passkey verwendet. Du kannst es erneut versuchen.' :
          'Die Bestätigung fehlt. Versuche es erneut oder melde dich mit Passwort und Code an.'
        return
      }
      const form = document.createElement('form')
      form.method = 'post'
      form.action = '/zweiter-faktor'
      for (const [name, value] of [['passkey', JSON.stringify(passkey)], ['weiter', formElement.elements.weiter.value]]) {
        const field = document.createElement('input')
        field.type = 'hidden'
        field.name = name
        field.value = value
        form.append(field)
      }
      document.body.append(form)
      form.submit()
      sent = true
    } catch {
      if (statusMessage && run === operation) statusMessage.textContent =
        'Die Anmeldung ist gerade nicht möglich. Prüfe die Verbindung und versuche es erneut.'
    } finally {
      clearTimeout(deadline)
      if (run === operation) {
        run = null
        button.disabled = sent
      }
    }
  }, true)
}

// No interface for the web page. The fixed read access only returns IDs and
// conversation targets, no texts, photos, or contact details from the profile.
function readState() {
  if (window.mitteDesktop) return window.mitteDesktop.state
  // The web version before the rename knows the same access as "gemeinsam".
  return (typeof shared === 'undefined' ? gemeinsam : shared).lesestand()
}

if (process.isMainFrame && location.pathname.startsWith('/os/')) {
  // Only the main process can pass a validated notification target.
  ipcRenderer.on('mitteilung-oeffnen', (_e, path, account, version) => {
    contextBridge.executeInMainWorld({
      func: (target, recipient, state) => {
        if (window.mitteDesktop) return void window.mitteDesktop.open(target, recipient)
        // The web version before the rename uses the German names.
        const notices = typeof systemNotices !== 'undefined' ? systemNotices :
          typeof systemhinweise !== 'undefined' ? systemhinweise : undefined
        const change = typeof navigate === 'function' ? navigate : typeof navigieren === 'function' ? navigieren : undefined
        if (notices?.oeffnen) {
          void notices.oeffnen(target, recipient, state)
        } else if (change) {
          // Do not lose drafts through reloading, even with an older interface.
          change(target)
        }
      },
      args: [path, account, version]
    })
  })
  window.addEventListener('DOMContentLoaded', () => {
    const navigation = document.getElementById('navigation')
    const expo = !navigation && window.navigator?.userAgent.split(' ').includes('MitteExpo/1')
    if (!navigation && !expo) return
    // Earlier apps can only use a video room in the browser.
    document.documentElement.dataset.video = ''
    // Only change fixed labels of the desktop view. User content stays untouched.
    function appName() {
      const fields = ['#navigation a[href="/os/neuigkeiten"]', '#profilmenue [data-aktion="info"]']
      if (document.body.dataset.seite === 'info') fields.push('#seite > .kopf h1', '#seite > .mission > p')
      for (const field of document.querySelectorAll(fields.join(','))) {
        for (const node of field.childNodes) {
          if (node.nodeType === Node.TEXT_NODE && node.data.includes('MITTE OS')) {
            node.data = node.data.replace('MITTE OS', 'Mitte')
          }
        }
      }
      if (document.title.endsWith(' · MITTE OS')) {
        document.title = document.body.dataset.seite === 'info' ? 'Über Mitte' : document.title.replace(/ · MITTE OS$/, ' · Mitte')
      }
    }
    // Only report whether it is ringing. Names do not leave the web
    // interface.
    let ringing = false
    function syncCall() {
      const now = !!document.body.dataset.anruf
      if (now !== ringing) ipcRenderer.send('anruf', ringing = now)
    }
    new MutationObserver(syncCall).observe(document.body, {attributes: true, attributeFilter: ['data-anruf']})
    syncCall()
    let last, initialSyncPending = true
    function sync() {
      if (navigation) appName()
      if (document.hidden) return
      const field = navigation?.querySelector('.zahl.nachrichten')
      if (!field && !expo) return
      let state
      try {
        state = contextBridge.executeInMainWorld({func: readState})
      } catch {
        // With a changed web interface, the visible counter remains usable.
      }
      const number = expo ? state?.post?.length : field.hidden ? 0 : Number(field.textContent)
      if (!Number.isSafeInteger(number) || number < 0) return
      const comparison = JSON.stringify([number, state])
      if (comparison === last) return
      last = comparison
      initialSyncPending = false
      ipcRenderer.send('nachrichten', number, state)
    }
    const observer = new MutationObserver(sync)
    if (expo) window.addEventListener('mitte-read', sync)
    else observer.observe(navigation, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden']
    })
    // A new state can replace a read message with a new one.
    const header = document.querySelector('body > header')
    if (header) observer.observe(header, {childList: true})
    document.addEventListener('visibilitychange', () => {
      ipcRenderer.send('verdeckt', document.hidden)
      if (!document.hidden) {
        // Navigation can finish loading while the window is still hidden.
        // Without an initial count the first incoming message becomes the baseline.
        last = undefined
        if (initialSyncPending || expo) sync()
      }
    })
    if (document.hidden) ipcRenderer.send('verdeckt', true)
    sync()
  })
}

// The history stays in the existing row. The web page gets no access to the local
// icon selection or to installing updates.
if (process.isMainFrame && ['http:', 'https:'].includes(location.protocol)) {
  const windows = process.platform === 'win32'
  // On Windows, Electron opens the system dialog even for a silent suggestion. A failed
  // login can also show the form at /zweiter-faktor.
  if (windows && ['/anmelden', '/zweiter-faktor'].includes(location.pathname)) {
    contextBridge.executeInMainWorld({func: () => {
      if (window.PublicKeyCredential) PublicKeyCredential.isConditionalMediationAvailable = async () => false
    }})
  }
  const history = document.createElement('div')
  history.id = 'mac-verlauf'
  history.setAttribute('role', 'group')
  history.setAttribute('aria-label', 'Verlauf')
  history.hidden = true
  if (windows) {
    const menu = document.createElement('button')
    menu.setAttribute('aria-label', 'Mitte-Menü')
    menu.setAttribute('aria-haspopup', 'menu')
    menu.title = 'Mitte-Menü (Alt)'
    menu.id = 'mitte-menue'
    menu.addEventListener('click', e => { if (e.isTrusted) ipcRenderer.send('menue') })
    history.append(menu)
  }
  const arrows = [-1, 1].map(direction => {
    const button = document.createElement('button')
    button.type = 'button'
    button.title = direction === -1 ? 'Zurück' : 'Vorwärts'
    button.setAttribute('aria-label', button.title)
    button.addEventListener('click', e => {
      if (e.isTrusted) ipcRenderer.send('verlauf', direction)
    })
    history.append(button)
    return button
  })
  ipcRenderer.on('anordnung', (_e, {zurueck: back, vor: before, zoom, update}) => {
    arrows[0].disabled = !back
    arrows[1].disabled = !before
    history.hidden = !windows && !back && !before
    if (windows) for (const button of arrows) button.hidden = !back && !before
    const style = document.documentElement.style
    style.setProperty('--mac-links', (windows ? 12 : 88) / zoom + 'px')
    style.setProperty('--mac-hoehe', 52 / zoom + 'px')
    style.setProperty('--mac-rechts', ((windows ? 154 : 16) + (update ? 120 : 0)) / zoom + 'px')
  })
  window.addEventListener('DOMContentLoaded', () => {
    // The desktop app provides its own native find on the page.
    document.documentElement.dataset.desktopSuche = '1'
    document.body.append(history)
    document.documentElement.dataset.desktopPosteingang = '1'
    ipcRenderer.send('anordnung')
  })
}
