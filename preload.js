const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('electronNet', { get: url => ipcRenderer.invoke('get', url) });
