const {contextBridge, ipcRenderer} = require('electron')

contextBridge.exposeInMainWorld('mitte', {
  windows: process.platform === 'win32',
  bereit(receive) {
    ipcRenderer.on('zustand', (_event, value) => receive(value))
    ipcRenderer.send('fenster', 'bereit')
  },
  vorschau: number => ipcRenderer.send('fenster', 'vorschau', number),
  auswahl: number => ipcRenderer.send('fenster', 'symbol', number),
  abbrechen: () => ipcRenderer.send('fenster', 'abbrechen'),
  wiederholen: () => ipcRenderer.send('fenster', 'wiederholen'),
  neustart: () => ipcRenderer.send('fenster', 'neustart')
})
