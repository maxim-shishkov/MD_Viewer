const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mdvBridge', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  pickFolder: () => ipcRenderer.invoke('folder:pick'),
  listFiles: (folder) => ipcRenderer.invoke('files:list', folder),
  readFile: (file) => ipcRenderer.invoke('file:read', file),
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
});
