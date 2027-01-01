const $ = s => document.querySelector(s)
const alle = s => [...document.querySelectorAll(s)]
const text = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

let daten, projekte, fragen, aufgaben
const findeProjekt = id => projekte.find(p=>p.id===id)
const findeFrage = id => fragen.find(f=>f.id===id)
const zurWerkstatt = f => f.ansicht || f.id==='kommentar'
const beschluss = f => f.verlauf.at(-1)?.ergebnis ? f.verlauf.at(-1) : null
const projektname = id => text(findeProjekt(id)?.titel || 'Allgemein')
// Eine Frage kann auch ohne förmliche Entscheidung erledigt sein.
const istAbgeschlossen = f => !!(beschluss(f) || f.verlauf.at(-1)?.abgeschlossen)
const beitragszeit = f => loeschungen.vorhandene(f.beitraege).at(-1)?.zeit??f.zeit
const offene = () => fragen.filter(f=>!istAbgeschlossen(f)).sort((a,b)=>beitragszeit(b)-beitragszeit(a))
const abgeschlossene = () => fragen.filter(istAbgeschlossen).sort((a,b)=>b.verlauf.at(-1).zeit-a.verlauf.at(-1).zeit)
const entschieden = () => fragen.filter(beschluss).sort((a,b)=>beschluss(b).zeit-beschluss(a).zeit)
const neuId = () => crypto.randomUUID()
const notizen = new Map()
let neuAb=-1
let postSpruenge=[]
const hauptteil = $('main')
let projekt, seite, id, reiter, frage, meldung, kontoAktion
function hinweis(inhalt) {
  const feld = $('#meldung')
  feld.textContent = inhalt
  clearTimeout(meldung)
  meldung = setTimeout(()=>feld.textContent='',3600)
}
function kontoinhalt(titel, html, beimAbsenden) {
  kontoAktion = beimAbsenden
  return `<form id="konto-formular">${kopf(text(titel))}${html}</form>`
}

function taste(aktion,symbol,titel,wert='') {
  return `<button type="button" class="symbol" data-aktion="${aktion}" data-wert="${text(wert)}" title="${titel}" aria-label="${titel}">${icon(symbol)}</button>`
}
function knopf(aktion,inhalt,wert='',stil='sekundaer') {
  return `<button type="button" class="${stil}" data-aktion="${aktion}" data-wert="${text(wert)}">${inhalt}</button>`
}
function bild(name) {
  return mitgliedsbild(name,daten?.konten?.find(p=>p.name===name && p.status==='aktiv')?.foto)
}
function mitgliedsbild(name,foto) {
  if (/^[a-f0-9]{16}$/.test(foto)) return `<img class="person" src="/api/bilder/${foto}" alt="">`
  const person = personen.find(p=>p[1]===name)
  const initialen=name?.trim().split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()
  return `<span class="person" aria-hidden="true" data-profil="${person?.[0] || ''}">${text(initialen || '?')}</span>`
}
// Ein gemeinsames Linkziel für Bild und Name, auch bei der Tastaturnavigation.
function profilverweis(name,beschriftung=text(name),person=mitgliedskonto(name)) {
  const konto=person?.konto
  const inhalt=mitgliedsbild(name,person?.foto)+'<span class="anzeigename">'+beschriftung+'</span>'
  return konto?`<a class="profilverweis" href="/os/mitglieder/${text(konto)}">${inhalt}</a>`
    :`<span class="profilverweis">${inhalt}</span>`
}
function datum(zeit) {
  return new Date(zeit).toLocaleDateString('de-DE',{day:'numeric', month:'short',year:'numeric'})
}
function abstand(zeit) {
  const min = Math.max(0,Math.floor((Date.now()-zeit)/60000))
  if (min<1) return 'Gerade eben'
  if (min<60) return `Vor ${min} Min.`
  if (min<1440) return `Vor ${Math.floor(min/60)} Std.`
  if (min<2880) return 'Gestern'
  if (min<10080) return `Vor ${Math.floor(min/1440)} Tagen`
  return datum(zeit)
}
const punkt = '<span class="trenner">·</span>'
const kopf = (titel,rechts='') => `<div class="verteilt kopf"><h1>${titel}</h1>${rechts}</div>`
const abschnitt = (titel,rechts='') => `<div class="verteilt abschnitt"><h2>${titel}</h2>${rechts}</div>`

