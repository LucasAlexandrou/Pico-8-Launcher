'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (fn) => ipcRenderer.on(channel, (_event, data) => fn(data));

contextBridge.exposeInMainWorld('launcher', {
  library: () => ipcRenderer.invoke('library:list'),
  onLibraryChanged: on('library:changed'),
  launch: (id) => ipcRenderer.invoke('game:launch', id),
  onGameExited: on('game:exited'),
  exit: () => ipcRenderer.invoke('app:exit'),
  closePico8: () => ipcRenderer.invoke('pico8:close'),
  padConnected: (connected) => ipcRenderer.send('pad:connected', connected),
  effects: () => ipcRenderer.invoke('effects:list'),
  openFolder: (name) => ipcRenderer.invoke('folders:open', name),
  currentPico8: () => ipcRenderer.invoke('pico8:current'),
  choosePico8: () => ipcRenderer.invoke('pico8:choose'),
  themes: () => ipcRenderer.invoke('themes:list'),
  onThemesChanged: on('themes:changed'),
  settings: () => ipcRenderer.invoke('settings:get'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
});

contextBridge.exposeInMainWorld('store', {
  state: (count) => ipcRenderer.invoke('store:state', count),
  openSplore: () => ipcRenderer.invoke('store:open-splore'),
  add: (id) => ipcRenderer.invoke('store:add', id),
  onChanged: on('store:changed'),
});
