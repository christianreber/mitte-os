// Direktnachrichten und Gruppenchats. Aufbau und Verhalten sind an die Chat-Bausteine von
// coss ui angelehnt (https://coss.com/ui/chat) und für diese Oberfläche ohne React neu geschrieben.
const chat = (() => {
  const formen = {
    antworten:'<path d="M9 15 4 10l5-5"/><path d="M4 10h10a6 6 0 0 1 6 6v3"/>',
    reagieren:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><path d="M9 9.5h.01M15 9.5h.01"/>',
    mehr:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
    kopieren:'<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9"/>',
    sendet:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    gesendet:'<path d="m5 13 4 4L19 7"/>',
    gelesen:'<path d="m2 13 4 4L16 7"/><path d="m11 16 1 1L22 7"/>',
    fehler:'<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>'
  }
  const symbol = (name,mass=16) => `<svg aria-hidden="true" width="${mass}" height="${mass}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${formen[name]}</svg>`
  const wortlaut = {sendet:'Wird gesendet',gesendet:'Gesendet',gelesen:'Gelesen',fehler:'Nicht gesendet'}
  const randnah = 64

  // Alles gilt nur für das geöffnete Gespräch und den laufenden Besuch.
  let besuch = null
  let vorlage = []
  // Eigene Nachrichten, deren Speicherung der Server noch nicht bestätigt hat.
  const unbestaetigt = new Map()
  // Zuletzt bekannte Reaktionen je Gespräch. Beim erneuten Öffnen fehlt so nichts bis zur Antwort.
  const bekannteReaktionen = new Map()
  // Eigene Klicks gelten sofort, auch wenn dazwischen noch ein älterer Stand eintrifft.
  const wuensche = new Map()

  const ich = () => profil().id
  const uhrzeit = zeit => new Date(zeit).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})
  const kontoname = nr => nr===ich() ? 'Du' : daten.konten.find(k => k.konto===nr)?.name || 'Ehemaliges Mitglied'
  const kontobild = nr => bild(nr===ich() ? profil().name : daten.konten.find(k => k.konto===nr)?.name || '?')
  const feldVon = nr => $('#nachrichtenverlauf')?.querySelector('[data-nachricht="'+CSS.escape(nr)+'"]')
  const gesperrt = m => !!m.id && meldestelle.gesperrt('nachrichten',m.id)

  function zustand(m) {
    if (unbestaetigt.has(m.id)) return unbestaetigt.get(m.id)
    return !Array.isArray(m.an) && m.gelesen.includes(m.an) ? 'gelesen' : 'gesendet'
  }
  function auszug(m) {
    if (gesperrt(m)) return 'Nachricht in Prüfung'
    const kurz = beitraege.kurz(m.inhalt)
    return kurz.length>200 ? kurz.slice(0,200)+'…' : kurz
  }

  // --- Darstellung ---

  function bezug(m,verlauf) {
    if (!m.antwortAuf) return ''
    const original = verlauf.find(n => n.id===m.antwortAuf)
    if (!original) return '<div class="chatbezug"><strong>Ursprüngliche Nachricht</strong><span>Nicht mehr verfügbar</span></div>'
    const wer = original.von===profil().name ? 'Du' : original.von
    return `<button type="button" class="chatbezug" data-chat="zum-original" data-ziel="${text(original.id)}" aria-label="${text('Zur ursprünglichen Nachricht von '+(wer==='Du'?'dir':wer))}">
      <strong>${text(wer)}</strong><span>${text(auszug(original))}</span></button>`
  }

  function werkzeuge(m) {
    if (!m.id || m.anruf || gesperrt(m)) return ''
    const wessen = m.von===profil().name ? 'deine Nachricht' : 'Nachricht von '+m.von
    const knopf = (art,titel,mehr='') => `<button type="button" data-chat="${art}" title="${titel}" aria-label="${text(titel+' · '+wessen)}" ${mehr}>${symbol(art)}</button>`
    return `<div class="nachrichtenleiste" role="group" aria-label="Aktionen für ${text(wessen)}">
      ${profil().chat ? knopf('reagieren','Reagieren','aria-haspopup="menu" aria-expanded="false"')+knopf('antworten','Antworten') : ''}
      ${knopf('mehr','Weitere Aktionen','aria-haspopup="menu" aria-expanded="false"')}
    </div>`
  }

  // Hier steht nur, was sich an einer Nachricht nicht laufend ändert. Gruppierung, Reaktionen
  // und Zustellung ergänzt „anpassen“. So laden Bilder und Umfragen beim Abgleich nicht neu.
  function nachricht(m,schluessel,verlauf) {
    const eigen = m.von===profil().name
    const wer = eigen ? 'Du' : m.von
    const inhalt = m.anruf ? `<p class="anrufvermerk">${icon('telefon',15)}${gemeinsam.anruftext(m)}</p>${eigen ? '' : gemeinsam.rueckruf(m.von)}` :
      gesperrt(m) ? meldestelle.stelle('nachrichten',m.id) :
      m.umfrage && m.inhalt===m.umfrage.titel ? '' :
      chatregeln.lang(m.inhalt) ? `<div class="nachrichtentext lang" id="text-${text(m.id||schluessel)}">${beitraege.lesen(m.inhalt)}</div>
        <button type="button" class="mehrtext" data-chat="ausklappen" aria-expanded="false" aria-controls="text-${text(m.id||schluessel)}"><span>Mehr anzeigen</span>${icon('unten',13)}</button>` :
      `<div class="nachrichtentext">${beitraege.lesen(m.inhalt)}</div>`
    return `<div class="nachricht${eigen ? ' eigen' : ''}${m.anruf ? ' anruf' : ''}" role="article" tabindex="-1" data-chatteil="${text(schluessel)}"
      data-verlauf-zeit="${Number(m.zeit)}" data-nachricht="${text(m.id||'')}" aria-label="${text(wer+', '+chatregeln.tagesname(m.zeit)+' um '+uhrzeit(m.zeit))}">
      <div class="nachrichtenkopf">${profilverweis(m.von,text(wer))} <time datetime="${new Date(m.zeit).toISOString()}">${uhrzeit(m.zeit)}</time></div>
      <div class="blasenzeile">
        <div class="blase">${bezug(m,verlauf)}${inhalt}${umfragen.rahmen(m,'nachrichten/'+m.id)}</div>
        ${werkzeuge(m)}
      </div>
      <div class="reaktionschips"></div>
      <div class="nachrichtenfuss"></div>
    </div>`
  }

  function gliedern(g) {
    const teile = [], tage = new Map()
    for (const [i,z] of chatregeln.gliedern(g.verlauf,besuch.neuAb).entries()) {
      if (z.neuerTag) {
        const tag = chatregeln.tag(z.m.zeit), nr = tage.get(tag)||0
        tage.set(tag,nr+1)
        const schluessel = 'tag-'+tag+(nr ? '-'+nr : '')
        teile.push({schluessel,html:`<div class="tagesmarke" data-chatteil="${schluessel}"><span>${text(chatregeln.tagesname(z.m.zeit))}</span></div>`})
      }
      if (z.neu) teile.push({schluessel:'neu',html:'<div class="leselinie" data-chatteil="neu" role="separator">Ab hier neu</div>'})
      const schluessel = z.m.id || 'alt-'+i
      teile.push({schluessel,html:nachricht(z.m,schluessel,g.verlauf),z})
    }
    if (!teile.length) teile.push({schluessel:'leer',html:`<div class="chatleer" data-chatteil="leer">
      ${icon('chat',26)}<strong>Noch keine Nachrichten</strong><span>Schreibe ${text(g.name)} die erste Nachricht.</span></div>`})
    return teile
  }

  // Wer zurückkehrt oder das Gespräch neu öffnet, sieht die Linie über der ersten ungelesenen
  // Nachricht. Wer am Ende mitliest, braucht sie nicht.
  function betreten(g) {
    if (besuch?.ziel!==g.ziel) {
      verlassen()
      besuch = {ziel:g.ziel,neuAb:null,offen:new Set(),bekannt:null,unten:true,ungesehen:0,abwesend:true}
    }
    if (besuch.neuAb && !g.verlauf.some(m => m.id===besuch.neuAb)) besuch.neuAb = null
    if (g.neu.length && !besuch.neuAb && (besuch.abwesend || !besuch.unten)) besuch.neuAb = g.neu[0].id
    besuch.abwesend = false
  }

  function verlauf(g) {
    betreten(g)
    vorlage = gliedern(g)
    return `<div class="chatrahmen">
        <div id="nachrichtenverlauf" role="log" aria-label="Verlauf" tabindex="0" data-ziel="${text(g.ziel)}">${vorlage.map(t => t.html).join('')}${termine.verlauf('chat',g.verlauf.find(m => m.id)?.id)}</div>
        <button type="button" class="nach-unten" data-chat="ende" hidden>${icon('unten',15)}<span></span></button>
      </div>
      <div class="tippzeile" role="status"></div>
      <div class="chatstatus" role="status" hidden><span></span><button type="button" data-chat="verbinden">Jetzt versuchen</button></div>`
  }

  function antwortvorschau(g,nr) {
    const original = nr && g?.verlauf.find(m => m.id===nr)
    if (!original) return ''
    const wer = original.von===profil().name ? 'deine Nachricht' : text(original.von)
    return `<div class="zitat">
      <div><strong>Antwort an ${wer}</strong><span>${text(auszug(original))}</span></div>
      <button type="button" data-chat="antwort-entfernen" aria-label="Antwortbezug entfernen" title="Antwortbezug entfernen (Esc)">${icon('schliessen',15)}</button>
    </div>`
  }

  // --- Reaktionen ---

  const reaktionenVon = nr => {
    const liste = (bekannteReaktionen.get(besuch?.start)?.[nr] || []).map(([zeichen,konten]) => [zeichen,[...konten]])
    for (const [zeichen,aktiv] of wuensche.get(nr) || []) {
      const eintrag = liste.find(r => r[0]===zeichen)
      if (!eintrag && aktiv) liste.push([zeichen,[ich()]])
      else if (eintrag && eintrag[1].includes(ich())!==aktiv) eintrag[1] = aktiv ? [...eintrag[1],ich()] : eintrag[1].filter(k => k!==ich())
    }
    return liste.filter(([,konten]) => konten.length)
  }
  function chips(el,nr,ruhig=false) {
    const rahmen = el.querySelector('.reaktionschips')
    const liste = nr ? reaktionenVon(nr) : []
    const stand = JSON.stringify(liste)
    if (rahmen.dataset.stand===stand) return
    rahmen.dataset.stand = stand
    const vorher = new Set([...rahmen.children].map(c => c.dataset.zeichen))
    const fokus = rahmen.contains(document.activeElement) && document.activeElement.dataset.zeichen
    rahmen.innerHTML = liste.map(([zeichen,konten]) => {
      const eigen = konten.includes(ich())
      const namen = new Intl.ListFormat('de').format(konten.map(kontoname))
      return `<button type="button" class="${ruhig || vorher.has(zeichen) ? '' : 'neu'}" data-chat="reaktion" data-zeichen="${zeichen}" aria-pressed="${eigen}"
        aria-label="${text(chatregeln.reaktionen[zeichen]+' von '+namen+'. '+(eigen ? 'Reaktion entfernen' : 'Ebenso reagieren'))}"><span aria-hidden="true">${zeichen}</span><span aria-hidden="true">${konten.length}</span></button>`
    }).join('')
    if (fokus) (rahmen.querySelector('[data-zeichen="'+fokus+'"]') || el).focus({preventScroll:true})
  }
  async function reagieren(nr,zeichen) {
    const aktiv = !reaktionenVon(nr).some(([z,konten]) => z===zeichen && konten.includes(ich()))
    if (!wuensche.has(nr)) wuensche.set(nr,new Map())
    const eigene = wuensche.get(nr), start = besuch.start
    eigene.set(zeichen,aktiv)
    zeigen()
    let stand
    try {
      const antwort = await fetch('/api/chat/reaktion',{method:'PUT',headers:kopfzeilen(true),body:JSON.stringify({nachricht:nr,zeichen,aktiv})})
      if (antwort.status===401) return zurStartseite()
      if (!antwort.ok) throw new Error(antwort.status)
      stand = await antwort.json()
    } catch (fehler) {
      hinweis(fehler.message==='429' ? 'Zu viele Reaktionen hintereinander. Bitte warte kurz.' : 'Die Reaktion konnte nicht gespeichert werden. Bitte versuche es erneut.')
    }
    // Ein zweiter Klick während der Übertragung bleibt maßgeblich.
    if (eigene.get(zeichen)===aktiv) eigene.delete(zeichen)
    if (!eigene.size && wuensche.get(nr)===eigene) wuensche.delete(nr)
    if (stand) bekannteReaktionen.set(start,stand.reaktionen)
    zeigen()
    function zeigen() {
      const el = feldVon(nr)
      if (!el) return
      const unten = besuch.unten
      chips(el,nr)
      if (unten) ende()
    }
  }

  // --- Laufende Anpassungen ohne Neuzeichnen ---

  function fuss(el,z) {
    const {m} = z, eigen = m.von===profil().name && !m.anruf
    const stand = eigen ? zustand(m) : ''
    const offen = stand==='sendet' || stand==='fehler'
    const inhalt = eigen && (z.letzte || offen) ? `${stand}` : ''
    const ziel = el.querySelector('.nachrichtenfuss')
    if (ziel.dataset.stand!==inhalt) {
      ziel.dataset.stand = inhalt
      ziel.innerHTML = inhalt ? `<time>${uhrzeit(m.zeit)}</time><span class="zustellung ${stand}">${symbol(stand,14)}${wortlaut[stand]}</span>${stand==='fehler' ? '<button type="button" data-chat="erneut">Erneut senden</button>' : ''}` : ''
    }
    // Auf eine noch nicht gespeicherte Nachricht kann sich nichts beziehen.
    const leiste = el.querySelector('.nachrichtenleiste')
    if (leiste) leiste.hidden = offen
  }
  function klappen(el,offen) {
    const taste = el.querySelector('.mehrtext')
    if (!taste) return
    taste.setAttribute('aria-expanded',String(offen))
    taste.firstElementChild.textContent = offen ? 'Weniger anzeigen' : 'Mehr anzeigen'
    el.classList.toggle('ausgeklappt',offen)
  }
  function anpassen(el,z,ruhig) {
    el.classList.toggle('erste',z.erste)
    el.classList.toggle('letzte',z.letzte)
    klappen(el,besuch.offen.has(z.m.id))
    for (const verweis of el.querySelectorAll('.seitenverweis')) {
      const adresse = verweis.getAttribute('href')
      if (/^\/os\/mitglieder\/\d+$/.test(adresse)) verweis.classList.add('erwaehnung')
      if (adresse==='/os/mitglieder/'+ich()) verweis.classList.add('dich')
    }
    chips(el,z.m.id,ruhig)
    fuss(el,z)
  }

  // Beim Abgleich bleiben Schreibfeld, Scrollpunkt, Umfragen und Bilder bestehen.
  // Ersetzt werden nur Nachrichten, deren Inhalt sich wirklich geändert hat.
  const quelle = new WeakMap()
  function abgleichen(html) {
    const alt = $('#nachrichtenverlauf')
    if (!alt || !besuch || alt.dataset.ziel!==besuch.ziel) return false
    const neu = document.createElement('template')
    neu.innerHTML = html
    const ziel = neu.content.querySelector('#nachrichtenverlauf')
    if (ziel?.dataset.ziel!==alt.dataset.ziel) return false
    const gleich = ['.kopf','.gruppenmitglieder>summary','.gruppenmitglieder>div']
    if (gleich.some(s => !$('#seite '+s)!==!neu.content.querySelector(s))) return false
    for (const s of gleich) {
      const bisher = $('#seite '+s), jetzt = neu.content.querySelector(s)
      if (bisher && !bisher.isEqualNode(jetzt)) bisher.replaceWith(jetzt)
    }
    const vorhanden = new Map([...alt.querySelectorAll(':scope>[data-chatteil]')].map(el => [el.dataset.chatteil,el]))
    let termin = alt.querySelector(':scope>[data-termine]')
    if (!termin && ziel.querySelector('[data-termine]')) alt.append(termin = ziel.querySelector('[data-termine]'))
    let anker = termin
    for (const {schluessel,html} of vorlage.toReversed()) {
      let el = vorhanden.get(schluessel)
      vorhanden.delete(schluessel)
      if (!el || quelle.get(el)!==html) {
        const frisch = document.createElement('template')
        frisch.innerHTML = html
        const ersatz = frisch.content.firstElementChild
        quelle.set(ersatz,html)
        if (el) {
          const fokus = el.contains(document.activeElement) && document.activeElement.dataset.chat
          el.replaceWith(ersatz)
          if (fokus) (ersatz.querySelector('[data-chat="'+fokus+'"]') || ersatz).focus({preventScroll:true})
        } else alt.insertBefore(ersatz,anker)
        el = ersatz
      }
      anker = el
    }
    for (const el of vorhanden.values()) el.remove()
    return true
  }

  // --- Scrollen ---

  const amEnde = () => !$('#nachrichtenverlauf') || !!besuch?.unten
  function ende(sanft=false) {
    const v = $('#nachrichtenverlauf')
    if (!v) return
    v.scrollTo({top:v.scrollHeight,behavior:sanft && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'instant'})
  }
  function sprungtaste() {
    const taste = $('.nach-unten')
    if (!taste) return
    taste.hidden = besuch.unten
    const n = besuch.ungesehen
    const titel = n ? (n===1 ? '1 neue Nachricht' : n+' neue Nachrichten') : 'Zum Ende'
    if (taste.lastElementChild.textContent!==titel) taste.lastElementChild.textContent = titel
    taste.classList.toggle('mit-neuen',n>0)
  }
  // Von mehreren angehefteten Tagen bleibt nur der oberste sichtbar.
  function tageOrdnen(v) {
    const marken = [...v.querySelectorAll(':scope>.tagesmarke')], rand = v.getBoundingClientRect().top+12
    const aktuell = marken.findLastIndex(m => m.getBoundingClientRect().top<=rand)
    marken.forEach((m,i) => m.classList.toggle('ueberholt',i<aktuell))
  }
  function gescrollt(v) {
    if (!besuch) return
    besuch.unten = v.scrollHeight-v.clientHeight-v.scrollTop<=randnah
    tageOrdnen(v)
    if (besuch.unten) {
      besuch.ungesehen = 0
      gemeinsam.gelesen()
    }
    sprungtaste()
  }
  let groesse
  function scrollVerbinden(v) {
    groesse?.disconnect()
    // Nachgeladene Bilder und ein wachsendes Schreibfeld verschieben das Ende.
    // Wer hochgescrollt hat, liest ungestört weiter.
    const halten = () => { if (besuch?.unten) ende() }
    v.addEventListener('scroll',() => { schwebend.schliessen(); gescrollt(v) },{passive:true})
    v.addEventListener('load',halten,true)
    v.addEventListener('umfragengroesse',halten)
    // Ein Link im gekürzten Teil wird beim Ansteuern mit der Tastatur sichtbar.
    v.addEventListener('focusin',e => {
      const el = e.target.closest('.nachricht:not(.ausgeklappt)')
      if (!el || !e.target.closest('.nachrichtentext.lang') || !e.target.matches(':focus-visible')) return
      besuch.offen.add(el.dataset.nachricht)
      klappen(el,true)
    })
    groesse = new ResizeObserver(halten)
    groesse.observe(v)
  }

  function nachher(g,bleibt) {
    const v = $('#nachrichtenverlauf')
    if (!v || !g) return verlassen()
    const zeilen = vorlage.filter(t => t.z)
    const elemente = new Map([...v.querySelectorAll(':scope>[data-chatteil]')].map(el => [el.dataset.chatteil,el]))
    if (!bleibt) for (const {schluessel,html} of vorlage) quelle.set(elemente.get(schluessel),html)
    const einstieg = !besuch.bekannt
    besuch.bekannt ??= new Set()
    besuch.start = g.verlauf.find(m => m.id && !unbestaetigt.has(m.id))?.id
    let eigene = false
    for (const {schluessel,z} of zeilen) {
      const el = elemente.get(schluessel), neu = !besuch.bekannt.has(schluessel)
      anpassen(el,z,neu || einstieg)
      if (!neu) continue
      besuch.bekannt.add(schluessel)
      if (einstieg) continue
      el.classList.add('eingetroffen')
      if (z.m.von===profil().name) eigene ||= z.m===g.verlauf.at(-1)
      else if (!besuch.unten) besuch.ungesehen++
    }
    if (!bleibt) scrollVerbinden(v)
    const linie = elemente.get('neu')
    if (einstieg && linie) {
      ende()
      const versatz = linie.getBoundingClientRect().top-v.getBoundingClientRect().top
      if (versatz<34) v.scrollTo({top:v.scrollTop+versatz-34,behavior:'instant'})
      besuch.unten = v.scrollHeight-v.clientHeight-v.scrollTop<=randnah
      if (!besuch.unten) besuch.ungesehen = g.neu.length
    } else if (besuch.unten || eigene || !bleibt) {
      ende()
      besuch.unten = true
    }
    tageOrdnen(v)
    sprungtaste()
    tippende()
    statuszeile()
    verbinden()
  }

  // --- Verbindung zum Server ---

  const kopfzeilen = json => ({'X-Mitte-Profil':String(ich()),...json && {'Content-Type':'application/json'}})
  let leitung = null
  function trennen() {
    leitung?.abbruch.abort()
    clearTimeout(leitung?.uhr)
    leitung?.weiter?.()
    leitung = null
  }
  // Nur das sichtbare Gespräch hält eine Anfrage offen.
  function verbinden() {
    const start = besuch?.start
    if (!profil().chat || !start || document.hidden) return trennen()
    if (leitung?.start===start) return
    trennen()
    leitung = {start,abbruch:new AbortController(),fehler:0,kennt:'',schreiben:[]}
    void lauschen(leitung)
  }
  async function lauschen(l) {
    while (l===leitung) {
      let pause = 0
      try {
        const antwort = await fetch('/api/chat?nachricht='+l.start+'&kennt='+l.kennt,{headers:kopfzeilen(),signal:l.abbruch.signal})
        if (l!==leitung) return
        if (antwort.status===401) return zurStartseite()
        if (antwort.status===403 || antwort.status===404) {
          l.gesperrt = true
          return statuszeile()
        }
        if (!antwort.ok) throw new Error(antwort.status)
        const stand = await antwort.json()
        if (l!==leitung) return
        l.fehler = 0
        l.kennt = stand.stand
        bekannteReaktionen.set(l.start,stand.reaktionen)
        // Neue Nachrichten und Lesevermerke holt der gemeinsame Abgleich.
        if (l.verlauf!==stand.verlauf) planen(0)
        l.verlauf = stand.verlauf
        l.schreiben = stand.schreiben
        const unten = besuch.unten
        for (const {schluessel,z} of vorlage) if (z?.m.id) {
          const el = $('#nachrichtenverlauf>[data-chatteil="'+CSS.escape(schluessel)+'"]')
          if (el) chips(el,z.m.id)
        }
        tippende()
        if (unten) ende()
      } catch {
        if (l!==leitung) return
        l.fehler++
        // Ohne bekannten Stand antwortet der Server sofort. Sonst bliebe der Hinweis bis zu 25 Sekunden stehen.
        l.kennt = ''
        pause = Math.min(30000,1000*2**Math.min(5,l.fehler))
      }
      statuszeile()
      if (pause) await new Promise(weiter => {
        l.weiter = weiter
        l.uhr = setTimeout(weiter,pause)
      })
    }
  }
  function sofort() {
    if (leitung?.gesperrt) trennen()
    clearTimeout(leitung?.uhr)
    leitung?.weiter?.()
    verbinden()
    zurueckImTab()
  }

  function statuszeile() {
    const zeile = $('.chatstatus')
    if (!zeile) return
    const g = gemeinsam.gespraeche().find(g => g.ziel===besuch?.ziel)
    const fehlend = g?.an.filter(name => !mitgliedskonto(name)) || []
    const [meldung,aktion] = !navigator.onLine ? ['Du bist offline. Dein Entwurf bleibt erhalten.'] :
      leitung?.gesperrt ? ['Du hast keinen Zugriff mehr auf dieses Gespräch.','Erneut prüfen'] :
      leitung?.fehler ? ['Verbindung unterbrochen. Wird wiederhergestellt …','Jetzt versuchen'] :
      fehlend.length ? [new Intl.ListFormat('de').format(fehlend)+(fehlend.length===1 ? ' ist' : ' sind')+' nicht mehr aktiv. Beginne für weitere Nachrichten ein neues Gespräch.'] : []
    zeile.hidden = !meldung
    if (zeile.firstElementChild.textContent!==(meldung||'')) zeile.firstElementChild.textContent = meldung||''
    zeile.lastElementChild.hidden = !aktion
    zeile.lastElementChild.textContent = aktion||''
    $('#direktnachricht')?.classList.toggle('gesperrt',!!leitung?.gesperrt || fehlend.length>0)
  }

  // --- Wer gerade schreibt ---

  function tippende() {
    const zeile = $('.tippzeile')
    if (!zeile) return
    const konten = leitung && !leitung.fehler ? leitung.schreiben : []
    const stand = konten.join()
    if ((zeile.dataset.stand||'')===stand) return
    zeile.dataset.stand = stand
    const namen = konten.map(kontoname)
    const satz = namen.length>2 ? 'Mehrere Personen schreiben' : new Intl.ListFormat('de').format(namen)+(namen.length===1 ? ' schreibt' : ' schreiben')
    zeile.innerHTML = konten.length ? `<span class="teamfotos">${konten.slice(0,3).map(kontobild).join('')}</span>
      <span class="punkte" aria-hidden="true"><i></i><i></i><i></i></span><span>${text(satz)}</span>` : ''
  }
  // Höchstens alle drei Sekunden melden. Nach vier Sekunden ohne Eingabe gilt die Pause als Ende.
  // Bricht der Tab ab, verfällt die Anzeige auf dem Server nach sechs Sekunden.
  let gemeldet = null
  function tippen(inhalt) {
    const nr = besuch?.start
    if (!profil().chat || !nr) return
    if (!inhalt.trim()) return aufhoeren()
    if (gemeldet && gemeldet.nr!==nr) aufhoeren()
    clearTimeout(gemeldet?.uhr)
    if (!gemeldet || Date.now()-gemeldet.zeit>3000) {
      gemeldet = {nr,zeit:Date.now()}
      schreibmeldung(nr,true)
    }
    gemeldet.uhr = setTimeout(aufhoeren,4000)
  }
  function aufhoeren(senden=true) {
    if (!gemeldet) return
    clearTimeout(gemeldet.uhr)
    const {nr} = gemeldet
    gemeldet = null
    if (senden) schreibmeldung(nr,false)
  }
  const schreibmeldung = (nachricht,aktiv) => void fetch('/api/chat/schreibt',{
    method:'PUT',keepalive:true,headers:kopfzeilen(true),body:JSON.stringify({nachricht,aktiv})
  }).catch(() => {})

  // --- Senden ---

  // Die Bestätigung des Servers räumt die Schreibanzeige der anderen selbst ab.
  function sendet(nr) {
    unbestaetigt.set(nr,'sendet')
    aufhoeren(false)
    if (besuch) besuch.neuAb = null
  }
  function zustaendeZeigen() {
    for (const {schluessel,z} of vorlage) {
      const el = z && $('#nachrichtenverlauf>[data-chatteil="'+CSS.escape(schluessel)+'"]')
      if (el) fuss(el,z)
    }
  }
  function bestaetigt(nummern) {
    let neu = false
    for (const nr of nummern) neu = unbestaetigt.delete(nr) || neu
    if (!neu) return
    zustaendeZeigen()
    if (besuch && !besuch.start) {
      besuch.start = nummern.find(nr => vorlage.some(t => t.schluessel===nr))
      verbinden()
    }
  }
  function fehlgeschlagen() {
    if (!unbestaetigt.size) return
    for (const nr of unbestaetigt.keys()) unbestaetigt.set(nr,'fehler')
    zustaendeZeigen()
  }
  function erneut() {
    for (const nr of unbestaetigt.keys()) unbestaetigt.set(nr,'sendet')
    zustaendeZeigen()
    erneutSenden()
  }

  // --- Schwebende Auswahl, Menü und Namensliste ---

  const schwebend = (() => {
    let el, anker, nachrichtNr, zuletzt = {}
    function bereit() {
      if (el) return
      el = document.createElement('div')
      el.id = 'chatmenue'
      el.setAttribute('popover','auto')
      document.body.append(el)
      el.addEventListener('toggle',e => {
        if (e.newState!=='closed') return
        zuletzt = {anker,zeit:Date.now()}
        anker?.setAttribute('aria-expanded','false')
        anker?.closest('.nachricht')?.classList.remove('aktiv')
        anker = null
      })
      el.addEventListener('keydown',e => {
        const tasten = [...el.querySelectorAll('button')], i = tasten.indexOf(document.activeElement)
        const ziel = {ArrowDown:i+1,ArrowRight:i+1,ArrowUp:i-1,ArrowLeft:i-1,Home:0,End:-1}[e.key]
        if (ziel===undefined) return
        e.preventDefault()
        tasten.at(ziel%tasten.length).focus()
      })
    }
    function oeffnen(taste,art,html,bezeichnung) {
      bereit()
      // Der Klick auf die Taste hat das offene Menü bereits geschlossen.
      if (zuletzt.anker===taste && Date.now()-zuletzt.zeit<250) return
      el.className = art
      el.setAttribute('role','menu')
      el.setAttribute('aria-label',bezeichnung)
      el.innerHTML = html
      anker = taste
      const zeile = taste.closest('.nachricht')
      nachrichtNr = zeile.dataset.nachricht
      zeile.classList.add('aktiv')
      taste.setAttribute('aria-expanded','true')
      el.showPopover()
      const ort = taste.closest('.nachrichtenleiste').getBoundingClientRect()
      vorschlaegeAusrichten(el,{oben:ort.top,unten:ort.bottom,links:zeile.classList.contains('eigen') ? ort.right-el.offsetWidth : ort.left})
      el.querySelector('button').focus({preventScroll:true})
    }
    function schliessen() {
      if (el?.matches(':popover-open')) el.hidePopover()
      personen.schliessen()
    }
    return {oeffnen,schliessen,nr:() => nachrichtNr}
  })()

  // Wer reagiert hat, erscheint beim Überfahren, beim Fokus und bei langem Tippen.
  const personen = (() => {
    let el, uhr, chip, langGedrueckt = false
    function zeigen(taste) {
      const nr = taste.closest('.nachricht')?.dataset.nachricht
      const konten = reaktionenVon(nr).find(([z]) => z===taste.dataset.zeichen)?.[1]
      if (!konten || !taste.isConnected) return
      if (!el) {
        el = document.createElement('div')
        el.id = 'reaktionspersonen'
        el.setAttribute('role','tooltip')
        el.setAttribute('popover','manual')
        document.body.append(el)
      }
      chip = taste
      el.innerHTML = `<strong>${taste.dataset.zeichen} ${text(chatregeln.reaktionen[taste.dataset.zeichen])}</strong><ul>${konten.map(k => `<li>${kontobild(k)}<span>${text(kontoname(k))}</span></li>`).join('')}</ul>`
      el.showPopover()
      const ort = taste.getBoundingClientRect()
      vorschlaegeAusrichten(el,{oben:ort.top,unten:ort.bottom,links:taste.closest('.eigen') ? ort.right-el.offsetWidth : ort.left})
    }
    function schliessen() {
      clearTimeout(uhr)
      chip = null
      if (el?.matches(':popover-open')) el.hidePopover()
    }
    const spaeter = (tun,ms) => { clearTimeout(uhr); uhr = setTimeout(tun,ms) }
    const ziel = e => e.target.closest?.('.reaktionschips button')
    document.addEventListener('pointerover',e => {
      if (e.pointerType!=='mouse') return
      const taste = ziel(e)
      if (taste && taste!==chip) spaeter(() => zeigen(taste),300)
      else if (!taste && !e.target.closest?.('#reaktionspersonen')) spaeter(schliessen,150)
      else clearTimeout(uhr)
    })
    document.addEventListener('focusin',e => {
      const taste = ziel(e)
      if (taste?.matches(':focus-visible')) zeigen(taste)
      else if (chip && !taste) schliessen()
    })
    document.addEventListener('pointerdown',e => {
      const taste = ziel(e)
      langGedrueckt = false
      if (taste && e.pointerType!=='mouse') spaeter(() => { langGedrueckt = true; zeigen(taste) },500)
      else if (!taste) schliessen()
    })
    for (const art of ['pointerup','pointercancel']) document.addEventListener(art,e => { if (e.pointerType!=='mouse') clearTimeout(uhr) })
    document.addEventListener('contextmenu',e => { if (ziel(e) && langGedrueckt) e.preventDefault() })
    document.addEventListener('keydown',e => { if (e.key==='Escape') schliessen() })
    // Langes Tippen zeigt nur die Namen und ändert nichts.
    const nurGezeigt = () => { const war = langGedrueckt; langGedrueckt = false; return war }
    return {schliessen,nurGezeigt}
  })()

  function auswahlOeffnen(taste) {
    const nr = taste.closest('.nachricht').dataset.nachricht
    const eigene = new Set(reaktionenVon(nr).filter(([,konten]) => konten.includes(ich())).map(([z]) => z))
    schwebend.oeffnen(taste,'reaktionswahl',Object.entries(chatregeln.reaktionen).map(([zeichen,name]) =>
      `<button type="button" role="menuitemcheckbox" aria-checked="${eigene.has(zeichen)}" data-chat="waehlen" data-zeichen="${zeichen}" title="${name}" aria-label="${name}">${zeichen}</button>`).join(''),'Reaktion auswählen')
  }
  function menueOeffnen(taste) {
    const nr = taste.closest('.nachricht').dataset.nachricht
    const m = daten.nachrichten.find(m => m.id===nr)
    const melden = meldestelle.flagge('nachrichten',m.id,m.von).replace('class="symbol meldeflagge"','class="meldeflagge" role="menuitem"').replace('</button>','<span>Nachricht melden</span></button>')
    schwebend.oeffnen(taste,'aktionsmenue',`
      <button type="button" role="menuitem" data-chat="kopieren">${symbol('kopieren')}<span>Text kopieren</span></button>
      <button type="button" role="menuitem" data-chat="info">${icon('info',16)}<span>Details anzeigen</span></button>${melden}`,'Weitere Aktionen')
  }
  async function kopieren(nr) {
    const el = feldVon(nr), m = daten.nachrichten.find(m => m.id===nr)
    const inhalt = el?.querySelector('.nachrichtentext')?.innerText.trim() || beitraege.kurz(m.inhalt)
    try {
      await navigator.clipboard.writeText(inhalt)
      hinweis('Text kopiert.')
    } catch { hinweis('Der Text konnte nicht kopiert werden.') }
  }
  function details(nr) {
    const m = daten.nachrichten.find(m => m.id===nr)
    const zeit = new Date(m.zeit).toLocaleString('de-DE',{dateStyle:'full',timeStyle:'short'})
    const gruppe = Array.isArray(m.an), eigen = m.von===profil().name
    const stand = zustand(m)
    const zeilen = [['Von',eigen ? 'Dir' : m.von],['An',new Intl.ListFormat('de').format([m.an].flat().map(n => n===profil().name ? 'dich' : n))],['Gesendet',zeit+' Uhr']]
    if (eigen) zeilen.push(['Status',gruppe || stand!=='gesendet' ? wortlaut[stand] : 'Gesendet, noch nicht gelesen'])
    const reaktionen = reaktionenVon(nr)
    if (reaktionen.length) zeilen.push(['Reaktionen',reaktionen.map(([z,konten]) => z+' '+new Intl.ListFormat('de').format(konten.map(kontoname))).join('\n')])
    const d = document.createElement('dialog')
    d.className = 'nachrichtendetails'
    d.setAttribute('aria-labelledby','detailtitel')
    d.innerHTML = `<div class="verteilt"><h2 id="detailtitel">Nachricht</h2><button type="button" class="symbol" aria-label="Schließen">${icon('schliessen',16)}</button></div>
      <blockquote>${text(auszug(m))}</blockquote>
      <dl>${zeilen.map(([k,w]) => `<div><dt>${k}</dt><dd>${text(w)}</dd></div>`).join('')}</dl>
      ${eigen && gruppe ? '<p class="leise">In Gruppen zeigt MITTE OS nicht, wer eine Nachricht gelesen hat.</p>' : ''}`
    d.querySelector('button').onclick = () => d.close()
    d.onclick = e => { if (e.target===d) d.close() }
    d.onclose = () => {
      d.remove()
      feldVon(nr)?.querySelector('[data-chat=mehr]')?.focus({preventScroll:true})
    }
    document.body.append(d)
    d.showModal()
  }
  function hervorheben(nr) {
    const el = feldVon(nr)
    if (!el) return hinweis('Die ursprüngliche Nachricht ist nicht mehr verfügbar.')
    beitragZeigen(el)
    el.focus({preventScroll:true})
  }

  document.addEventListener('click',e => {
    const taste = e.target.closest('[data-chat]')
    if (!taste || !daten) {
      if (e.target.closest('#chatmenue')) schwebend.schliessen()
      return
    }
    const nr = taste.closest('.nachricht')?.dataset.nachricht || schwebend.nr()
    switch (taste.dataset.chat) {
      case 'reagieren': auswahlOeffnen(taste); break
      case 'mehr': menueOeffnen(taste); break
      case 'waehlen': schwebend.schliessen(); void reagieren(nr,taste.dataset.zeichen); break
      case 'reaktion': if (!personen.nurGezeigt()) { personen.schliessen(); void reagieren(nr,taste.dataset.zeichen) } break
      case 'antworten': gemeinsam.antworten(nr); break
      case 'antwort-entfernen': gemeinsam.antworten(); break
      case 'zum-original': hervorheben(taste.dataset.ziel); break
      case 'kopieren': schwebend.schliessen(); void kopieren(nr); break
      case 'info': schwebend.schliessen(); details(nr); break
      case 'erneut': erneut(); break
      case 'verbinden': sofort(); break
      case 'ende': ende(true); $('#nachrichtenverlauf').focus({preventScroll:true}); break
      case 'ausklappen': {
        const offen = taste.getAttribute('aria-expanded')!=='true', el = taste.closest('.nachricht')
        besuch.offen[offen ? 'add' : 'delete'](el.dataset.nachricht)
        klappen(el,offen)
        if (!offen) el.scrollIntoView({block:'nearest'})
        gescrollt($('#nachrichtenverlauf'))
        break
      }
    }
  })
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) {
      aufhoeren()
      if (besuch) besuch.abwesend = true
    }
    if (daten) verbinden()
  })
  for (const art of ['online','offline']) window.addEventListener(art,() => {
    if (!daten || !besuch) return
    if (art==='online') sofort()
    statuszeile()
  })

  function verlassen() {
    aufhoeren()
    trennen()
    groesse?.disconnect()
    schwebend.schliessen()
    besuch = null
    vorlage = []
  }

  // Bis der Arbeitsbereich geladen ist, zeigt ein direkt geöffnetes Gespräch seinen Aufbau.
  const seite = document.querySelector('#seite[aria-busy]')
  if (seite && /^\/os\/nachrichten\/(?!neu)./.test(location.pathname)) {
    seite.innerHTML = '<div class="chatladen"><span class="nur-vorlesen">Gespräch wird geladen …</span><i></i><i></i><i></i><i></i></div>'
  }

  return {verlauf,abgleichen,nachher,verlassen,antwortvorschau,amEnde,tippen,sendet,bestaetigt,fehlgeschlagen}
})()