const zumThema = thema => f=>thema==='vorstellungen'?!!f.vorstellung:!f.vorstellung && (!thema || (thema==='allgemein'?!f.projekt:f.projekt===thema))
const themenpfad = thema => thema?'/'+encodeURIComponent(thema):''
// Stimmen dafür zählen einen Punkt, Stimmen dagegen ziehen einen ab.
const stimmenzahl = a=>(a.anzahl||0)+(a.zustimmung?.length||0)-(a.ablehnung?.length||0)
const eigeneStimme = a=>a.zustimmung?.includes(profil().name)?1:a.ablehnung?.includes(profil().name)?-1:0
const punktzahl = zahl=>zahl<0?'−'+-zahl:String(zahl)
const punkte = zahl=>`${punktzahl(zahl)} ${Math.abs(zahl)===1?'Punkt':'Punkte'}`
// Karma ist die Summe der Punkte auf eigenen Beiträgen. Die eigene Stimme zählt nicht mit.
function karmastand() {
  const stand=new Map()
  for (const f of fragen) for (const e of [f,...f.beitraege]) {
    const fremde=liste=>liste?.filter(n=>n!==e.person).length||0
    stand.set(e.person,(stand.get(e.person)||0)+(e.anzahl||0)+fremde(e.zustimmung)-fremde(e.ablehnung))
  }
  return stand
}
const karma = name=>karmastand().get(name)||0
function fragenliste(liste,leer='Keine offenen Fragen',thema='') {
  return `<div class="liste">${liste.map(f=>{
    const fertig=istAbgeschlossen(f)
    const antworten=loeschungen.vorhandene(f.beitraege)
    const anzahl=antworten.length
    const letzte=antworten.at(-1)
    const wer=letzte?.person||f.person
    const ungelesen=ersteUngelesene(f)
    const neu=neueAntworten(f,ungelesen)
    const zeit=fertig?f.verlauf.at(-1).zeit:beitragszeit(f)
    const aktivitaet=fertig?(beschluss(f)?'Mit Entscheidung':'Abgeschlossen'):
      letzte?'Antwort von '+text(wer):'Von '+text(wer)+(f.vorstellung?'':' '+punkt+' Noch keine Antwort')
    const ziel=ausListe('frage/'+f.id+themenpfad(thema))
    const sprung=ungelesen<0?'':(ziel.includes('?')?'&amp;':'?')+'kommentar='+(ungelesen+1)
    return `<div class="fragenzeile"><a data-leseziel="frage-${text(f.id)}" class="reihe${ungelesen<0?'':' ungelesen'}" href="/os/${ziel}${sprung}">
      ${fertig?`<span class="ergebnis">${icon('haken',19)}</span>`:bild(f.vorstellung?f.person:wer)}
      <span class="beschreibung">
        <span class="fragentitel"><strong>${text(f.titel)}</strong>
          ${neu?`<span class="neue-antworten" aria-hidden="true">${neu} neu</span><span class="nur-vorlesen">${neu} ${neu===1?'neue Antwort':'neue Antworten'}</span>`:''}
        </span>
        <small class="frageninfo">${f.umfrage?`<span class="umfrage-marke">Umfrage ${punkt} </span>`:''}<span${!f.vorstellung && !f.projekt?' class="allgemein"':''}>${f.vorstellung?'Vorstellungen':projektname(f.projekt)} ${punkt} </span>${aktivitaet} <span class="wann">${punkt} ${abstand(zeit)}</span></small>
      </span>
    </a>
    <div class="fragenleiste">${stimmknoepfe(f,fertig,'',f.id)}
      <a class="pille" href="/os/${ziel}${sprung}" aria-label="${anzahl} ${anzahl===1?'Antwort':'Antworten'}">${icon('chat',16)} ${anzahl}</a>
    </div></div>`
  }).join('')||`<p class="leer">${leer}</p>`}</div>`
}
function themenfilter(titel) {
  return `<select id="filter" aria-label="${titel} filtern"><option value="">Alle Themen</option>${option('allgemein','Allgemein',id)}${projektOptionen(id)}</select>`
}
function erstelltFilter(bereich,person) {
  const konto=profil().id
  const eigen=person?.konto===konto
  const link=`<a class="erstelltfilter" href="/os/${bereich}/erstellt/${konto}" ${eigen?'aria-current="page"':''}>Von mir erstellt</a>`
  if (!person || eigen) return link
  return link+`<a class="profilfilter" href="/os/${bereich}/erstellt/${person.konto}" aria-current="page">Erstellt von ${text(person.name)}</a>`
}
function diskussionen() {
  const archiv=seite==='abgeschlossen', gespeichert=seite==='gespeichert'
  const vorstellungen=id==='vorstellungen'
  const person=id==='erstellt'?gemeinsam.mitglied(reiter):null
  const thema=vorstellungen || person?'':id
  const offen=offene().filter(zumThema(thema))
  const filter=themenpfad(thema)
  const titel=kopf('Diskussionen',knopf('frage',icon('plus',16)+(vorstellungen?' Vorstellen':' Neue Frage'),'','primaer'))
  const auswahl=`<div class="reiter listenfilter">
      <a href="/os/fragen${filter}" ${archiv||gespeichert||vorstellungen||person?'':'aria-current="page"'}>Offene Fragen${offen.length>0?` <span class="offen-zahl">${offen.length}</span>`:''}</a>
      ${erstelltFilter('fragen',person)}
      <a href="/os/abgeschlossen${filter}" ${archiv?'aria-current="page"':''}>Abgeschlossen</a>
      <a href="/os/gespeichert${filter}" ${gespeichert?'aria-current="page"':''}>Gespeichert</a>
      <a href="/os/fragen/vorstellungen" ${vorstellungen?'aria-current="page"':''}>Vorstellungen</a>
      ${vorstellungen||person?'':themenfilter('Diskussionen')}
    </div>`
  if (person) return titel+auswahl+fragenliste(fragen.filter(f=>!f.vorstellung && f.person===person.name)
    .sort((a,b)=>beitragszeit(b)-beitragszeit(a)),'Noch keine Diskussionen erstellt.')
  return titel+auswahl+(vorstellungen?fragenliste(offene().filter(zumThema(id)),'Hier kannst du dich als erste Person vorstellen.',id)
      :gespeichert?fragenliste([...offene(),...abgeschlossene()].filter(gemerkt).filter(f=>!id || zumThema(id)(f)),'Keine gespeicherten Diskussionen',id)
      :archiv?fragenliste(abgeschlossene().filter(zumThema(id)),'Noch keine abgeschlossenen Fragen',id)
      :fragenliste(offen,'Keine offenen Fragen',id))
}
function entscheidungsliste(liste) {
  return `<div class="liste">${liste.map(f=>{
    const b=beschluss(f)
    return `<a class="reihe" href="/os/${ausListe('entscheidung/'+f.id)}">
      <span class="ergebnis">${icon('entscheidung',18)}</span>
      <span class="beschreibung"><strong>${text(b.ergebnis)}</strong>
        <small>${projektname(f.projekt)} ${punkt} ${datum(b.zeit)}</small>
      </span>
    </a>`
  }).join('')||'<p class="leer">Noch keine Entscheidungen</p>'}</div>`
}
function entscheidungen() {
  return abstimmungen.kopf()+themenfilter('Entscheidungen')+entscheidungsliste(entschieden().filter(zumThema(id)))
}
function darfProjektAendern(p) {
  const ich=profil()
  if (!ich.staging || ich.verwaltung) return true
  return p?.team ? teamVon(p)?.mitglieder.includes(ich.name) : ich.eigeneProjekte?.includes(p?.id)
}
function projektseite() {
  if (id==='neu' || reiter==='bearbeiten') return projektEditor()
  const team=teamVon(projekt)
  const basis = 'projekt/'+projekt.id
  const filter = f=>f.projekt===projekt.id
  const teile = {arbeit:'Aufgaben',fragen:'Fragen',entscheidungen:'Entscheidungen'}
  if (projekt.id==='agenten') teile.entwuerfe='Entwürfe'
  if (projekt.id==='werkstatt') teile.ansicht='Entwurf'
  const aktuell=Object.hasOwn(teile,reiter)?reiter:'arbeit'
  let inhalt
  if (aktuell==='fragen') {
    const anzahl=abgeschlossene().filter(filter).length
    inhalt=fragenliste(offene().filter(filter),'Keine offenen Fragen',projekt.id)+`<div class="verteilt fragenoptionen">
      ${knopf('frage','Frage zum Projekt stellen')}
      ${anzahl?`<a class="weiter" href="/os/abgeschlossen/${projekt.id}">Abgeschlossen (${anzahl}) ${icon('rechts',16)}</a>`:''}
    </div>`
  }
  else if (aktuell==='entscheidungen') inhalt = entscheidungsliste(entschieden().filter(filter))
  else if (aktuell==='ansicht' && projekt.id==='werkstatt') {
    inhalt = '<h3>Die erste Ansicht</h3><p>Die Projektliste zeigt den Fortschritt und die zuständigen Personen. Welche Angaben brauchst du, um direkt mitzuarbeiten?</p>'
      + '<a href="/os/projekte" class="weiter">Zu den Projekten '+icon('rechts',16)+'</a>'
      + fragenliste(fragen.filter(zurWerkstatt))
      + knopf('frage','Frage zum Entwurf stellen')
  }
  else if (aktuell==='entwuerfe' && projekt.id==='agenten') inhalt = kapitel.map((titel,g)=>abschnitt(titel)+
    `<div class="liste">${beispiele[g].map(([name,symbol],t)=>`<a href="/os/entwurf/${g}/${t}" class="reihe">${g===1?miniatur(t):icon(symbol,26)}<span class="beschreibung"><strong>${name}</strong>${g===2?`<small>${alternativen[t].join(' oder ')}</small>`:''}</span>${icon('rechts',18)}</a>`).join('')}</div>`).join('')
  else inhalt = aufgabenliste(aufgaben.filter(a=>filter(a) && a.status!=='abgelehnt'))+knopf('aufgabe',icon('plus',16)+' Neue Aufgabe')
  return kopf(`<span class="projektname">${zeichen(projekt,27)}${text(projekt.titel)}</span>`,meldestelle.gruppe(darfProjektAendern(projekt)?taste('projekt','stift','Projekt bearbeiten',projekt.id):'',meldestelle.flagge('projekte',projekt.id,projekt.person)))+
    `${projekt.ziel.trim()?`<div class="projektbeschreibung">${beitraege.beschreibung(projekt.ziel)}</div>`:''}<div class="metadaten">
      <span>${standSymbol(projekt.phase)}${phasentitel[projekt.phase]}</span>
      ${team?`<a href="/os/teams/${team.id}">${teambild(team,16)} ${text(team.name)}</a>`:`<span>${icon('team',16)} Team noch offen</span>`}
      ${projekt.person?profilverweis(projekt.person):`<span>${icon('person',16)} Verantwortung noch offen</span>`}
    </div>
    ${projekt.frage?`<a class="weiter" href="/os/entscheidung/${projekt.frage}">Zur Begründung ${icon('rechts',16)}</a>`:''}
    <div class="reiter">${Object.entries(teile).map(([teil,titel])=>`<a href="/os/${mitEinstieg(basis+'/'+teil)}" ${teil===aktuell?'aria-current="page"':''}>${titel}</a>`).join('')}</div>${inhalt}`
}
function entwurf() {
  const [titel,symbol,inhalt,idee,pruefung] = beispiele[id][reiter]
  const auswahl = f=>f.entwurf===id+'/'+reiter
  const archiv = abgeschlossene().filter(auswahl)
  return kopf(titel,icon(symbol,28))+`<p>${inhalt}</p>${id==='1'?miniatur(reiter):''}
    ${id==='0'?`<div class="architektur">${systembild(Number(reiter))}
      <div>${beispiele[0].map(([name],i)=>`<a href="/os/entwurf/0/${i}" ${i===Number(reiter)?'aria-current="page"':''}>${name}</a>`).join('')}</div></div>`:''}
    <h3>Vorschlag</h3><p>${idee}</p>
    <h3>Prüffrage</h3><p>${pruefung}</p>`+
    abschnitt('Offene Fragen',knopf('frage',icon('plus',18)+' Frage'))+fragenliste(offene().filter(auswahl))+
    (archiv.length?abschnitt('Abgeschlossen')+fragenliste(archiv):'')
}
function umsetzung(f) {
  const auftrag = aufgaben.filter(a=>a.frage===f.id && a.status!=='abgelehnt')
  const folge = projekte.filter(p=>p.frage===f.id)
  if (!auftrag.length && !folge.length) return ''
  return abschnitt('Umsetzung')+folge.map(p=>`<a class="weiter" href="/os/${ausListe('projekt/'+p.id)}">${text(p.titel)} ${icon('rechts',17)}</a>`).join('')+
    (auftrag.length?aufgabenliste(auftrag):'')
}
function entscheidungsseite() {
  const b=beschluss(frage)
  return kopf(beitraege.mitLinks(b.ergebnis),meldestelle.flagge('fragen',frage.id,b.person,-frage.verlauf.length))+`<div class="autor">${profilverweis(b.person)} ${punkt} ${datum(b.zeit)}</div>
    ${abschnitt('Begründung')}${beitraege.beschreibung(b.grund)}
    <a class="weiter ursprung" href="/os/${ausListe('frage/'+frage.id)}">${icon('diskussion',16)}${text(frage.titel)} ${icon('rechts',15)}</a>
    ${umsetzung(frage)}
    <div class="optionen">
      ${knopf('aufgabe',icon('plus',16)+' Aufgabe')+knopf('projekt',icon('plus',16)+' Projekt','entscheidung')}
      ${profil().verwaltung?knopf('beschluss','Wieder öffnen','','dezent'):''}
    </div>`
}
function frageVerlauf(e) {
  const angabe=`${text(e.person)} ${punkt} ${datum(e.zeit)}`
  if (e.ergebnis) return `<section class="beschluss"><h3>${icon('entscheidung')} Entscheidung ${meldestelle.flagge('fragen',frage.id,e.person,-(frage.verlauf.indexOf(e)+1))}</h3>
    <p><strong>${beitraege.mitLinks(e.ergebnis)}</strong></p>${beitraege.beschreibung(e.grund)}<small>${angabe}</small></section>`
  return `<small>${e.abgeschlossen?'Abgeschlossen':'Wieder geöffnet'} von ${angabe}</small>`
}
function darfFrageSchliessen(f) {
  return (!profil().staging && !f.umfrage && !f.beitraege.some(b=>b.umfrage)) || profil().verwaltung || f.person===profil().name
}
function startAenderbar(f) {
  return !meldestelle.gesperrt('fragen',f.id) && f.person===profil().name && !f.umfrage && !f.beitraege.some(b=>b.umfrage)
}
function gespraech() {
  const f=frage, b=beschluss(f)
  const fertig=istAbgeschlossen(f)
  const alt=fertig?f.verlauf.slice(0,-1):f.verlauf
  const naechste=fertig && offene().find(zumThema(reiter))
  const status=fertig&&!b?frageVerlauf(f.verlauf.at(-1)):''
  const aktion=(art,titel,motiv,stil='sekundaer')=>`<button type="button" class="${stil}" data-aktion="${art}" title="${titel}" aria-label="${titel}">
    ${icon(motiv,16)}<span>${titel}</span></button>`
  const bearbeiten=!fertig && startAenderbar(f)?taste('frage-bearbeiten','stift','Startbeitrag bearbeiten'):''
  return `${kopf(text(f.titel),meldestelle.gruppe(bearbeiten,meldestelle.flagge('fragen',f.id,f.person)))}
    <div class="autor fragenkopf">
      <span class="urheber">${profilverweis(f.person)}<span>${punkt} ${f.vorstellung?'<a href="/os/fragen/vorstellungen">Vorstellungen</a>':f.projekt?`<a href="/os/projekt/${f.projekt}/fragen">${projektname(f.projekt)}</a>`:'Allgemein'}</span>
        ${f.bearbeitet?`<span class="bearbeitet">${punkt} bearbeitet</span>`:''}</span>
      ${frageMerken(f)}
    </div>
    ${meldestelle.stelle('fragen',f.id)}
    ${f.grund && !meldestelle.gesperrt('fragen',f.id)?beitraege.lesen(f.grund):''}
    ${umfragen.rahmen(f)}
    <div class="fragenaktionen">
      <div class="ausgang">${stimmknoepfe(f,fertig)}</div>
      ${f.vorstellung || b?'':`<div class="optionen">
        ${darfFrageSchliessen(f)?
          (fertig?aktion('frage-status','Wieder öffnen','verlauf'):aktion('frage-status','Abschließen','haken','primaer')):''}
        ${profil().verwaltung?aktion('beschluss','Entscheidung festhalten','beschluss'):''}
        ${aktion('aufgabe','Aufgabe','plus')}
      </div>`}
    </div>
    ${b?`<a class="beschluss verweis" href="/os/${ausListe('entscheidung/'+f.id)}">
      <strong>${icon('entscheidung',16)} Entscheidung ansehen ${icon('rechts',15)}</strong>${text(b.ergebnis)}</a>`:status}
    ${alt.length?`<details><summary>Verlauf</summary>${alt.map(frageVerlauf).join('')}</details>`:''}
    ${naechste && !f.vorstellung?`<a class="weiter" href="/os/frage/${naechste.id}${themenpfad(reiter)}">Nächste offene Frage ${icon('pfeil',16)}</a>`:''}
    ${f.vorstellung?'':umsetzung(f)}

    ${diskussionsverlauf(f.beitraege,true,fertig)}`
}

