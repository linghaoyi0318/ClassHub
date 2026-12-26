const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('crdb', {
  pickImage: () => ipcRenderer.invoke('pick-image'),
  saveFile: (b64) => ipcRenderer.invoke('save-file', b64),
  saveText: (name, text) => ipcRenderer.invoke('save-text', name, text),
  pickText: () => ipcRenderer.invoke('pick-text'),
  setWindowMode: (mode, size) => ipcRenderer.invoke('set-window-mode', mode, size),
  setAutoStart: (enable, withUi) => ipcRenderer.invoke('set-autostart', enable, withUi),
  applyBehavior: (opt) => ipcRenderer.invoke('apply-behavior', opt),
  backendUrl: () => ipcRenderer.invoke('backend-url'),
  quit: () => ipcRenderer.invoke('quit'),
  dataDir: () => ipcRenderer.invoke('data-dir'),
  frpInfo: () => ipcRenderer.invoke('frp-info'),
  notify: (title, body) => ipcRenderer.invoke('notify', title, body),
  onWindowShown: (cb) => {
    ipcRenderer.on('window-shown', () => cb())
  }
})