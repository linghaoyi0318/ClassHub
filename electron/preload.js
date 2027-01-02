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
  openDebugWindow: () => ipcRenderer.invoke('open-debug-window'),
  frpInfo: () => ipcRenderer.invoke('frp-info'),
  embedInfo: () => ipcRenderer.invoke('embed-info'),
  embedReload: () => ipcRenderer.invoke('embed-reload'),
  embedDownload: () => ipcRenderer.invoke('embed-download'),
  embedPickZip: () => ipcRenderer.invoke('embed-pick-zip'),
  embedOpenOfficial: () => ipcRenderer.invoke('embed-open-official'),
  onEmbedProgress: (cb) => ipcRenderer.on('embed-progress', (e, evt) => cb(evt)),
  notify: (title, body) => ipcRenderer.invoke('notify', title, body),
  onWindowShown: (cb) => {
    ipcRenderer.on('window-shown', () => cb())
  },
  updateDownload: (url) => ipcRenderer.invoke('update-download', url),
  updateApply: (file) => ipcRenderer.invoke('update-apply', file),
  onUpdateProgress: (cb) => ipcRenderer.on('update-progress', (e, done, total) => cb(done, total)),
  onUpdateDone: (cb) => ipcRenderer.on('update-done', (e, file) => cb(file)),
  onUpdateError: (cb) => ipcRenderer.on('update-error', (e, err) => cb(err))
})