const ballots=(()=>{
  function list(ended=false) {
    const now=Date.now()
    return questions.filter(f=>f.umfrage?.zentral && (isCompleted(f) || f.umfrage.frist<=now)===ended)
      .sort((a,b)=>(ended?-1:1)*(a.umfrage.frist-b.umfrage.frist))
  }
  function lines(questions) {
    return `<div class="liste">${questions.map(f=>{
      const end=isCompleted(f)?Math.min(f.verlauf.at(-1).zeit,f.umfrage.frist):f.umfrage.frist
      const date=new Date(end).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})
      return `<a class="reihe" href="/os/frage/${f.id}?aus=abstimmungen">
        <span class="ergebnis">${icon('vergleich',18)}</span>
        <span class="beschreibung"><strong>${text(f.titel)}</strong>
          <small>${projectName(f.projekt)} · ${end>Date.now()?'Bis':'Beendet am'} ${date} · ${f.umfrage.ohneNamen?'Namen ausgeblendet':'Namen sichtbar'}</small>
        </span>${icon('rechts',16)}</a>`
    }).join('') || '<p class="leer">Hier gibt es gerade keine Abstimmungen.</p>'}</div>`
  }
  function heading() {
    const active=page==='entscheidungen'?'entscheidungen':id==='beendet'?'abstimmungen/beendet':'abstimmungen'
    return header('Abstimmungen',`<a class="primaer" href="/os/frage/neu?abstimmung=1&amp;aus=abstimmungen">${icon('plus',16)} Neue Abstimmung</a>`)+
      `<div class="reiter">${[['abstimmungen','Aktiv'],['abstimmungen/beendet','Beendet'],['entscheidungen','Entscheidungen']]
        .map(([target,title])=>`<a href="/os/${target}" ${target===active?'aria-current="page"':''}>${title}</a>`).join('')}</div>`
  }
  function start() {
    const isOpen=list()
    return isOpen.length?`<section>${section('Aktive Abstimmungen','<a class="weiter" href="/os/abstimmungen">Alle ansehen →</a>')}${lines(isOpen.slice(0,3))}</section>`:''
  }
  return {start,kopf:heading,seite:()=>heading()+
    '<p class="leise">Hier sammeln wir Meinungsbilder für alle Mitglieder. Entscheidungen halten wir gesondert fest.</p>'+lines(list(id==='beendet'))}
})()
