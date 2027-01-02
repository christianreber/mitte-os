const {app, Menu} = require('electron')

function menu({website, zeigen: show, auswahl: selection, pruefen: check, hinweise: notices, postHinweise: inboxNotices, toggle, toggleInbox, laden: load, verlauf: history, oeffnen: openEntry, zoom, zuruecksetzen: reset, suchen: search, continueSearch}) {
  const windows = process.platform === 'win32'
  const page = (label, path, accelerator) => ({label, accelerator, click: () => openEntry('/os/' + path)})
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: 'Mitte', submenu: [
      {label: 'Über Mitte', role: 'about'},
      {label: 'Nach Updates suchen …', click: () => { show(); check(true) }},
      {type: 'separator'},
      {label: 'App-Symbol ändern …', accelerator: 'CmdOrCtrl+,', click: selection},
      {label: 'Bei neuen Nachrichten benachrichtigen', type: 'checkbox', checked: notices,
        click: entry => { entry.checked = toggle(entry.checked) }},
      {label: 'Bei neuem Posteingang benachrichtigen', type: 'checkbox', checked: inboxNotices,
        click: entry => { entry.checked = toggleInbox(entry.checked) }},
      {label: 'Mitte vollständig zurücksetzen …', click: reset},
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
      {label: 'Auf Seite suchen', accelerator: 'CmdOrCtrl+F', click: () => search?.()},
      {label: 'Weitersuchen', accelerator: 'CmdOrCtrl+G', click: () => continueSearch?.(true)},
      {label: 'Rückwärts suchen', accelerator: 'Shift+CmdOrCtrl+G', click: () => continueSearch?.(false)}
    ]},
    {label: 'Darstellung', submenu: [
      {label: 'Neu laden', accelerator: 'CmdOrCtrl+R', click: load},
      {type: 'separator'},
      {label: 'Vergrößern', accelerator: 'CmdOrCtrl+Plus', click: () => zoom(1)},
      {label: 'Verkleinern', accelerator: 'CmdOrCtrl+-', click: () => zoom(-1)},
      {label: 'Originalgröße', accelerator: 'CmdOrCtrl+0', click: () => zoom(0)},
      {type: 'separator'}, {role: 'togglefullscreen', label: 'Vollbild'}
    ]},
    {label: 'Gehe zu', submenu: [
      {label: 'Zurück', accelerator: windows ? 'Alt+Left' : 'CmdOrCtrl+[', click: () => history(-1)},
      {label: 'Vorwärts', accelerator: windows ? 'Alt+Right' : 'CmdOrCtrl+]', click: () => history(1)},
      {type: 'separator'},
      page('Start', 'start', 'CmdOrCtrl+1'), page('Nachrichten', 'nachrichten', 'CmdOrCtrl+2'),
      page('Aufgaben', 'aufgaben', 'CmdOrCtrl+3'),
      {type: 'separator'},
      page('Mein Profil', 'konto/profil'), page('MCP-Verbindungen', 'verbindungen'),
      page('Sicherheit', 'konto/sicherheit')
    ]},
    {label: 'Fenster', role: 'window', submenu: [
      {role: 'minimize', label: windows ? 'Minimieren' : 'Im Dock ablegen'},
      ...(windows ? [] : [{role: 'zoom', label: 'Zoomen'}]),
      {label: windows ? 'In den Infobereich ausblenden' : 'Fenster schließen', role: 'close', accelerator: 'CmdOrCtrl+W'},
      {type: 'separator'}, {label: 'Mitte einblenden', click: show}
    ]},
    {label: 'Hilfe', role: 'help', submenu: [
      {label: 'mitte.de im Browser öffnen', click: website},
      page('Neu in Mitte', 'neuigkeiten'), page('Feedback geben', 'feedback')
    ]}
  ]))
}

module.exports = {menue: menu}
