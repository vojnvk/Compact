const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  fromDrop: (files) => ipcRenderer.invoke('describe', [...files].map((f) => webUtils.getPathForFile(f))),
  pickFiles: () => ipcRenderer.invoke('pick-files'),
  pickDir: () => ipcRenderer.invoke('pick-dir'),
  compress: (id, file, options) => ipcRenderer.invoke('compress', id, file, options),
  cancel: (id) => ipcRenderer.send('cancel', id),
  show: (file) => ipcRenderer.send('show', file),
  openDir: (dir) => ipcRenderer.send('open-dir', dir),
  window: (action) => ipcRenderer.send('window', action),
  onProgress: (cb) => ipcRenderer.on('progress', (_e, id, p) => cb(id, p)),
});
