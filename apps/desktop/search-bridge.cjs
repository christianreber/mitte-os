const {contextBridge, ipcRenderer} = require('electron')

contextBridge.exposeInMainWorld('suche', {
  windows: process.platform === 'win32',
  bereit(receive) {
    ipcRenderer.on('suche', (_event, value) => receive(value))
    ipcRenderer.send('suche', 'bereit')
  },
  suchen: text => ipcRenderer.send('suche', 'suchen', text),
  weiter: forwards => ipcRenderer.send('suche', 'weiter', !!forwards),
  schliessen: () => ipcRenderer.send('suche', 'schliessen')
})
