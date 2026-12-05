const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { compress, kindOf, VIDEO_EXT, IMAGE_EXT } = require('./compress');

const jobs = new Map();
let win;

function createWindow() {
  win = new BrowserWindow({
    width: 960,
    height: 660,
    minWidth: 660,
    minHeight: 540,
    frame: false,
    backgroundColor: '#0b0b0c',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'index.html'));
  // A file dropped outside the drop zone must not navigate the window away.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

const describe = (file) => {
  try {
    const stat = fs.statSync(file);
    const kind = kindOf(file);
    return stat.isFile() && kind ? { path: file, name: path.basename(file), size: stat.size, kind } : null;
  } catch {
    return null;
  }
};

ipcMain.handle('describe', (_e, files) => files.map(describe).filter(Boolean));

ipcMain.handle('pick-files', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Videos and images', extensions: [...VIDEO_EXT, ...IMAGE_EXT] }],
  });
  return r.filePaths.map(describe).filter(Boolean);
});

ipcMain.handle('pick-dir', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
  return r.filePaths[0] || null;
});

ipcMain.handle('compress', async (e, id, file, options) => {
  const ac = new AbortController();
  jobs.set(id, ac);
  try {
    return await compress(file, {
      ...options,
      signal: ac.signal,
      onProgress: (p) => { if (!e.sender.isDestroyed()) e.sender.send('progress', id, p); },
    });
  } catch (err) {
    return { error: err.message };
  } finally {
    jobs.delete(id);
  }
});

ipcMain.on('cancel', (_e, id) => jobs.get(id)?.abort());
ipcMain.on('show', (_e, file) => shell.showItemInFolder(file));
// Only ever opens folders: openPath on a file would execute it.
ipcMain.on('open-dir', (_e, dir) => { if (fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) shell.openPath(dir); });
ipcMain.on('window', (_e, action) => {
  if (action === 'close') win.close();
  else if (action === 'minimize') win.minimize();
  else if (win.isMaximized()) win.unmaximize();
  else win.maximize();
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
  app.whenReady().then(createWindow);
}

// Give running jobs a moment to kill ffmpeg and delete their partial files.
let quitting = false;
app.on('before-quit', (e) => {
  if (quitting || !jobs.size) return;
  e.preventDefault();
  quitting = true;
  jobs.forEach((j) => j.abort());
  setTimeout(() => app.quit(), 800);
});
app.on('window-all-closed', () => app.quit());
