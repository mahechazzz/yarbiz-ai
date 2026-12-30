const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('yarbizDesktop', {
  isElectron: true,
  getInfo: () => ipcRenderer.invoke('app:info'),
  pickWorkspace: () => ipcRenderer.invoke('fs:pickWorkspace'),
  pickProjectFolder: () => ipcRenderer.invoke('fs:pickProjectFolder'),
  openWorkspace: (projectRef) => ipcRenderer.invoke('fs:openWorkspace', projectRef),
  fsList: (projectRef) => ipcRenderer.invoke('fs:list', projectRef),
  fsRead: (projectRef, relPath) => ipcRenderer.invoke('fs:read', projectRef, relPath),
  fsWrite: (projectRef, relPath, content) => ipcRenderer.invoke('fs:write', projectRef, relPath, content),
  fsDelete: (projectRef, relPath) => ipcRenderer.invoke('fs:delete', projectRef, relPath),
  exec: (command, projectRef, timeoutMs) => ipcRenderer.invoke('shell:exec', command, projectRef, timeoutMs),
  netFetch: (url, options) => ipcRenderer.invoke('net:fetch', url, options),
  secretsSave: (json) => ipcRenderer.invoke('secrets:save', json),
  secretsLoad: () => ipcRenderer.invoke('secrets:load'),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  downloadAndInstallUpdate: (url, filename) => ipcRenderer.invoke('updater:downloadAndInstall', url, filename),
  onUpdateProgress: (callback) => {
    const handler = (_e, data) => callback(data);
    ipcRenderer.on('updater:progress', handler);
    return () => ipcRenderer.removeListener('updater:progress', handler);
  },
});
