// The attribution follows the original contribution on GitHub, even if it is taken over
// later.
const contributors={
  christianreber:{name:'Christian Reber'},
  arthurliebhardt:{name:'Arthur Liebhardt',nurInitiale:true},
  peerrich:{name:'Peer Richelsen',profilname:'Peer',gitNameAnzeigen:true},
  shayansal:{name:'Schayan Salehi',profilname:'Shayan Salehi'}
}

// Add only published videos.
const versionFilms=new Map([
  ['0.4',{id:'1PHm21A-qi4',titel:'Videocalls, Termine, Umfragen und vieles mehr'}],
  ['0.3',{id:'Vm3iKtfdOWU',titel:'Windows & Mac Apps, MCP & mehr'}],
  ['0.2',{id:'OHd31crdyTs',titel:'5 neue Features für eine agentische Zukunft'}],
  ['0.1',{id:'zm8bHanrgQ0',titel:'Das Betriebssystem für moderne Demokratie'}]
])

// The approval for the website applies independently of the version
// announcement in the OS.
const currentVersion='0.4'
const versionSequence=[
  // Later additions to the changelog move neither the release nor the weekly
  // letter.
  {nummer:'0.4',veroeffentlicht:'2026-12-27',oeffentlich:true,auswahl:['diskussion','team','rechner']},
  {nummer:'0.3',oeffentlich:true,auswahl:['rechner','schloss','code']},
  {nummer:'0.2',oeffentlich:true,auswahl:['start','team','lesezeichen']},
  {nummer:'0.1',oeffentlich:true,auswahl:['aufgaben','person','diskussion']}
]
const guideMcp='tree/main/apps/mcp#lokal-mit-codex-oder-claude-code-einrichten'

