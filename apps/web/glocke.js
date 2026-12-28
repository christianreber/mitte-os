// Die Glocke zeigt auf jeder Seite die ungelesenen Themen aus dem Posteingang.
// Direkt- und Gruppennachrichten behalten ihren eigenen Zähler in der Seitenleiste.
const glocke=(()=>{
  const grenze=6
  // Schalter und Menü bleiben bestehen, wenn die Kopfzeile neu gezeichnet wird.
  const schalter=document.createElement('button')
  schalter.type='button'
  schalter.id='glocke'
  schalter.className='symbol'
  schalter.setAttribute('popovertarget','glockenmenue')
  schalter.setAttribute('aria-haspopup','dialog')
  schalter.setAttribute('aria-expanded','false')
  schalter.innerHTML=icon('glocke')+'<span class="glockenzahl" aria-hidden="true" hidden></span>'
  const zahl=schalter.lastChild
  const menue=document.createElement('div')
  menue.id='glockenmenue'
  menue.tabIndex=-1
  menue.autofocus=true
  menue.setAttribute('popover','auto')
  menue.setAttribute('role','dialog')
  menue.setAttribute('aria-label','Posteingang')
  document.body.append(menue)
  let vorlage='', offen=false

  function inhalt(themen) {
    const liste=[...themen].slice(0,grenze)
    return `<div class="verteilt"><h2>Posteingang</h2>
        ${themen.size?knopf('post-lesen','Alle als gelesen markieren','','weiter'):''}</div>
      ${liste.length?`<div class="liste">${liste.map(e=>postzeile(e,'glocke-')).join('')}</div>`:
        '<p class="leer">Keine ungelesenen Hinweise.</p>'}
      <div class="verteilt glockenfuss">
        ${themen.size>grenze?knopf('post-alle','Alle '+themen.size+' ansehen','','weiter'):''}
        <a class="weiter" href="/os/konto/benachrichtigungen">Benachrichtigungen einstellen</a></div>`
  }
  function zeichnen(themen) {
    const html=inhalt(themen)
    if (html===vorlage) return
    const aktiv=menue.contains(document.activeElement)?document.activeElement:null
    const ziel=aktiv?.getAttribute('href'), aktion=aktiv?.dataset.aktion
    menue.innerHTML=vorlage=html
    // Neue Hinweise dürfen die Tastaturbedienung im offenen Menü nicht unterbrechen.
    if (aktiv && aktiv!==menue) {
      const neu=[...menue.querySelectorAll('a,button')].find(e=>ziel?e.getAttribute('href')===ziel:e.dataset.aktion===aktion)
      ;(neu||menue).focus({preventScroll:true})
    }
  }
  menue.addEventListener('beforetoggle',e=>{
    offen=e.newState==='open'
    schalter.setAttribute('aria-expanded',String(offen))
    if (offen) zeichnen(postThemen())
  })
  menue.addEventListener('toggle',()=>{
    // Geschlossen bleibt nichts zurück, was Kennungen oder Sprungziele der Startseite doppelt.
    if (!offen) menue.innerHTML=vorlage=''
  })

  function aktualisieren(fokus) {
    const themen=postThemen()
    const anzahl=themen.size
    zahl.textContent=anzahl>9?'9+':String(anzahl)
    zahl.hidden=!anzahl
    const titel=anzahl?`Posteingang · ${anzahl} ${anzahl===1?'ungelesenes Thema':'ungelesene Themen'}`:'Posteingang'
    schalter.title=titel
    schalter.setAttribute('aria-label',titel)
    $('header .oben').append(schalter)
    if (fokus) schalter.focus({preventScroll:true})
    if (offen) zeichnen(themen)
  }
  function schliessen() {
    if (offen) menue.hidePopover()
  }
  return {aktualisieren,schliessen,fokussiert:()=>document.activeElement===schalter}
})()
