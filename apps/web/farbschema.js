// Läuft vor den Stylesheets, damit beim Laden keine helle Seite aufblitzt.
// Die Auswahl gilt für diesen Browser und gehört nicht zum Konto.
const farbschema=(()=>{
  const schluessel='mitte-farbschema'
  const namen={hell:'Hell',dunkel:'Dunkel',system:'Wie das System'}
  const system=matchMedia('(prefers-color-scheme: dark)')
  const gueltig=wert=>Object.hasOwn(namen,wert)?wert:'hell'
  function lesen() {
    try { return gueltig(localStorage.getItem(schluessel)) } catch { return 'hell' }
  }
  let auswahl=lesen()

  function anwenden() {
    const dunkel=auswahl==='dunkel' || (auswahl==='system' && system.matches)
    const {dataset}=document.documentElement
    dataset.farbschema=dunkel?'dunkel':'hell'
    // Die Desktop-App stimmt Fensterrahmen und eigene Dialoge darauf ab.
    dataset.farbwahl=auswahl
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dunkel?'#1b1a17':'#faf7ef')
  }
  function uebernehmen() {
    auswahl=lesen()
    anwenden()
    const feld=document.querySelector('#farbwahl')
    if (feld) feld.value=auswahl
  }
  // Ohne Browserspeicher gilt die Auswahl nur bis zum Neuladen.
  function waehlen(wert) {
    auswahl=gueltig(wert)
    anwenden()
    try {
      localStorage.setItem(schluessel,auswahl)
      return localStorage.getItem(schluessel)===auswahl
    } catch { return false }
  }

  function auswahlHtml() {
    return `<label for="farbwahl">Farben</label>
      <select id="farbwahl" aria-describedby="farbhilfe">${Object.entries(namen).map(([wert,name])=>
        `<option value="${wert}"${wert===auswahl?' selected':''}>${name}</option>`).join('')}</select>
      <small id="farbhilfe">„Wie das System“ wechselt mit den Einstellungen deines Geräts. Die Auswahl gilt nur hier, nicht in anderen Browsern oder auf anderen Geräten.</small>
      <small id="farbinfo" role="status"></small>`
  }
  function verbinden() {
    const feld=document.querySelector('#farbwahl')
    if (feld) feld.onchange=()=>{
      document.querySelector('#farbinfo').textContent=waehlen(feld.value)?'':
        'Dein Browser speichert die Auswahl nicht. Sie gilt bis zum Neuladen.'
    }
  }

  anwenden()
  system.addEventListener('change',anwenden)
  addEventListener('storage',e=>{ if (e.key===schluessel || e.key===null) uebernehmen() })
  addEventListener('pageshow',e=>{ if (e.persisted) uebernehmen() })
  return {waehlen,auswahlHtml,verbinden}
})()
