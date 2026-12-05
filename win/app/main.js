const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 720, minHeight: 480,
    title: 'Nova', backgroundColor: '#ffffff',
    webPreferences: { nodeIntegration: false, contextIsolation: true, spellcheck: false }
  });
  win.loadFile(path.join(__dirname, 'web', 'index.html'));
  win.on('closed', () => { win = null; });
}

const template = [
  { label: 'File', submenu: [
    { label: 'New Page', accelerator: 'CmdOrCtrl+N', click: () => win && win.webContents.executeJavaScript("document.getElementById('addPageBtn').click()") },
    { label: 'Search', accelerator: 'CmdOrCtrl+K', click: () => win && win.webContents.executeJavaScript("document.querySelector('[data-nav=search]').click()") },
    { type: 'separator' },
    { label: 'Export Markdown', accelerator: 'CmdOrCtrl+E', click: () => win && win.webContents.executeJavaScript("document.getElementById('exportBtn').click()") },
    { type: 'separator' }, { role: 'quit' }
  ]},
  { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
  { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
  { label: 'Help', submenu: [{ label: 'Nova — local-first workspace', click: () => shell.openExternal('https://github.com/Hufung/Nova') }] }
];

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
