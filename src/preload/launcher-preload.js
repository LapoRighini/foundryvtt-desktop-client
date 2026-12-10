'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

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
  exportServers: (ids, opts) => ipcRenderer.invoke('servers:export', ids, opts),
  importPick: (filePath) => ipcRenderer.invoke('servers:import-pick', filePath || null),
  importApply: (token, opts) => ipcRenderer.invoke('servers:import-apply', token, opts),
  // Real path of a file dropped on the window (needed for drag & drop import).
  pathForFile: (file) => {
    try { return webUtils.getPathForFile(file); } catch { return ''; }
  },
  updater: {
    get: () => ipcRenderer.invoke('updater:get'),
    check: () => ipcRenderer.invoke('updater:check'),
    download: () => ipcRenderer.invoke('updater:download'),
    install: () => ipcRenderer.invoke('updater:install')
  },
  onUpdaterState: (callback) => {
    const listener = (_e, state) => callback(state);
    ipcRenderer.on('updater:state', listener);
    return () => ipcRenderer.removeListener('updater:state', listener);
  },
  onRefresh: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('launcher:refresh', listener);
    return () => ipcRenderer.removeListener('launcher:refresh', listener);
  }
});
