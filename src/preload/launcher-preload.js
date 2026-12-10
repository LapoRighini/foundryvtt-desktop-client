'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fvtt', {
  info: () => ipcRenderer.invoke('app:info'),
  listServers: () => ipcRenderer.invoke('servers:list'),
  saveServer: (server) => ipcRenderer.invoke('servers:save', server),
  deleteServer: (id) => ipcRenderer.invoke('servers:delete', id),
  clearData: (id) => ipcRenderer.invoke('servers:clear-data', id),
  clearCache: (id) => ipcRenderer.invoke('servers:clear-cache', id),
  status: (id) => ipcRenderer.invoke('servers:status', id),
  connect: (id) => ipcRenderer.invoke('servers:connect', id),
  launchWorld: (id, worldId) => ipcRenderer.invoke('servers:launch-world', id, worldId),
  openSetup: (id) => ipcRenderer.invoke('servers:open-setup', id),
  refreshWorlds: (id) => ipcRenderer.invoke('servers:refresh-worlds', id),
  installStats: (id) => ipcRenderer.invoke('servers:install-stats', id),
  clearInstall: (id) => ipcRenderer.invoke('servers:clear-install', id),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  relaunch: () => ipcRenderer.invoke('app:relaunch'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  onRefresh: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('launcher:refresh', listener);
    return () => ipcRenderer.removeListener('launcher:refresh', listener);
  }
});
