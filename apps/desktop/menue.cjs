const {app, Menu} = require('electron')

function menue({website, zeigen, auswahl, pruefen, hinweise, postHinweise, umschalten, postUmschalten, laden, verlauf, oeffnen, zoom, zuruecksetzen, suchen, weitersuchen}) {
  const windows = process.platform === 'win32'
  const seite = (label, pfad, accelerator) => ({label, accelerator, click: () => oeffnen('/os/' + pfad)})
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: 'Mitte', submenu: [
      {label: 'Über Mitte', role: 'about'},
      {label: 'Nach Updates suchen …', click: () => { zeigen(); pruefen(true) }},
      {type: 'separator'},
      {label: 'App-Symbol ändern …', accelerator: 'CmdOrCtrl+,', click: auswahl},
      {label: 'Bei neuen Nachrichten benachrichtigen', type: 'checkbox', checked: hinweise,
        click: eintrag => { eintrag.checked = umschalten(eintrag.checked) }},
      {label: 'Bei neuem Posteingang benachrichtigen', type: 'checkbox', checked: postHinweise,
        click: eintrag => { eintrag.checked = postUmschalten(eintrag.checked) }},
      {label: 'Mitte vollständig zurücksetzen …', click: zuruecksetzen},
      {type: 'separator'},
      ...(windows ? [] : [
        {role: 'services', label: 'Dienste'},
        {type: 'separator'},
        {role: 'hide', label: 'Mitte ausblenden'},
        {role: 'hideOthers', label: 'Andere ausblenden'},
        {role: 'unhide', label: 'Alle einblenden'},
        {type: 'separator'}
      ]),
      {label: 'Mitte beenden', accelerator: 'CmdOrCtrl+Q', click: () => app.quit()}
    ]},
    {label: 'Bearbeiten', submenu: [
      {role: 'undo', label: 'Widerrufen'}, {role: 'redo', label: 'Wiederholen'},
      {type: 'separator'}, {role: 'cut', label: 'Ausschneiden'}, {role: 'copy', label: 'Kopieren'},
      {role: 'paste', label: 'Einsetzen'}, {role: 'pasteAndMatchStyle', label: 'Einsetzen und Stil anpassen'},
      {role: 'selectAll', label: 'Alles auswählen'},
      {type: 'separator'},
      {label: 'Auf Seite suchen', accelerator: 'CmdOrCtrl+F', click: () => suchen?.()},
      {label: 'Weitersuchen', accelerator: 'CmdOrCtrl+G', click: () => weitersuchen?.(true)},
      {label: 'Rückwärts suchen', accelerator: 'Shift+CmdOrCtrl+G', click: () => weitersuchen?.(false)}
    ]},
    {label: 'Darstellung', submenu: [
      {label: 'Neu laden', accelerator: 'CmdOrCtrl+R', click: laden},
      {type: 'separator'},
      {label: 'Vergrößern', accelerator: 'CmdOrCtrl+Plus', click: () => zoom(1)},
      {label: 'Verkleinern', accelerator: 'CmdOrCtrl+-', click: () => zoom(-1)},
      {label: 'Originalgröße', accelerator: 'CmdOrCtrl+0', click: () => zoom(0)},
      {type: 'separator'}, {role: 'togglefullscreen', label: 'Vollbild'}
    ]},
    {label: 'Gehe zu', submenu: [
      {label: 'Zurück', accelerator: windows ? 'Alt+Left' : 'CmdOrCtrl+[', click: () => verlauf(-1)},
      {label: 'Vorwärts', accelerator: windows ? 'Alt+Right' : 'CmdOrCtrl+]', click: () => verlauf(1)},
      {type: 'separator'},
      seite('Start', 'start', 'CmdOrCtrl+1'), seite('Nachrichten', 'nachrichten', 'CmdOrCtrl+2'),
      seite('Aufgaben', 'aufgaben', 'CmdOrCtrl+3'),
      {type: 'separator'},
      seite('Mein Profil', 'konto/profil'), seite('MCP-Verbindungen', 'verbindungen'),
      seite('Sicherheit', 'konto/sicherheit')
    ]},
    {label: 'Fenster', role: 'window', submenu: [
      {role: 'minimize', label: windows ? 'Minimieren' : 'Im Dock ablegen'},
      ...(windows ? [] : [{role: 'zoom', label: 'Zoomen'}]),
      {label: windows ? 'In den Infobereich ausblenden' : 'Fenster schließen', role: 'close', accelerator: 'CmdOrCtrl+W'},
      {type: 'separator'}, {label: 'Mitte einblenden', click: zeigen}
    ]},
    {label: 'Hilfe', role: 'help', submenu: [
      {label: 'mitte.de im Browser öffnen', click: website},
      seite('Neu in Mitte', 'neuigkeiten'), seite('Feedback geben', 'feedback')
    ]}
  ]))
}

module.exports = {menue}
