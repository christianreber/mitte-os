// Aufnahmen stehen unter den Termindetails. Ein laufendes Video bleibt beim Abgleich unberührt.
const aufnahmen=(()=>{
  let abfrage=0,uhr
  const laenge=s=>s>=3600?Math.floor(s/3600)+' Std. '+Math.round(s%3600/60)+' Min.':Math.max(1,Math.round(s/60))+' Min.'
  const tag=t=>new Date(t).toLocaleString('de-DE',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})
  const kopfzeile=a=>`<strong>Aufnahme vom ${tag(a.beginn)}</strong><small>${[
    a.status==='fertig' && laenge(a.dauer),
    a.status==='fehlgeschlagen' && 'Fehlgeschlagen',
    a.status==='geloescht'?'Gelöscht':a.status!=='fehlgeschlagen' && 'Wird am '+tag(a.bis)+' automatisch gelöscht'
  ].filter(Boolean).join(' · ')}</small>`
  function zeichnen(feld,termin,liste) {
    feld.hidden=!liste.length
    if (!feld.firstChild) feld.innerHTML=abschnitt('Aufnahmen')
    const alt=new Map([...feld.querySelectorAll('article')].map(e=>[e.dataset.aufnahme,e]))
    for (const a of liste) {
      let e=alt.get(a.id)
      alt.delete(a.id)
      if (e?.dataset.status!==a.status) {
        const neu=document.createElement('article')
        neu.dataset.aufnahme=a.id
        neu.dataset.status=a.status
        neu.innerHTML=`<div class="aufnahme-kopf"><div>${kopfzeile(a)}</div>${a.loeschbar?'<button type="button" class="weiter" data-loeschen>Löschen</button>':''}</div>
          ${a.abspielbar?`<video controls controlslist="nodownload" preload="metadata" playsinline src="/api/termine/${termin}/aufnahme/${a.id}.mp4" aria-label="Aufnahme vom ${tag(a.beginn)}"></video>`:''}`
        if (e) e.replaceWith(neu)
        else feld.append(neu)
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
    return (await r.json()).aufnahmen
  }
  function loeschen(feld,termin,aufnahme) {
    const form=termine.dialog('Aufnahme löschen?','<p>Das Video wird für alle gelöscht. Das lässt sich nicht rückgängig machen.</p>','Für alle löschen')
    form.onsubmit=async e=>{
      e.preventDefault()
      const taste=form.querySelector('[type=submit]')
      if (taste.disabled) return
      taste.disabled=true
      try {
        const liste=await abrufen(termin,{aktion:'loeschen',aufnahme})
        ++abfrage
        form.closest('dialog').close()
        if (feld.isConnected) zeichnen(feld,termin,liste)
        hinweis('Aufnahme gelöscht.')
      } catch {
        form.querySelector('.termin-fehler').textContent='Löschen nicht möglich. Bitte versuche es erneut.'
        taste.disabled=false
      }
    }
  }
  async function anzeigen() {
    clearTimeout(uhr)
    const feld=$('[data-aufnahmen]'),nr=++abfrage,konto=profil().id
    if (!feld || !profil().aufnahmen) return
    const termin=feld.dataset.aufnahmen
    try {
      const liste=await abrufen(termin)
      if (nr!==abfrage || !feld.isConnected || konto!==profil().id) return
      zeichnen(feld,termin,liste)
    } catch (e) {
      // Wer nicht mehr eingeladen ist, behält auch keine geöffnete Aufnahme.
      if (nr===abfrage && [401,403,404].includes(e.status)) {
        feld.hidden=true
        return feld.replaceChildren()
      }
    }
    if (nr===abfrage) uhr=setTimeout(anzeigen,document.hidden?60000:15000)
  }
  return {anzeigen}
})()
