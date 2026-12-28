const {contextBridge, ipcRenderer} = require('electron')

contextBridge.exposeInMainWorld('freigabe', {
  bereit(empfangen) {
    ipcRenderer.on('quellen', (_ereignis, quellen) => empfangen(quellen))
    ipcRenderer.send('freigabe', 'bereit')
  },
  teilen: id => ipcRenderer.send('freigabe', 'teilen', id),
  abbrechen: () => ipcRenderer.send('freigabe', 'abbrechen')
})
