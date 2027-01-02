const {contextBridge, ipcRenderer} = require('electron')

contextBridge.exposeInMainWorld('freigabe', {
  bereit(receive) {
    ipcRenderer.on('quellen', (_event, sources) => receive(sources))
    ipcRenderer.send('freigabe', 'bereit')
  },
  teilen: id => ipcRenderer.send('freigabe', 'teilen', id),
  abbrechen: () => ipcRenderer.send('freigabe', 'abbrechen')
})
