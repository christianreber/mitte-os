const abstimmungen=(()=>{
  function liste(beendet=false) {
    const jetzt=Date.now()
    return fragen.filter(f=>f.umfrage?.zentral && (istAbgeschlossen(f) || f.umfrage.frist<=jetzt)===beendet)
      .sort((a,b)=>(beendet?-1:1)*(a.umfrage.frist-b.umfrage.frist))
  }
  function zeilen(fragen) {
    return `<div class="liste">${fragen.map(f=>{
      const ende=istAbgeschlossen(f)?Math.min(f.verlauf.at(-1).zeit,f.umfrage.frist):f.umfrage.frist
      const datum=new Date(ende).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})
      return `<a class="reihe" href="/os/frage/${f.id}?aus=abstimmungen">
        <span class="ergebnis">${icon('vergleich',18)}</span>
        <span class="beschreibung"><strong>${text(f.titel)}</strong>
          <small>${projektname(f.projekt)} · ${ende>Date.now()?'Bis':'Beendet am'} ${datum} · ${f.umfrage.ohneNamen?'Namen ausgeblendet':'Namen sichtbar'}</small>
        </span>${icon('rechts',16)}</a>`
    }).join('') || '<p class="leer">Hier gibt es gerade keine Abstimmungen.</p>'}</div>`
  }
  function ueberschrift() {
    const aktiv=seite==='entscheidungen'?'entscheidungen':id==='beendet'?'abstimmungen/beendet':'abstimmungen'
    return kopf('Abstimmungen',`<a class="primaer" href="/os/frage/neu?abstimmung=1&amp;aus=abstimmungen">${icon('plus',16)} Neue Abstimmung</a>`)+
      `<div class="reiter">${[['abstimmungen','Aktiv'],['abstimmungen/beendet','Beendet'],['entscheidungen','Entscheidungen']]
        .map(([ziel,titel])=>`<a href="/os/${ziel}" ${ziel===aktiv?'aria-current="page"':''}>${titel}</a>`).join('')}</div>`
  }
  function start() {
    const offen=liste()
    return offen.length?`<section>${abschnitt('Aktive Abstimmungen','<a class="weiter" href="/os/abstimmungen">Alle ansehen →</a>')}${zeilen(offen.slice(0,3))}</section>`:''
  }
  return {start,kopf:ueberschrift,seite:()=>ueberschrift()+
    '<p class="leise">Hier sammeln wir Meinungsbilder für alle Mitglieder. Entscheidungen halten wir gesondert fest.</p>'+zeilen(liste(id==='beendet'))}
})()
