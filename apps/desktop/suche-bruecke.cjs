const {contextBridge, ipcRenderer} = require('electron')

contextBridge.exposeInMainWorld('suche', {
  windows: process.platform === 'win32',
  bereit(empfangen) {
    ipcRenderer.on('suche', (_ereignis, wert) => empfangen(wert))
    ipcRenderer.send('suche', 'bereit')
  },
  suchen: text => ipcRenderer.send('suche', 'suchen', text),
  weiter: vorwaerts => ipcRenderer.send('suche', 'weiter', !!vorwaerts),
  schliessen: () => ipcRenderer.send('suche', 'schliessen')
})
