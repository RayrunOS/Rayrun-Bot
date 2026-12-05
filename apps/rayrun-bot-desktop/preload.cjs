const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('rayrunShell', {
  requestUninstall: () => ipcRenderer.send('rayrun:uninstall'),
})