// Entwürfe bleiben auch bei gleichlautenden Kennungen in verschiedenen Bereichen getrennt.
const notizSchluessel = ()=>JSON.stringify([profil().name,seite,id])
// Ohne Nummer ist der Ausgangsbeitrag gemeint. Ältere Diskussionen haben dafür noch keine Listen.
// In der Liste gilt die Bewertung immer der Frage, auch nach einer neuen Antwort.
function stimmknoepfe(a,geschlossen,nummer='',inListe='') {
  const eigene=eigeneStimme(a), zahl=stimmenzahl(a)
  const bezug=inListe?` data-frage="${text(inListe)}"`:''
  const taste=(aktion,name,motiv,gewaehlt)=>`<button data-aktion="${aktion}" data-wert="${nummer}"${bezug} aria-label="${name}" title="${geschlossen?'Diskussion abgeschlossen':gewaehlt?'Stimme zurücknehmen':name}" aria-pressed="${gewaehlt}" ${geschlossen?'disabled':''}>${icon(motiv,16)}</button>`
  return `<span class="stimmen${inListe?' pille':''}" role="group" aria-label="Bewertung${inListe?' des Ausgangsbeitrags':''}">
    ${taste('zustimmen','Dafür stimmen','hoch',eigene>0)}
    <span class="punkte" aria-label="${punkte(zahl)}">${punktzahl(zahl)}</span>
    ${taste('dagegen','Dagegen stimmen','runter',eigene<0)}
  </span>`
}
// Ein Zitat verweist auf den aktuellen Beitrag. Auch mehrfache Antworten
// speichern keine zweite Kopie des Textes oder der Bilder.
function zitatText(original) {
  const kurz=beitraege.kurz(original.inhalt)||'Beitrag ansehen'
  return text(kurz.length>160?kurz.slice(0,159)+'…':kurz)
}
function antwortVorschau(nummer) {
  const original=frage.beitraege[nummer-1]
  if (!original) return ''
  return `<div class="zitat">
    <div><strong>${original.geloescht?'Antwort':'Antwort an '+text(original.person)}</strong><span>${zitatText(original)}</span></div>
    <button type="button" data-aktion="antwort-entfernen" aria-label="Antwortbezug entfernen" title="Antwortbezug entfernen">${icon('schliessen',15)}</button>
  </div>`
}
// Kurze Folgen derselben Person teilen eine Kopfzeile.
function erwaehnungWeiter(nummer) {
  if (postSpruenge.length<2) return ''
  const index=postSpruenge.indexOf(nummer)
  if (index<0) return ''
  const weiter=postSpruenge[index+1]
  return knopf('post-sprung',weiter?'Nächste Erwähnung '+icon('unten',14):'Erste Erwähnung '+icon('hoch',14),
    weiter??postSpruenge[0],'zum-antworttext')
}
function diskussionsverlauf(eintraege,diskussion=false,geschlossen=false) {
  const ticket=seite==='feedback'
  const typ=diskussion?'beitrag':'kommentar'
  const {wert='',antwortAuf}=notizen.get(notizSchluessel())||{}
  const zitate=new Map()
  const pfad=diskussion?mitEinstieg(weg()):''
  function zitat(nummer,von) {
    if (!zitate.has(nummer)) {
      const original=eintraege[nummer-1]
      zitate.set(nummer,`<div>${original.geloescht?'':`<strong>${text(original.person)}</strong>`}<span>${zitatText(original)}</span></div>`)
    }
    const ziel=text(pfad)+(pfad.includes('?')?'&amp;':'?')+'kommentar='+nummer
    return `<a class="zitat" data-antwort="${von}" href="/os/${ziel}" title="Zum ursprünglichen Beitrag">
      ${zitate.get(nummer)}${icon('hoch',15)}
    </a>`
  }
  const von=diskussion && eintraege[history.state?.antwort-1]
  const zurueck=von && von.antwortAuf===Number(new URLSearchParams(location.search).get('kommentar'))
  // Die Trennlinie bleibt für diesen Besuch stehen, auch wenn der Lesestand fortschreitet.
  if (diskussion && neuAb<0) neuAb=ersteUngelesene(frage)
  const zeilen=eintraege.map((a,i)=>{
    const davor=eintraege[i-1]
    const folge=!diskussion && davor && !davor.geloescht && !a.geloescht && a.person===davor.person && a.zeit-davor.zeit<300000
    const zeit=`<time datetime="${new Date(a.zeit).toISOString()}" title="${datum(a.zeit)} · ${new Date(a.zeit).toLocaleTimeString('de-DE')}">${abstand(a.zeit)}</time>`
    const bereich=diskussion?'fragen':ticket?'feedback':seite==='wissen'?'dokumente':'aufgaben'
    const gesperrt=meldestelle.gesperrt(bereich,id,i+1)
    const {stift,inhalt}=gesperrt?{stift:'',inhalt:''}:beitraege.korrektur(a,i,geschlossen)
    const flagge=a.geloescht?'':meldestelle.flagge(bereich,id,a.person,i+1)
    const markierung=a.bearbeitet?'<small class="bearbeitet">bearbeitet</small>':''
    const reaktionen=diskussion && !gesperrt && !a.geloescht?`
      ${stimmknoepfe(a,geschlossen,i)}
      ${geschlossen?'':knopf('antwort',icon('chat',15)+' Antworten',i,'antwort')}
    `:''
    // Der Papierkorb steht bei eigenen und fremden Kommentaren immer rechts.
    const aktionen=stift||flagge?`<div class="reaktionen">${flagge}${stift}</div>`:''
    const angaben=folge || a.geloescht?'':profilverweis(a.person,`<strong>${text(a.person)}</strong>`)+zeit
    const linie=diskussion && i===neuAb?'<div class="leselinie">Ab hier neu</div>':''
    return `${linie}<article data-verlauf-zeit="${Number(a.zeit)}" data-leseziel="beitrag-${i}" class="beitragszeile${folge?' fortsetzung':''}" aria-label="${a.geloescht?'Gelöschter Kommentar':text(a.person)}">
      <div class="wortlaut">
        ${angaben || markierung || aktionen?`<div class="beitragskopf">${angaben}${markierung}${aktionen}</div>`:''}
        ${zurueck && von.antwortAuf===i+1?`<button class="zum-antworttext" data-aktion="antwort-zurueck">${icon('unten',14)} Zurück zur Antwort von ${text(von.person)}</button>`:''}
        ${diskussion && a.antwortAuf>0 && a.antwortAuf<=i?zitat(a.antwortAuf,i+1):''}
        ${inhalt}
        ${seite==='aufgabe' && !a.geloescht && !gesperrt?'<div data-auftraege="'+(i+1)+'" aria-live="polite"></div>':''}
        ${meldestelle.stelle(bereich,id,i+1)}
        ${a.umfrage?umfragen.rahmen(a,(diskussion?'fragen/':'aufgaben/')+id+'/'+(i+1)):''}
        ${erwaehnungWeiter(i+1)}
        ${reaktionen?`<div class="reaktionen unten">${reaktionen}</div>`:''}
      </div>
    </article>`
  }).join('')
  const art=diskussion?'Beitrag':ticket?'Antwort':'Kommentar'
  const feld={bezeichnung:diskussion?'Dein Beitrag':art,platzhalter:seite==='aufgabe'?'Kommentar schreiben oder @mitte beauftragen …':art+' schreiben …',wert,pflicht:true}
  const anzahl=loeschungen.vorhandene(eintraege).length
  const senden=`<button type="submit" class="primaer" aria-label="${diskussion?'Beitrag senden':ticket?'Antwort senden':'Kommentar senden'}" title="Senden (⌘ oder Strg + Eingabe)" ${wert.trim()?'':'disabled'}>${icon('hoch',17)}</button>`
  return `${erwaehnungWeiter(0)}<section class="austausch">
    <h2>${diskussion?'Diskussion':ticket?'Antworten':'Kommentare'}${anzahl?`<span>${anzahl}</span>`:''}</h2>
    ${seite==='aufgabe'?'<div data-auftraege="0" aria-live="polite"></div>':''}
    ${zeilen}
    ${ticket?'':termine.verlauf(seite,id)}
    ${geschlossen?'':`<form id="${typ}">${diskussion?`<div class="antwortziel" aria-live="polite">${antwortVorschau(antwortAuf)}</div>`:''}${beitraege.editor({...feld,senden})}</form>`}
  </section>`
}
function frageUmschalten() {
  if (!frage || beschluss(frage) || !darfFrageSchliessen(frage)) return
  const abgeschlossen=!istAbgeschlossen(frage)
  frage.zeit=Date.now()
  frage.verlauf.push({person:profil().name,zeit:frage.zeit,abgeschlossen})
  sichern()
  wechselSeite()
}
function seiteBestimmen() {
  [seite,id,reiter] = weg().split('/')
  if (['architektur','funktionen','technologien'].includes(seite)) {
    id = String(['architektur','funktionen','technologien'].indexOf(seite))
    reiter = id==='0'?'1':'0'
    seite = 'entwurf'
  }

  if (!seite || seite==='start') { seite='start'; id='' }
  if (seite==='agenten') { seite='aufgaben'; id='' }
  if (seite==='entwurf' && profil().staging) seite='projekte'
  if (seite==='projekt' && reiter==='bearbeiten' && !darfProjektAendern(findeProjekt(id))) reiter='arbeit'
  if (seite==='projekt' && id!=='neu' && ((reiter==='ansicht' && id!=='werkstatt') || (reiter==='entwuerfe' && id!=='agenten'))) reiter='arbeit'
  if (!angemeldet() && seite!=='konto') { seite='konto'; id='start'; reiter='' }
  frage = ['frage','entscheidung','beschluss'].includes(seite)?findeFrage(id):null
  if ((seite==='entscheidung' && (!frage || !beschluss(frage))) || (seite==='beschluss' && (!frage || frage.vorstellung || !profil().verwaltung))) seite='frage'
  if (seite==='frage' && id!=='neu' && !frage) { seite='fragen'; id='' }
  if (seite==='aufgabe' && id!=='neu' && !aufgaben.some(a=>a.id===id)) { seite='aufgaben'; id='' }
  if (seite==='projekt' && id!=='neu' && !findeProjekt(id) ||
    seite==='entwurf' && !(/^[012]$/.test(id) && /^[0-3]$/.test(reiter))) seite='projekte'
  const korrektur=seite==='frage' && frage && reiter==='bearbeiten' && startAenderbar(frage) &&
    (!istAbgeschlossen(frage) || vorlage())
  const ansichten = {
    start:startseite,abstimmungen:abstimmungen.seite,termine:termine.seite,neuigkeiten,gespeichert:diskussionen,
    projekte:projektuebersicht,projekt:projektseite,frage:id==='neu' || korrektur?fragenEditor:gespraech,entwurf,
    fragen:diskussionen,abgeschlossen:diskussionen,entscheidungen,entscheidung:entscheidungsseite,beschluss:entscheidungsEditor,
    aufgaben:aufgabenSeite,aufgabe:aufgabenseite,teams:()=>gemeinsam.teams(id,reiter),mitglieder:gemeinsam.mitglieder,feedback:feedbackSeite,
    nachrichten:()=>gemeinsam.nachrichten(id),wissen:()=>dokumentation.seite(id,reiter),
    konto:()=>kontoSeite(id,reiter),info
  }
  const erstellt=['fragen','aufgaben'].includes(seite) && id==='erstellt' && gemeinsam.mitglied(reiter)
  if (!Object.hasOwn(ansichten,seite) || (seite==='aufgaben' && !erstellt && !Object.hasOwn(aufgabenfilter,id))) {
    seite='aufgaben'; id=''
  }
  if (id==='vorstellungen' && ['abgeschlossen','gespeichert','entscheidungen'].includes(seite)) id=''
  if (!erstellt && ['fragen','abgeschlossen','gespeichert','entscheidungen'].includes(seite) && id!=='allgemein' && id!=='vorstellungen' && !findeProjekt(id)) id=''
  if (seite==='wissen' && /^v\d+$/.test(reiter) && !daten.dokumente.find(a=>a.id===id)?.fassungen[Number(reiter.slice(1))-1]) reiter='historie'
  if (seite==='frage' && id!=='neu' && !korrektur && reiter!=='allgemein' && reiter!=='vorstellungen' && !findeProjekt(reiter)) reiter=''
  projekt=seite==='projekt'?findeProjekt(id):seite==='entwurf'?findeProjekt('agenten'):findeProjekt(frage?.projekt)
  return ansichten[seite]
}
// Im Gespräch zählt der erste sichtbare Beitrag. In Listen wandert eine Frage
// mit neuer Antwort nach oben. Zwei Nachbarzeilen halten dann den Ausschnitt fest.
function leseposition() {
  if (!['fragen','abgeschlossen','gespeichert','frage'].includes(seite) && !(seite==='mitglieder' && !id)) return
  const oben=hauptteil.scrollTop, ziele=[]
  if (oben>0) {
    const rand=hauptteil.getBoundingClientRect()
    for (const el of alle('#seite [data-leseziel]')) {
      const rechteck=el.getBoundingClientRect()
      if (rechteck.bottom<rand.top+6) continue
      if (rechteck.top>=rand.bottom) break
      ziele.push({ziel:el.dataset.leseziel,versatz:rechteck.top-rand.top})
      if (seite==='frage' || ziele.length===3) break
    }
  }
  return {oben,ziele}
}
function weiterlesen({oben,ziele}) {
  if (!ziele.length) { hauptteil.scrollTop=oben; return }
  const rand=hauptteil.getBoundingClientRect().top
  const stellen=[]
  for (const el of alle('#seite [data-leseziel]')) {
    const stelle=ziele.find(e=>e.ziel===el.dataset.leseziel)
    if (stelle) stellen.push(hauptteil.scrollTop+el.getBoundingClientRect().top-rand-stelle.versatz)
    if (stellen.length===ziele.length) break
  }
  stellen.sort((a,b)=>a-b)
  hauptteil.scrollTop=stellen[Math.floor(stellen.length/2)]??oben
}
// Während des Schreibens bleiben Tastatur, Rückgängig-Verlauf und Vorschau offen.
// Nur der Inhalt vor dem Antwortfeld wird ersetzt, solange Antworten erlaubt sind.
function diskussionAbgleichen(html) {
  const feld=$('.austausch > #beitrag')
  if (!feld) return false
  const vorlage=document.createElement('template')
  vorlage.innerHTML=html
  const neu=vorlage.content.querySelector('.austausch > #beitrag')
  if (!neu) return false
  function davorErsetzen(alt,neu) {
    while (alt.previousSibling) alt.previousSibling.remove()
    while (neu.previousSibling) alt.before(neu.parentNode.firstChild)
  }
  davorErsetzen(feld.parentNode,neu.parentNode)
  davorErsetzen(feld,neu)
  const ziel=feld.querySelector('.antwortziel')
  const vorschau=neu.querySelector('.antwortziel')
  if (!ziel.isEqualNode(vorschau)) ziel.replaceWith(vorschau)
  return true
}
function zeichnen(abgleich=false) {
  const stelle=leseposition()
  const inhalt=seiteBestimmen()
  document.body.dataset.seite=seite
  document.body.classList.toggle('gast',!angemeldet())
  if (angemeldet()) leiste()
  else {
    seitensuche.zuruecksetzen()
    glocke.schliessen()
    $('#navigation').replaceChildren()
    $('header').replaceChildren()
  }
  kontoAktion=null
  const html=inhalt()
  const bleibt=abgleich && seite==='frage' && diskussionAbgleichen(html)
  if (!bleibt) $('#seite').innerHTML=html
  meldestelle.nachher()
  auswahlGestalten()
  if (seite==='aufgabe') aufgabenFelderVerbinden()
  if (seite==='aufgaben' && id==='roadmap') roadmapVerbinden()
  if (seite==='aufgaben') {
    const aktiv=$('.reiter [aria-current]')
    if (aktiv) aktiv.parentNode.scrollLeft=Math.max(0,aktiv.getBoundingClientRect().right-aktiv.parentNode.getBoundingClientRect().right+12)
  }
  eingabenPruefen(hauptteil)
  if (seite==='konto') profilVerbinden()
  const h1=$('#seite>.kopf h1, #seite>:is(form,.kontosicherheit)>.kopf h1, .doku-artikel>.kopf h1')
  const ersatz=id==='neu'?{projekt:'Neues Projekt',teams:'Neues Team'}[seite]:null
  document.title=(h1?.textContent || navigationspfad().at(-1)?.[0] || ersatz || 'Aufgaben')+' · MITTE OS'
  gemeinsam.nachher()
  dokumentation.nachher()
  editorStart()
  umfragen.anzeigen()
  termine.anzeigen()
  aufnahmen.anzeigen()
  beitraege.nachher(bleibt)
  agenten.anzeigen()
  if (stelle) weiterlesen(stelle)
  lesenBeobachten()
  seitensuche.aktualisieren()
  $('#seite [autofocus]')?.focus({preventScroll:true})
}
function wechselSeite(zurueck=false) {
  if (!daten) return
  zitieren.schliessen()
  $('#release-editor')?.close()
  const stelle=lesestelleWechseln(zurueck)
  const parameter=new URLSearchParams(location.search)
  const nachricht=parameter.get('nachricht')
  if (weg()==='nachrichten' && nachricht) {
    // Ein Link enthält nur die Kennung. Das Gespräch wird im eigenen Postfach aufgelöst.
    const raum=gemeinsam.gespraeche().find(g=>g.verlauf.some(m=>m.id===nachricht))
    if (raum) history.replaceState(null,'','/os/'+raum.ziel+location.search)
  }
  befehlspalette.schliessen()
  seitensuche.schliessen(false)
  glocke.schliessen()
  // Alte Direktlinks öffnen die Palette über der Aufgabenliste.
  const suchlink=weg()==='suche'
  if (suchlink) history.replaceState(null,'','/os/aufgaben')
  document.body.classList.remove('offen')
  hauptteil.focus({preventScroll:true})
  hauptteil.scrollTop = 0
  neuAb=-1
  // Nach dem Öffnen verschwinden die Hinweise. Die Sprungziele bleiben für diesen Besuch.
  const thema=postThema(weg())
  postSpruenge=erwaehnteStellen(neuePost().filter(h=>postThema(h.ziel)===thema))
  zeichnen()
  // Auch korrigierte Kommentare behalten ihre Position und ihre Direktlinks.
  const nummer=Number(parameter.get('kommentar'))
  const treffer=seite==='nachrichten' && nachricht?
    Array.from(document.querySelectorAll('[data-nachricht]')).find(e=>e.dataset.nachricht===nachricht):
    document.querySelectorAll('.austausch .beitragszeile')[nummer-1]
  if (stelle) weiterlesen(stelle)
  else if (treffer) beitragZeigen(treffer)
  else if (seite==='wissen' && reiter==='kommentare') {
    const feld=$('.doku-artikel #kommentar textarea')
    if (feld) {
      if (!$('.doku-artikel .beitragszeile')) schreibansicht.fokussieren(feld,{preventScroll:true})
      hauptteil.scrollTop=hauptteil.scrollHeight
    }
  }
  zielGelesen()
  systemhinweise.abgleichen(gemeinsam.lesestand())
  if (suchlink && angemeldet()) befehlspalette.umschalten()
}
let markierungTimer
function beitragZeigen(treffer) {
  clearTimeout(markierungTimer)
  $('.mailziel')?.classList.remove('mailziel')
  treffer.classList.add('mailziel')
  if (treffer.matches('.beitragszeile')) {
    // Kurze Beiträge über dem Schreibfeld zentrieren, lange am Anfang zeigen.
    const platz=hauptteil.clientHeight-($('.austausch > form')?.offsetHeight||0)
    const davor=treffer.previousElementSibling
    const rand=Math.max(davor?.matches('.leselinie')?davor.offsetHeight+6:16,(platz-treffer.offsetHeight)/2)
    hauptteil.scrollTop+=treffer.getBoundingClientRect().top-hauptteil.getBoundingClientRect().top-rand
  } else treffer.scrollIntoView({block:'center'})
  markierungTimer=setTimeout(()=>treffer.classList.remove('mailziel'),4000)
}

