// What the page may ask of the app: your game's files, picked with the system's dialog ([{ name, data }] or null) or found;
// the app's version; the window fullscreen or not; quitting.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('stuntsHost', {
  pickGame: kind => ipcRenderer.invoke('pick-game', kind),   // ('folder' or 'zip')
  findGame: all => ipcRenderer.invoke('find-game', all),   // (your copies where the app looks first: [{ path, mark }])
  readFound: mark => ipcRenderer.invoke('read-found', mark),   // (one of those, its files)
  findRoms: () => ipcRenderer.invoke('find-roms'),   // (your MT-32's ROM files, from the Stunts folder: [{ name, data }])
  version: () => ipcRenderer.invoke('version'),
  fullscreen: on => ipcRenderer.invoke('fullscreen', on),   // (true, false or 'toggle')
  quit: () => ipcRenderer.invoke('quit'),
  deck: process.env.SteamDeck === '1',   // (a Steam Deck: its own buttons shown from the start)
});
