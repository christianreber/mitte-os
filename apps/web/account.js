// Even after navigating back, the header should match the signed-in account.
(() => {
  // Old direct links can also arrive on the public site or after sign-in.
  if (/^#(?:aufgaben?|projekte?|fragen?|entscheidungen|entscheidung|beschluss|teams|mitglieder|nachrichten|wissen|konto|suche|info|abgeschlossen|entwurf)(?:[/?]|$)/.test(location.hash)) {
    const target='/os/'+location.hash.slice(1)
    if (location.pathname==='/') return location.replace(target)
    if (location.pathname==='/anmelden') return location.replace('/anmelden?weiter='+encodeURIComponent(target))
  }
  async function sync() {
    if (document.hidden) return
    try {
      const reply=await fetch('/api/sitzung')
      if (reply.ok && String((await reply.json()).id)!==document.body.dataset.konto) {
        // Stay on the current website subpage when switching accounts.
        if (document.body.classList.contains('zugang')) location.replace('/')
        else location.reload()
      }
    } catch {}
  }
  addEventListener('pageshow',e=>{ if (e.persisted) sync() })
  document.addEventListener('visibilitychange',sync)
})()