function option(wert,titel,auswahl) {
  return `<option value="${text(wert)}" ${wert===auswahl?'selected':''}>${text(titel)}</option>`
}
const projektOptionen = auswahl=>projekte.map(p=>option(p.id,p.titel,auswahl)).join('')
function zustaendig(wer) {
  const namen=teamnamen()
  const bisher=wer && !namen.includes(wer)?option(wer,wer+' (inaktiv)',wer):''
  return `<label>Verantwortlich<select name="person">${option('','Noch offen',wer)}${bisher}${namen.map(n=>option(n,n,wer)).join('')}</select></label>`
}

function info() {
  const bibliotheken = [
    ['PDF.js', 'Zeigt PDF-Seiten direkt im Arbeitsbereich.', 'Apache-Lizenz 2.0', 'mozilla/pdf.js'],
    ['markdown-it', 'Formatiert Beiträge und erkennt Links.', 'MIT-Lizenz', 'markdown-it/markdown-it'],
    ['Supabase JS', 'Ermöglicht die Anmeldung und den Zugriff auf Dateien.', 'MIT-Lizenz', 'supabase/supabase-js'],
    ['node-postgres', 'Liest und speichert Daten in PostgreSQL.', 'MIT-Lizenz', 'brianc/node-postgres'],
    ['qrcode', 'Erzeugt den QR-Code für die Zwei-Faktor-Anmeldung.', 'MIT-Lizenz', 'soldair/node-qrcode'],
    ['Zod', 'Prüft Eingaben vor dem Speichern.', 'MIT-Lizenz', 'colinhacks/zod'],
    ['file-type', 'Erkennt das Format hochgeladener Dateien.', 'MIT-Lizenz', 'sindresorhus/file-type'],
    ['sharp', 'Schneidet Profilbilder zu und verkleinert sie.', 'Apache 2.0', 'lovell/sharp'],
    ['AWS SDK', 'Verschickt E-Mails und überträgt die täglichen Sicherungen.', 'Apache 2.0', 'aws/aws-sdk-js-v3'],
    ['Playwright', 'Testet die Bedienung im Browser.', 'Apache 2.0', 'microsoft/playwright']
  ]
  const gestaltung = [
    ['Geist', 'Schrift für die Wortmarke und die Anmeldung.', 'SIL OFL 1.1', 'vercel/geist-font'],
    ['Hugeicons', 'Symbole aus der Reihe Stroke Rounded.', 'MIT-Lizenz', 'hugeicons/hugeicons']
  ]
  const liste = (titel,eintraege) => `<section class="quellenliste">
    <h2>${titel}</h2>
    <ul class="liste">${eintraege.map(([name,zweck,lizenz,quelle])=>`
      <li><a href="https://github.com/${quelle}" target="_blank" rel="noopener noreferrer">${name} ${icon('pfeil',14)}</a>
        <span class="zweck">${zweck}</span><span class="leise">${lizenz}</span></li>`).join('')}
    </ul>
  </section>`
  return kopf('Über MITTE OS','<span class="leise">Version '+aktuelleVersion+'</span>')+`
    <section class="mission">
      <h2>Unsere Mission</h2>
      <p>Wir wollen, dass mehr Menschen die Zukunft Deutschlands mitgestalten können. In MITTE OS entwickeln wir gemeinsam Vorschläge, diskutieren Einwände und halten fest, wer welche Entscheidung getroffen hat und warum.</p>
      <div class="aktionen">
        <a class="zeile primaer" href="https://github.com/christianreber/mitte-os" target="_blank" rel="noopener noreferrer">${icon('code',17)} Quellcode auf GitHub</a>
        <a class="zeile sekundaer" href="/os/neuigkeiten">${icon('verlauf',16)} Changelog</a>
        <a class="zeile sekundaer" href="/os/wissen">${icon('buch',16)} Dokumentation</a>
      </div>
    </section>
    ${liste('Open-Source-Bibliotheken',bibliotheken)}
    ${liste('Schrift und Symbole',gestaltung)}
    ${profil().staging?'':'<p class="leise">In der lokalen Version teilen alle Konten auf diesem Rechner dieselbe Datenbank. Bitte verwende hier keine vertraulichen Inhalte.</p>'}`
}
document.addEventListener('input',e=>{
  if(e.target.matches('.austausch > form textarea')) {
    const schluessel=notizSchluessel()
    notizen.set(schluessel,{...notizen.get(schluessel),wert:e.target.value})
    e.target.form.querySelector('[type=submit]').disabled=!e.target.value.trim() && !umfrageanhaenge.holen(e.target.form)
  }
})
document.addEventListener('change',e=>{
  if(e.target.matches('#filter')) navigieren(seite+(e.target.value?'/'+e.target.value:''))
  if(e.target.matches('#fragen-editor select[name=projekt]')) {
    const bezug=$('input[name="bezug"]')
    if (bezug) bezug.parentElement.hidden=e.target.value!=='agenten'
  }
})
hauptteil.addEventListener('submit',e=>{
  e.preventDefault()
  const form=e.target
  if (form.id==='konto-formular') {
    for(const feld of form.querySelectorAll('[required]')) {
      if(!feld.value.trim()) { feld.focus(); return hinweis('Bitte fülle das Feld aus.') }
    }
    return kontoAktion?.(new FormData(form,e.submitter))
  }
  if (!form.closest('.austausch') || form.closest('.umfrage')) return
  if (form.hasAttribute('data-korrektur')) return beitraege.speichern(form)
  if (!umfrageanhaenge.pruefen(form)) return
  const umfrage=umfrageanhaenge.holen(form)
  const person=profil().name, inhalt=form.elements.inhalt.value.trimEnd() || umfrage?.titel || ''
  if (!inhalt.trim()) return
  const zeit=Date.now()
  if (form.id==='kommentar') {
    const liste={aufgabe:aufgaben,feedback:daten.feedback,wissen:daten.dokumente}[seite]
    const eintrag=liste?.find(a=>a.id===id)
    if (!eintrag) return hinweis('Der Eintrag ist nicht mehr verfügbar.')
    const kommentar={zeit,person,inhalt,...umfrage && {umfrage}}
    if (seite==='aufgabe' && auftragswunsch.anrede(inhalt)) {
      if (!form.elements.inhalt.value.trim()) return hinweis('Schreibe den Auftrag direkt in den Kommentar.')
      return auftragSenden(form,eintrag,kommentar)
    }
    eintrag.kommentare??=[]
    eintrag.kommentare.push(kommentar)
  } else {
    if (!frage || istAbgeschlossen(frage)) return
    frage.zeit=zeit
    const antwortAuf=notizen.get(notizSchluessel())?.antwortAuf
    const beitrag={person,inhalt,zeit,anzahl:0,zustimmung:[],...umfrage && {umfrage}}
    if (antwortAuf) beitrag.antwortAuf=antwortAuf
    frage.beitraege.push(beitrag)
  }
  umfrageanhaenge.entfernen(form)
  notizen.delete(notizSchluessel())
  sichern()
  zeichnen()
  hauptteil.scrollTop=hauptteil.scrollHeight
  $('.austausch > form textarea')?.focus({preventScroll:true})
})
async function auftragSenden(form,alt,kommentar) {
  const key=notizSchluessel(),entwurf=notizen.get(key)||{wert:kommentar.inhalt}
  if (entwurf.sendet) return
  notizen.set(key,entwurf)
  const auftrag=agenten.vorbereiten(form,alt.id,entwurf)
  if (!auftrag) return
  entwurf.sendet=form.inert=true
  form.ariaBusy='true'
  const wert={...alt,kommentare:[...alt.kommentare,kommentar]}
  const fehler=await eintragUebertragen('aufgaben',wert,alt,auftrag)
  entwurf.sendet=form.inert=false
  form.ariaBusy='false'
  if (fehler) {
    entwurf.agentenfehler=fehler
    return hinweis(fehler)
  }
  if ($('#meldung').textContent===entwurf.agentenfehler) hinweis('')
  umfrageanhaenge.entfernen(form)
  if (notizen.get(key)===entwurf) notizen.delete(key)
  if (key!==notizSchluessel()) return
  zeichnen()
  hauptteil.scrollTop=hauptteil.scrollHeight
  schreibansicht.fokussieren($('#kommentar textarea'))
}
function menue() {
  document.body.classList.toggle(matchMedia('(max-width:760px)').matches?'offen':'schmal')
}
document.addEventListener('keydown',e=>{
  if (!daten || !angemeldet()) return
  if ($('#app-laden')?.open || $('#release-editor')?.open) return
  if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==='k' && !e.isComposing) {
    e.preventDefault()
    seitensuche.schliessen(false)
    if (!e.repeat) befehlspalette.umschalten()
    return
  }
  if (document.querySelector('dialog[open]')) return
  if (seitensuche.taste(e)) return
  if ((e.ctrlKey || e.metaKey) && e.key==='Enter' && !e.isComposing && e.target.closest('.austausch form:not([data-fall])')) {
    e.preventDefault()
    return e.target.closest('form').requestSubmit()
  }
  if (e.key==='Escape') {
    if (!$('#profilmenue').hidden) {
      profilSchliessen()
      $('#profilknopf').focus()
    } else document.body.classList.remove('offen')
  }
})
document.addEventListener('click',e=>{
  if(!e.target.closest('#profilknopf') && $('#profilmenue') && !$('#profilmenue').hidden) profilSchliessen()
  if(e.target.closest('#navigation a')) document.body.classList.remove('offen')
  if (gemeinsam.profilvorschau(e) || internerLink(e)) return
  const ziel=e.target.closest('[data-aktion], [data-teil]')
  if (!ziel) return
  if (ziel.dataset.teil) return navigieren('entwurf/0/'+ziel.dataset.teil)
  const {aktion,wert}=ziel.dataset
  if(aktion==='rubrik') return rubrikUmschalten(ziel)
  if(aktion!=='menue' && aktion!=='profil') document.body.classList.remove('offen')
  if(dokumentation.aktion(aktion,wert)) return
  if(zugang(aktion,wert)||gemeinsam.aktion(aktion,wert)) return
  switch(aktion) {
    case 'profil': $('#profilmenue').hidden?profilOeffnen():profilSchliessen(); break
    case 'versionsfilm': {
      const film=ziel.closest('.versionsfilm')
      const player=film.querySelector('template').content.querySelector('iframe')
      film.replaceWith(player)
      player.focus()
      break
    }
    case 'anrufen': void anrufe.starten(Number(wert)); break
    case 'einstieg-fertig': einstiegSchliessen(); break
    case 'post-sprung': {
      if (wert==='0') {
        hauptteil.focus({preventScroll:true})
        hauptteil.scrollTop=0
        $('.mailziel')?.classList.remove('mailziel')
        break
      }
      const treffer=alle('.austausch .beitragszeile')[Number(wert)-1]
      if (treffer) {
        treffer.tabIndex=-1
        treffer.focus({preventScroll:true})
        beitragZeigen(treffer)
      }
      break
    }
    case 'post-mehr': {
      const erste=postGrenze
      postGrenze+=postSchritt
      zeichnen()
      alle('.eingang a.reihe')[erste]?.focus({preventScroll:true})
      break
    }
    case 'post-lesen': void persoenlichSpeichern({art:'post',nummern:neuePost().map(h=>h.id)}); break
    case 'post-alle': navigieren('start'); $('.eingang')?.scrollIntoView(); break
    case 'info': navigieren('info'); break
    case 'release': releaseDialog(wert); break
    case 'app-laden': appLaden(); break
    case 'mcp-kopieren': void mcpAdresseKopieren(ziel.querySelector('span')); break
    case 'suche': befehlspalette.umschalten(); break
    case 'menue': menue(); break
    case 'ticket-status': ticketUmschalten(); break
    case 'frage': neueFrage(); break
    case 'projekt':
      if (wert==='entscheidung') navigieren(ausListe('projekt/neu/'+frage.id))
      else if (wert) {
        const ziel='projekt/'+wert+'/bearbeiten'
        navigieren(reiter && reiter!=='arbeit'?ausListe(ziel):mitEinstieg(ziel))
      }
      else navigieren(seite==='projekte'?'projekt/neu?aus=projekte':'projekt/neu')
      break
    case 'verwerfen': verwerfen(); break
    case 'kommentar-aendern': beitraege.bearbeiten(wert); break
    case 'kommentar-verwerfen': beitraege.beenden(wert); break
    case 'kommentar-loeschen': beitraege.loeschen(wert); break
    case 'aufgabe': {
      const bezug=frage?'/aus-'+frage.id:neueAufgabeProjekt()
      navigieren(wert?mitEinstieg('aufgabe/'+wert+'/bearbeiten'):ausListe('aufgabe/neu'+bezug))
      break
    }
    case 'frage-bearbeiten': navigieren(mitEinstieg('frage/'+frage.id+'/bearbeiten')); break
    case 'frage-status': frageUmschalten(); break
    case 'beschluss': navigieren(mitEinstieg('beschluss/'+frage.id)); break
    case 'fertig': {
      const a=aufgaben.find(a=>a.id===wert)
      const wechseln=person=>{
        a.person=person
        a.status=({offen:'arbeit',arbeit:'fertig',fertig:'offen',abgelehnt:'offen'})[a.status]
        a.fertig=a.status==='fertig'
        sichern()
        zeichnen()
      }
      if (zuweisungNoetig(a)) startpersonWaehlen(a.titel,false,wechseln)
      else wechseln(a.person)
      break
    }
    case 'zustimmen':
    case 'dagegen': {
      const inListe=ziel.dataset.frage
      const a=inListe?findeFrage(inListe):wert?frage.beitraege[wert]:frage, ich=profil().name
      const [feld,gegenteil]=aktion==='zustimmen'?['zustimmung','ablehnung']:['ablehnung','zustimmung']
      const bisher=a[feld]||[], zurueck=bisher.includes(ich)
      const gruppe=ziel.closest('.stimmen'), rahmen=gruppe.parentElement
      if (offen || schreibt || konflikt) return hinweis('Bitte warte, bis deine Änderungen gespeichert sind.')
      function anzeigen() {
        if (!rahmen.isConnected) return
        rahmen.querySelector('.stimmen').outerHTML=stimmknoepfe(a,false,wert,inListe)
        rahmen.querySelector(`[data-aktion="${aktion}"]`).focus({preventScroll:true})
      }
      // Ein Widerruf in einem anderen Fenster kann auch während des Sendens eintreffen.
      const vorher=[a[feld],a[gegenteil]]
      const stimmeZurueck=()=>{
        for (const [i,key] of [feld,gegenteil].entries()) {
          if (vorher[i]) a[key]=vorher[i]
          else delete a[key]
        }
        anzeigen()
      }
      a[feld]=zurueck?bisher.filter(n=>n!==ich):[...bisher,ich]
      // Ein Wechsel der Richtung nimmt die bisherige Stimme zurück.
      if (a[gegenteil]?.includes(ich)) a[gegenteil]=a[gegenteil].filter(n=>n!==ich)
      sichern(stimmeZurueck)
      anzeigen()
      break
    }
    case 'antwort-zurueck': history.back(); break
    case 'antwort-entfernen':
    case 'antwort': {
      const feld=$('#beitrag textarea')
      if (feld.hidden) $('#beitrag [data-format=vorschau]').click()
      const antwortAuf=aktion==='antwort'?Number(wert)+1:undefined
      notizen.set(notizSchluessel(),{wert:feld.value,antwortAuf})
      $('#beitrag .antwortziel').innerHTML=antwortVorschau(antwortAuf)
      feld.editor.fokus({preventScroll:true})
      break
    }
  }
})

