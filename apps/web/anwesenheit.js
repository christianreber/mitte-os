// Nur echte Eingaben oder das Öffnen des Fensters zählen als Aktivität.
// Ein sichtbarer, aber unbenutzter Tab ruft nur die Liste ab.
const anwesenheit=(()=>{
  // Im Video zählt Aktivität weiterhin, die Mitgliederliste bleibt im Arbeitsbereich.
  const nurMelden=document.currentScript.hasAttribute('data-nur-melden')
  const einzelkonto=Number(document.body.dataset.konto)
  let kontakte=[],zuletzt=0,aktiv=true,konto,anfrage,fenster,zeiger='',verzoegerung,fest=false
  function zeigen() {
    const taste=document.querySelector('#anwesend')
    if (!taste) return
    if (einzelkonto) {
      taste.hidden=!kontakte.length
      taste.textContent=kontakte.length+' online'
      taste.title=kontakte.length+' online in MITTE OS · Mitglieder anzeigen'
      taste.setAttribute('aria-label',taste.title)
      return
    }
    const sichtbar=new Set(kontakte)
    const leute=daten.konten.filter(p=>p.status==='aktiv' && sichtbar.has(p.konto))
      .sort((a,b)=>a.name.localeCompare(b.name,'de'))
    taste.hidden=!leute.length
    const titel=leute.length+' online'
    taste.setAttribute('aria-label',titel+' · Mitglieder anzeigen')
    const avatare=leute.slice(0,4).map(p=>mitgliedsbild(p.name,p.foto)).join('')+
      (leute.length>4?'<span class="weitere">+'+(leute.length-4)+'</span>':'')+
      `<span class="onlinetext" data-anzahl="${leute.length}">Online</span>`
    if (taste.vorlage!==avatare) taste.innerHTML=taste.vorlage=avatare
    taste.setAttribute('aria-expanded',String(!!fenster))
    // Mit der Maus genügt das Darüberfahren, ein Klick ändert nichts. Tastatur und
    // Vorlesehilfen lösen einen Klick ohne Zeiger aus, beim Tippen fehlt das Darüberfahren.
    taste.onmousedown=e=>{ if (zeiger==='mouse') e.preventDefault() }
    taste.onclick=e=>{
      if (zeiger==='mouse' && e.detail) return
      if (fenster) schliessen()
      else {
        fest=true
        oeffnen(!e.detail || zeiger==='')
      }
    }
    if (fenster) {
      if (leute.length) liste(leute)
      else schliessen()
    }
    if (leute.length && location.pathname==='/os/mitglieder' && location.search==='?online=1') {
      history.replaceState(history.state,'',location.pathname)
      fest=true
      oeffnen()
    }
  }
  function liste(leute) {
    const ul=fenster.querySelector('ul')
    const html=leute.map(p=>`<li><a href="/os/mitglieder/${p.konto}">${mitgliedsbild(p.name,p.foto)}${text(p.name)}</a>
      ${p.konto===konto?'<small>Du</small>':`<span class="zeile"><a href="/os/${text(gemeinsam.direkt(p.name))}" class="symbol" aria-label="Nachricht an ${text(p.name)}" title="Nachricht schreiben">${icon('post',18)}</a>${anrufe.taste(p.konto,p.name,true)}</span>`}</li>`).join('')
    if (ul.vorlage===html) return
    const name=el=>el.getAttribute('href')??el.dataset.wert
    const fokus=ul.contains(document.activeElement)?name(document.activeElement):null
    ul.innerHTML=ul.vorlage=html
    if (fokus) Array.from(ul.querySelectorAll('a,button')).find(el=>name(el)===fokus)?.focus({preventScroll:true})
  }
  function ausrichten() {
    const ort=document.querySelector('#anwesend')?.getBoundingClientRect()
    if (!fenster || !ort?.width) return
    fenster.style.top=ort.bottom+6+'px'
    fenster.style.right=Math.max(12,Math.min(innerWidth-ort.right,innerWidth-fenster.offsetWidth-12))+'px'
  }
  // Die Liste liegt außerhalb der Kopfzeile, weil diese bei jedem Abgleich neu entsteht.
  function oeffnen(mitFokus=false) {
    clearTimeout(verzoegerung)
    verzoegerung=undefined
    if (fenster) return
    fenster=document.createElement('div')
    fenster.className='onlinefenster'
    fenster.popover='manual'
    fenster.setAttribute('role','dialog')
    fenster.setAttribute('aria-labelledby','onlinetitel')
    fenster.innerHTML=`<h2 id="onlinetitel">Gerade online</h2><ul></ul>`
    fenster.onclick=e=>{ if (e.target.closest('a,[data-aktion]')) schliessen() }
    fenster.onfocusout=e=>{ if (e.relatedTarget && !e.relatedTarget.closest('.onlinefenster,#anwesend')) schliessen() }
    document.body.append(fenster)
    zeigen()
    if (!fenster) return
    fenster.showPopover()
    ausrichten()
    if (mitFokus) fenster.querySelector('a').focus()
  }
  function schliessen() {
    clearTimeout(verzoegerung)
    verzoegerung=undefined
    if (!fenster) return
    fest=false
    const alt=fenster,zurueck=alt.contains(document.activeElement)
    fenster=null
    const taste=document.querySelector('#anwesend')
    taste?.setAttribute('aria-expanded','false')
    if (zurueck) taste?.focus()
    alt.remove()
  }
  // Kurze Pausen verhindern Flackern beim Vorbeifahren und auf dem Weg in die Liste.
  function schweben(e) {
    if (e.pointerType!=='mouse' || fest) return
    const drin=e.type==='pointerover' && e.target.closest?.('.onlinefenster,#anwesend')
    if (!!drin===!!fenster) {
      clearTimeout(verzoegerung)
      verzoegerung=undefined
    } else verzoegerung??=setTimeout(drin?oeffnen:schliessen,drin?100:250)
  }
  async function abrufen() {
    if (!konto || document.hidden || anfrage) return
    if (nurMelden ? !aktiv : !document.querySelector('#anwesend')) return
    const nr=konto,melden=aktiv
    aktiv=false
    zuletzt=Date.now()
    anfrage=true
    try {
      const antwort=await fetch('/api/anwesenheit',{method:melden?'PUT':'GET',headers:{'X-Mitte-Profil':String(nr)}})
      if (nurMelden) return
      if (!antwort.ok) throw new Error()
      const liste=await antwort.json()
      if ((einzelkonto || profil().id)!==nr) return
      kontakte=liste
    } catch { kontakte=[] }
    finally { anfrage=false }
    zeigen()
  }
  function aktualisieren() {
    if (konto!==profil().id) {
      schliessen()
      konto=profil().id
      kontakte=[]
      aktiv=true
      zuletzt=0
    }
    zeigen()
    if (Date.now()-zuletzt>10000) void abrufen()
  }
  function melden() {
    if (document.hidden) return
    aktiv=true
    if (Date.now()-zuletzt>20000) void abrufen()
  }
  for (const art of ['keydown','pointerdown','wheel','touchmove']) {
    document.addEventListener(art,melden,{passive:true,capture:true})
  }
  document.addEventListener('visibilitychange',melden)
  setInterval(abrufen,20000)
  if (!einzelkonto) {
    document.addEventListener('pointerover',schweben)
    document.documentElement.addEventListener('pointerleave',schweben)
    document.addEventListener('pointerdown',e=>{
      zeiger=e.pointerType
      if (fenster && !e.target.closest('.onlinefenster,#anwesend')) schliessen()
    },true)
    document.addEventListener('keydown',e=>{
      zeiger=''
      if (e.key!=='Escape' || !fenster) return
      e.stopPropagation()
      schliessen()
    },true)
    addEventListener('resize',ausrichten)
  }
  if (einzelkonto && !nurMelden) {
    const link=document.createElement('a')
    link.id='anwesend'
    link.hidden=true
    link.href='/os/mitglieder?online=1'
    link.target='_blank'
    link.rel='noopener noreferrer'
    document.querySelector('header').append(link)
  }
  if (einzelkonto) {
    konto=einzelkonto
    void abrufen()
  }
  return {aktualisieren}
})()
