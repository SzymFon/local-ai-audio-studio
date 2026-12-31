const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('studio', { pickFolder: () => ipcRenderer.invoke('pick-folder') })
