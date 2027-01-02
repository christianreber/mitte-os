const {intern: internal} = require('./addresses.cjs')

function signInPage(url, place) {
  return internal(url, place) && ['/anmelden', '/zweiter-faktor'].includes(new URL(url).pathname)
}

// The request is always for mitte.de, without a restricted list of
// accounts.
function valid(options) {
  const value = options?.challenge
  return options?.rpId === 'mitte.de' && options.userVerification === 'required' &&
    (options.allowCredentials === undefined || (Array.isArray(options.allowCredentials) && !options.allowCredentials.length)) &&
    typeof value === 'string' && /^[\w-]{43}$/.test(value) && Buffer.from(value, 'base64url').toString('base64url') === value
}

// Encode the assertion unchanged. The actual verification stays in the
// service.
function reply(data, challenge) {
  if (!data) return {fehler: 'abbruch'}
  const {clientDataJSON, authenticatorData, signature, userHandle} = data
  if (![data.id, clientDataJSON, authenticatorData, signature, userHandle].every(value =>
    Buffer.isBuffer(value) && value.length)) return {fehler: 'bestaetigung'}
  const source = JSON.parse(clientDataJSON.toString('utf8'))
  // User presence (1) and user verification (4) must be set in the first flag byte.
  if (source.type !== 'webauthn.get' || source.origin !== 'https://mitte.de' ||
      source.challenge !== challenge || source.crossOrigin || authenticatorData.length < 37 ||
      (authenticatorData[32] & 5) !== 5) return {fehler: 'bestaetigung'}
  const id = data.id.toString('base64url')
  const response = {}
  for (const [name, value] of Object.entries({clientDataJSON, authenticatorData, signature, userHandle})) {
    response[name] = value.toString('base64url')
  }
  return {passkey: {id, rawId: id, type: 'public-key', clientExtensionResults: {}, response}}
}

function signIn({ipcMain, web, fenster: view, laden: load, sichtbar: visible, ort: place}) {
  let cancel
  function stop() {
    cancel?.()
  }
  const allowed = e => !web.isDestroyed() && e.sender === web && e.senderFrame &&
    e.senderFrame === web.mainFrame && signInPage(e.senderFrame.url, place)
  web.on('did-start-navigation', details => {
    if (details.isMainFrame && !details.isSameDocument) stop()
  })
  web.on('render-process-gone', stop)
  web.on('destroyed', stop)
  view.on('hide', stop)
  ipcMain.on('passkey-abbrechen', e => { if (allowed(e)) stop() })
  ipcMain.handle('passkey', async (e, options) => {
    if (cancel || !allowed(e) || !visible() || !view.isFocused() || !valid(options)) return {fehler: 'anfrage'}
    const frame = e.senderFrame
    let deadline
    try {
      const mac = load()
      const data = await new Promise(done => {
        cancel = () => { done(null); mac.abbrechen() }
        deadline = setTimeout(stop, 90000)
        mac.start(Buffer.from(options.challenge, 'base64url'), done)
      })
      if (!allowed(e) || web.mainFrame !== frame || !visible()) return {fehler: 'abbruch'}
      return reply(data, options.challenge)
    } catch {
      return {fehler: 'anfrage'}
    } finally {
      clearTimeout(deadline)
      cancel = undefined
    }
  })
  return stop
}

module.exports = {anmelden: signIn, antwort: reply, gueltig: valid}
