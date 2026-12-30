const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yarbizDesktop', {
  isElectron: true,
  getInfo: () => ipcRenderer.invoke('app:info'),
  pickWorkspace: () => ipcRenderer.invoke('fs:pickWorkspace'),
  openWorkspace: (projectSlug) => ipcRenderer.invoke('fs:openWorkspace', projectSlug),
  fsList: (projectSlug) => ipcRenderer.invoke('fs:list', projectSlug),
  fsRead: (projectSlug, relPath) => ipcRenderer.invoke('fs:read', projectSlug, relPath),
  fsWrite: (projectSlug, relPath, content) => ipcRenderer.invoke('fs:write', projectSlug, relPath, content),
  fsDelete: (projectSlug, relPath) => ipcRenderer.invoke('fs:delete', projectSlug, relPath),
  exec: (command, projectSlug, timeoutMs) => ipcRenderer.invoke('shell:exec', command, projectSlug, timeoutMs),
  netFetch: (url, options) => ipcRenderer.invoke('net:fetch', url, options),
  secretsSave: (json) => ipcRenderer.invoke('secrets:save', json),
  secretsLoad: () => ipcRenderer.invoke('secrets:load'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
});