// Offene Formulare behalten beim Abgleich ihre Referenzen auf bearbeitete Objekte.
function abgleichen(alt,neu) {
  const bekannt=new Map(alt.map(eintrag=>[eintrag.id,eintrag]))
  return neu.map(eintrag=>{
    const alt=bekannt.get(eintrag.id)
    if (!alt) return eintrag
    if (alt.hilfe && !eintrag.hilfe) delete alt.hilfe
    if (alt.release!==undefined && eintrag.release===undefined) delete alt.release
    return Object.assign(alt,eintrag)
  })
}
// Nach einem Abgleich kann das ursprüngliche Feld durch ein neues ersetzt sein.
function fokusMerken(aktiv) {
  if (!(aktiv instanceof HTMLElement) || aktiv === document.body) return ()=>null
  // Die formatierte Ansicht hat den Fokus, das zugehörige Textfeld kennt Inhalt und Auswahl.
  const fokus=aktiv.matches('.schreibansicht')?aktiv.closest('.schreibfeld').querySelector('textarea'):aktiv
  const formular=fokus.closest('main form')?.id
  const position=fokus.selectionStart, ende=fokus.selectionEnd, richtung=fokus.selectionDirection
  const feldposition=aktiv.scrollTop
  return ()=>{
    let eingabe=fokus
    if (!fokus.isConnected) {
      if (!formular || !fokus.matches('textarea,input,select')) return
      const form=document.getElementById(formular)
      const name=fokus.id || fokus.name
      eingabe=fokus.dataset.mail?form?.querySelector('[data-mail="'+CSS.escape(fokus.dataset.mail)+'"]'):
        name?form?.elements.namedItem(name):form?.querySelector('textarea')
      // Bei mehreren gleichnamigen Feldern die konkrete Option wieder fokussieren.
      if (eingabe instanceof RadioNodeList) eingabe=Array.from(eingabe).find(f=>f.value===fokus.value)
      if (!eingabe || eingabe.type!==fokus.type) return
    }
    const ersetzt=eingabe!==fokus && position!=null
    if (ersetzt) eingabe.setSelectionRange(position,ende,richtung)
    schreibansicht.fokussieren(eingabe,{preventScroll:true})
    const ansicht=eingabe.editor?.ansicht
    if (ansicht && !ansicht.hidden) ansicht.scrollTop=feldposition
    else if (ersetzt) eingabe.scrollTop=feldposition
    return eingabe
  }
}
function uebernehmen(stand,konto) {
  kontenLaden(stand,konto)
  const fokus=document.activeElement
  const wiederherstellen=fokusMerken(fokus)
  const verweis=verweise.offen()
  const details=$('.gruppenmitglieder, .mithelfenhinweis')
  for(const key of ['aufgaben','projekte','fragen','teams','dokumente','feedback']) if(stand[key]) stand[key]=abgleichen(daten[key],stand[key])
  Object.assign(daten,stand)
  projekte=daten.projekte
  aufgaben=daten.aufgaben
  fragen=daten.fragen
  // Ein Abgleich darf eine laufende Wiedergabe im Changelog nicht unterbrechen.
  if (seite==='neuigkeiten' && angemeldet() && $('.versionsliste iframe')) {
    leiste()
    systemhinweise.abgleichen(gemeinsam.lesestand())
    return
  }
  zeichnen(true)
  systemhinweise.abgleichen(gemeinsam.lesestand())
  if (details) {
    const neu=$('.gruppenmitglieder, .mithelfenhinweis')
    if (neu) neu.open=details.open
  }
  if (!fokus?.isConnected) {
    const eingabe=wiederherstellen()
    if (verweis && eingabe) verweise.fortsetzen(eingabe,verweis)
  }
}

starten()