// Only groups with date and summary appear in the morning overview. Each line has
// text, commit(s), GitHub name, and optionally references or an icon.
function versionPosts() {
  const firstRevision02=['e99b409ec1841648fa650ca8c19eccc351c84578','christianreber']
  return [
    {version:'0.4',tag:'2026-12-29',kurz:'Aufnahmen von Videoterminen, ein gemeinsamer Editor und Markdown-Dateien',eintraege:[
      ['Bei einem Videotermin könnt ihr das Gespräch mit Bildschirmfreigabe aufnehmen. Alle aktuell Eingeladenen können die Aufnahme im Termin ansehen und als MP4 herunterladen.','c5d50d8425b83a54b638709d90c726d187542a19','christianreber',{pr:83}],
      ['In Diskussionen, Nachrichten, Aufgaben und Artikeln schreibst du im selben Editor. Auch Markdown-Dateien (.md) bis 1 MB lassen sich direkt im Text einfügen.','e19a123dd5ac4da3f0beb0c016eda3a375a98793','christianreber',{pr:96}],
      ['Unter „Sicherheit“ kannst du dein Konto löschen. Deine Beiträge bleiben unter „Ehemaliges Mitglied“ mit deiner Kontonummer erhalten.','56743f52599299860d5d0e354dba2f0fb383996c','christianreber',{pr:94}],
    ]},
    {version:'0.4',tag:'2026-12-27',kurz:'Besser zusammenarbeiten mit Umfragen, privaten Terminen und MITTE Video',eintraege:[
      ['Stimmt in Diskussionen, Aufgaben und Chats ab. Zentrale Meinungsbilder findet ihr unter „Abstimmungen“.','3dc1e43916fa448254cae19642987f6af827e1d2','christianreber',{symbol:'diskussion'}],
      ['Findet einen gemeinsamen Termin oder ladet direkt zu einem privaten Treffen ein. Zusagen aus dem Kalender erscheinen am Termin.','cdd71190231267232a147062a2fc79ad84a84c80','christianreber',{symbol:'team'}],
      ['Wenn du ein Treffen organisierst, siehst du die Gäste und ihre Antworten in deiner Kalendereinladung. Die Notiz führt direkt zum Termin in MITTE OS.',['649f1bd0dab0724c5e2b1a6411d16829db704965','72d78efdb869f553ed39055ba780de65d6a6e584'],'christianreber'],
      ['In MITTE Video könnt ihr den Bildschirm teilen, chatten und zwischen Galerie und Sprecheransicht wechseln.','c7bf697a3eb9b304088fa5b69ed970cdaff676f2','christianreber',{symbol:'rechner'}],
      ['Alle Eingeladenen im Anruf können weitere angemeldete Mitglieder über den Anruflink einlassen.','c6bc389b6d905dda653344fb5a3d59b5353e4ba8','christianreber'],
      ['Vergangene Termine kannst du aus deiner eigenen Liste entfernen.','89590265d9d0906e24df8e12feddb9c387070e18','christianreber'],
      ['Beim Schreiben siehst du Bilder, Videos und PDFs direkt im Text. In Diskussionen kannst du einzelne Textstellen zitieren.','06c90e40d6883553b91077d5116d42b875133324','christianreber'],
      ['Mit ⌘K oder Strg+K findest du Wörter in beliebiger Reihenfolge und in anderen Wortformen. Unter dem Titel siehst du die passende Textstelle.','e3eb7b9f56975eaa97853377ebaa8b2368cf22ac','arthurliebhardt',{pr:62}],
      ['Suche Mitglieder nach Name oder Ort. Auf der Startseite siehst du, wer gerade online ist.','13dfc196318b3d6a032d769527ac809d980609d5','christianreber'],
      ['Die Aufgaben öffnen mit der Roadmap. Unter „Von mir erstellt“ findest du deine Aufgaben und Diskussionen.','0766d0167f82274efd56db461b721a2c0f5b932c','christianreber'],
      ['Die Verwaltung kann einer KI-App gesondert erlauben, Nachrichten zu Bewerbungen vorzubereiten. Sie prüft jede Nachricht vor dem Versand.','b3db20916d95dfd70ba0d092f9815a44f859baeb','christianreber'],
    ]},
    {version:'0.3',tag:'2026-12-26',kurz:'MITTE OS für Mac und Windows mit automatischen Updates',eintraege:[
      ['MITTE OS gibt es für Mac und Windows. Beide Apps laden Updates automatisch.','ec85e8de7b4686470e0a93fbf83b5b719c3e6ee9','christianreber',{symbol:'rechner'}],
      ['Das signierte Installationsprogramm für Windows erkennt, welche Version dein PC braucht.','ddc5ab430429cca75f1d34e667cfb80002e5ce5b','christianreber',{pr:49}],
      ['Im Kontomenü findest du unter „Mitte App laden“ die Anleitung für deinen Computer.','a27466ffbdea8d9dfaca9fdced3d76d7b508f6fc','christianreber'],
      ['Im Posteingang siehst du Antworten und Erwähnungen zu einem Thema in einer Zeile.','6d9ce702f25ed76530f8ab4da1ce234cabea5922','christianreber'],
      ['Ein Klick auf das Profilbild oder den Namen öffnet das Mitgliedsprofil.','f72d44bd7bc0e5610e2ce8d3d39aa03260a90609','christianreber'],
      ['Der Wochenrückblick verlinkt direkt zu den Vorstellungen neuer Mitglieder.','419cfd371232310168300796b6ebfc1067f10f64','christianreber'],
      ['Erwähnungen bleiben mit dem richtigen Profil verbunden, auch wenn jemand den Namen ändert.','0451ab693c8cd8e93cf024cacfc9ae8427f3d4ab','christianreber'],
      ['Bei der Bewerbung bestätigst du zuerst deine E-Mail-Adresse. Danach hast du eine Stunde für deinen Text und ein freiwilliges Foto.','348af7bd5eefa425a3a262a8407f7853fb385d61','christianreber'],
      ['MITTE OS warnt dich, wenn dein neues Passwort aus einem Datenleck bekannt ist.','348af7bd5eefa425a3a262a8407f7853fb385d61','christianreber'],
      ['Bei neuen Bildanhängen entfernt MITTE OS Standortdaten und berücksichtigt die Ausrichtung der Kamera.','348af7bd5eefa425a3a262a8407f7853fb385d61','christianreber']
    ]},
    {version:'0.3',tag:'2026-12-24',kurz:'Passkeys, Ersatzcodes, Bewerbungen, Abstimmungen, Karma, KI-Apps per MCP und Morgenüberblick',eintraege:[
      ['Mit MCP können KI-Apps Aufgaben verwalten, Diskussionen kommentieren und Artikel bearbeiten.','7e8560f12d7daa57bf4629f3fab2b2b2f1e531a5','christianreber',{zusatz:'mcp',symbol:'code'}],
      ['Codex und Claude Code auch lokal per MCP verbinden.','77ac712d24ec07cd2b1d6f1712dfe693025890ad','shayansal',{pr:2,zusatz:'anleitung'}],
      ['Morgenüberblick per E-Mail ab 8 Uhr mit neuen Mitgliedern, Themen und Funktionen.','7e8560f12d7daa57bf4629f3fab2b2b2f1e531a5','christianreber',{zusatz:'morgen'}],
      ['Anmeldung per Passkey oder wie bisher mit Passwort und App-Code.','1f6a2568033b09493bcdd6b03446c89566393e16','shayansal',{pr:9,symbol:'schloss'}],
      ['Ersatzcodes unter „Sicherheit“ sichern und bei Verlust der Anmelde-App nutzen.','7457fa2802b25ff6d8daf18a03804d78eb47e2c8','christianreber'],
      ['Die Verwaltung kann Bewerbungen prüfen, annehmen oder ablehnen.','0c3bd453a83718a80c239dab90ccfe2a945ee117','shayansal',{pr:8}],
      ['Foto und Profillinks sind bei der Bewerbung freiwillig. Rückfragen lassen sich per Link in der E-Mail beantworten.','7457fa2802b25ff6d8daf18a03804d78eb47e2c8','christianreber'],
      ['Diskussionen und Antworten auf- oder abwerten. Das Karma im Profil zeigt, wie andere deine Beiträge bewerten.',null,'peerrich',{pr:10}],
      ['Neue Übersicht auf GitHub zu Rollen und Rechten bei MITTE.','b93a632bdcb2b856112d03de69487d18932d558b','shayansal',{pr:7}],
    ]},
    {version:'0.3',tag:'2026-12-23',kurz:'Mac-App mit automatischen Updates und Benachrichtigungen',eintraege:[
      ['Die Mac-App zeigt ungelesene Nachrichten im Dock und meldet neue Nachrichten.',['3b52dd03867028d8b21ba801282d51941759bdf5','498b495cb08001776dc07b44c4a6db25cddfc7b1'],'christianreber'],
    ]},
    {version:'0.2',tag:'2026-12-23',kurz:'Gruppenchat, Startseite, Vorstellungsrunde und Mithelfen',eintraege:[
      ['Deine Aufgaben und ungelesenen Hinweise stehen auf der Startseite.',...firstRevision02,{symbol:'start'}],
      ['Die Diskussionsliste zeigt, wer zuletzt geantwortet hat. Ein Klick führt zur ersten ungelesenen Antwort.',...firstRevision02],
      ['Diskussionen speichern und abonnieren.',...firstRevision02,{symbol:'lesezeichen'}],
      ['Eigene Kommentare nachträglich bearbeiten.',...firstRevision02],
      ['Gruppenchats mit mehreren Mitgliedern starten.',...firstRevision02,{symbol:'team'}],
      ['Neue Vorstellungsrunde mit Fragen zum Einstieg.',...firstRevision02],
      ['„Mithelfen“ zeigt offene Aufgaben mit Zeitaufwand und Ansprechperson.',...firstRevision02],
      ['Tages- und Wochenrückblick per E-Mail. Die Einstellungen sind in jeder Mail verlinkt.',...firstRevision02],
      ['Rote Hinweise für ungelesene Nachrichten und neue Versionen.',...firstRevision02],
    ]},
    {version:'0.1',eintraege:[
      ['Andere Geräte unter „Sicherheit“ abmelden.','5791b8617f434d62cda3cb1c879a878b25b8cf67','christianreber'],
      ['Nach jeder Nutzung bleibst du 31 Tage angemeldet.','7d570f8ed611bec8f8ed037f64b7fc9091358c60','christianreber'],
      ['Likes sind in der Diskussionsliste sichtbar.','86676ff0f897bc6088a426fa9e88c9db61ddb5fd','christianreber'],
      ['Auch den ersten Beitrag einer Diskussion liken.','2a9cc62b774e645e94daa8edfd67c31c0c1c1b74','shayansal'],
      ['Mitgliederprofile mit freiwilligen Kontaktangaben.','c2095e1b794bc3258a93cd9c34d1c1a8e2c14bb3','shayansal',{symbol:'person'}],
      ['Mit @ Mitglieder und Seiten verlinken.','8f7daa4aa7af017a47fecec3a54df14fca89f119','shayansal',{symbol:'diskussion'}],
      ['E-Mail-Benachrichtigungen mit Vorschau und Link zum Beitrag.','f583cd8843c9f9fbdc60b1627d064e1e8478663c','christianreber'],
      ['Alle Mitglieder können per Link oder E-Mail einladen.','71a346ee4c888ea24f92e82512f208c784cc4bb7','christianreber'],
      ['Artikel in der Dokumentation kommentieren.','7b4b06b7da2c63a97f2f97331c7e9303822668b7','christianreber'],
      ['Fehler und Wünsche mit Bildern oder Videos melden.','3b68d009f0ee9dc41b78a520051f7c830c677b28','christianreber'],
      ['Projekte, Aufgaben und Diskussionen sind an einem Ort.','b02724910dc451467ad4681886905004dc51e5dc','christianreber',{symbol:'aufgaben'}]
    ]}
  ]
}
// Take over only public information. Accounts, profile photos, and internal actions stay in
// the OS.
function publicUpdates() {
  const names={}
  const groups=versionPosts()
  const versions=versionSequence.filter(v=>v.oeffentlich===true).map(({nummer: number,veroeffentlicht: published,vorschau: preview=false,auswahl: selection})=>{
    const parts=groups.filter(g=>g.version===number)
    const entries=parts.flatMap(g=>g.eintraege).map(([text,commit,account,{pr,zusatz: extra,symbol: icon}={}])=>{
      names[account]=contributors[account].name
      const sources=[]
      if (extra==='anleitung') sources.push(guideMcp)
      if (pr) sources.push('pull/'+pr)
      for (const id of [commit].flat()) if (id) sources.push('commit/'+id)
      return {text,konto: account,quellen: sources,symbol: icon}
    })
    return {nummer: number,aktuell:number===currentVersion,vorschau: preview,auswahl: selection,eintraege: entries,
      tag:published??parts.map(t=>t.tag).filter(Boolean).sort().at(-1),film:versionFilms.get(number)}
  })
  return {versionen: versions,namen: names}
}

if (typeof module!=='undefined') module.exports={versionPosts,publicUpdates,mitwirkende: contributors}
