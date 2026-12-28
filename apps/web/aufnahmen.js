// Aufnahmen stehen unter den Termindetails. Ein laufendes Video bleibt beim Abgleich unberührt.
const aufnahmen=(()=>{
  let abfrage=0,uhr
  function laenge(s) {
    if (s<60) return s+' Sek.'
    const minuten=Math.round(s/60)
    if (minuten<60) return minuten+' Min.'
    return Math.floor(minuten/60)+' Std.'+(minuten%60?' '+minuten%60+' Min.':'')
  }
  function groesse(bytes) {
    const [teiler,einheit]=bytes>=1e9?[1e9,'GB']:bytes>=1e6?[1e6,'MB']:[1e3,'KB']
    return (bytes/teiler).toLocaleString('de-DE',{maximumFractionDigits:1})+' '+einheit
  }
  const tag=t=>new Date(t).toLocaleString('de-DE',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})
  const kopfzeile=a=>`<strong>Aufnahme vom ${tag(a.beginn)}</strong><small>${[
    a.status==='fertig' && laenge(a.dauer),
    a.groesse>0 && groesse(a.groesse),
    a.status==='fehlgeschlagen' && 'Fehlgeschlagen',
    a.status==='geloescht' && 'Gelöscht'
  ].filter(Boolean).join(' · ')}</small>`
  function zeichnen(feld,termin,{aufnahmen:liste,aktiv}) {
    feld.hidden=!liste.length && !aktiv
    if (!feld.firstChild) feld.innerHTML=abschnitt('Aufnahmen')+'<small role="status"></small>'
    const stand=feld.querySelector('[role=status]')
    const meldung={startet:'Die Aufnahme startet …',laeuft:'Die Aufnahme läuft.',stoppt:'Die Aufnahme wird verarbeitet …'}[aktiv?.status] || ''
    if (stand.textContent!==meldung) stand.textContent=meldung
    const alt=new Map([...feld.querySelectorAll('article')].map(e=>[e.dataset.aufnahme,e]))
    for (const a of liste) {
      let e=alt.get(a.id)
      alt.delete(a.id)
      if (e?.dataset.status!==a.status) {
        const neu=document.createElement('article')
        neu.dataset.aufnahme=a.id
        neu.dataset.status=a.status
        const datei=`/api/termine/${termin}/aufnahme/${a.id}.mp4`
        neu.innerHTML=`<div class="aufnahme-kopf"><div>${kopfzeile(a)}</div>
          ${a.abspielbar?`<div class="aufnahme-aktionen">
            <a class="weiter" href="${datei}?download=1" download aria-label="Aufnahme vom ${tag(a.beginn)} herunterladen">${icon('herunterladen',16)} Herunterladen</a>
            ${a.loeschbar?'<button type="button" class="weiter" data-loeschen>Löschen</button>':''}
          </div>`:''}</div>
          ${a.abspielbar?`<video controls preload="metadata" playsinline src="${datei}" aria-label="Aufnahme vom ${tag(a.beginn)}"></video>`:''}`
        if (e) e.replaceWith(neu)
        else stand.after(neu)
        e=neu
        const taste=e.querySelector('[data-loeschen]')
        if (taste) taste.onclick=()=>loeschen(feld,termin,a.id)
      }
    }
    for (const e of alt.values()) e.remove()
  }
  async function abrufen(termin,befehl) {
    const r=await fetch('/api/termine/'+termin+'/aufnahme',{method:befehl?'POST':'GET',body:JSON.stringify(befehl),
      headers:{'X-Mitte-Profil':String(profil().id),'Content-Type':'application/json'}})
    if (!r.ok) throw Object.assign(new Error(),{status:r.status})
    return r.json()
  }
  function loeschen(feld,termin,aufnahme) {
    const form=termine.dialog('Aufnahme löschen?','<p>Das Video wird für alle aus MITTE gelöscht. Bereits heruntergeladene Kopien bleiben erhalten.</p>','Für alle löschen')
    form.onsubmit=async e=>{
      e.preventDefault()
      const taste=form.querySelector('[type=submit]')
      if (taste.disabled) return
      taste.disabled=true
      try {
        const neu=await abrufen(termin,{aktion:'loeschen',aufnahme})
        form.closest('dialog').close()
        if (feld.isConnected) {
          ++abfrage
          zeichnen(feld,termin,neu)
          planen(neu.aktiv)
        }
        hinweis('Aufnahme gelöscht.')
      } catch {
        form.querySelector('.termin-fehler').textContent='Löschen nicht möglich. Bitte versuche es erneut.'
        taste.disabled=false
      }
    }
  }
  function planen(aktiv) {
    clearTimeout(uhr)
    uhr=setTimeout(anzeigen,document.hidden?60000:aktiv?2000:15000)
  }
  async function anzeigen() {
    clearTimeout(uhr)
    const feld=$('[data-aufnahmen]'),nr=++abfrage,konto=profil().id
    if (!feld || !profil().aufnahmen) return
    const termin=feld.dataset.aufnahmen
    let neu
    try {
      neu=await abrufen(termin)
      if (nr!==abfrage || !feld.isConnected || konto!==profil().id) return
      zeichnen(feld,termin,neu)
    } catch (e) {
      // Wer nicht mehr eingeladen ist, behält auch keine geöffnete Aufnahme.
      if (nr===abfrage && [401,403,404].includes(e.status)) {
        feld.hidden=true
        return feld.replaceChildren()
      }
    }
    if (nr===abfrage) planen(neu?.aktiv)
  }
  // Ein Anruf öffnet sich in einem eigenen Tab. Beim Zurückkehren sofort nachsehen.
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden && $('[data-aufnahmen]')) void anzeigen()
  })
  return {anzeigen}
})()
