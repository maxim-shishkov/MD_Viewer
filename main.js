const { app, BrowserWindow, ipcMain, dialog, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fontList = require('font-list');

const defaults = {
  font: '',            // '' = системный
  fontSize: 16,
  opacity: 0.75,       // непрозрачность фона 0..1
  textOpacity: 1,      // непрозрачность текста 0..1
  blur: false,         // размытие фона под окном
  folder: '',
  selected: '',
  alwaysOnTop: false,
  bounds: null,        // {x, y, width, height} — размер и положение окна
};

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { ...defaults };
let win;
let fontsPromise = Promise.resolve([]);

function loadSettings() {
  try {
    settings = { ...defaults, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch { settings = { ...defaults }; }
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch {}
}

// Положение окна считаем корректным, только если оно хотя бы частично попадает на какой-то экран
function boundsAreVisible(b) {
  return screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width - 40 && b.x + b.width > a.x + 40 &&
    b.y < a.y + a.height - 40 && b.y + b.height > a.y + 20);
}

function saveBounds() {
  if (!win || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
  settings.bounds = win.getBounds();
  saveSettings();
}

function createWindow() {
  const b = settings.bounds;
  const size = { width: 380, height: 780 };
  if (b && b.width >= 300 && b.height >= 400) {
    size.width = b.width;
    size.height = b.height;
    if (Number.isFinite(b.x) && Number.isFinite(b.y) && boundsAreVisible(b)) {
      size.x = b.x;
      size.y = b.y;
    }
  }
  win = new BrowserWindow({
    ...size,
    minWidth: 300,
    minHeight: 400,
    transparent: true,
    backgroundColor: '#00000000',
    visualEffectState: 'active',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 12, y: 10 },
    hasShadow: false,          // тень окна давала «призраков» текста и панели
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setAlwaysOnTop(!!settings.alwaysOnTop);
  win.setVibrancy(settings.blur ? 'under-window' : null);
  let boundsTimer = null;
  const saveBoundsSoon = () => { clearTimeout(boundsTimer); boundsTimer = setTimeout(saveBounds, 400); };
  win.on('resize', saveBoundsSoon);
  win.on('move', saveBoundsSoon);
  win.on('close', () => { clearTimeout(boundsTimer); saveBounds(); });
  win.loadFile('index.html');
  if (process.env.MDV_DEBUG) win.webContents.openDevTools({ mode: 'detach' });
}

app.whenReady().then(() => {
  loadSettings();
  if (process.platform === 'darwin' && app.dock) {
    try { app.dock.setIcon(path.join(__dirname, 'build', 'icon.png')); } catch {}
  }
  fontsPromise = fontList.getFonts({ disableQuoting: true }).catch(() => []);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => app.quit());

// ---------- IPC ----------
ipcMain.handle('settings:get', () => settings);

ipcMain.handle('settings:set', (_e, patch) => {
  settings = { ...settings, ...patch };
  saveSettings();
  if ('alwaysOnTop' in patch && win) win.setAlwaysOnTop(!!settings.alwaysOnTop);
  if ('blur' in patch && win) win.setVibrancy(settings.blur ? 'under-window' : null);
  return settings;
});

ipcMain.handle('folder:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('files:list', (_e, folder) => {
  try {
    return fs.readdirSync(folder, { withFileTypes: true })
      .filter(d => d.isFile() && !d.name.startsWith('.') && /\.(md|markdown|mdown)$/i.test(d.name))
      .map(d => ({ name: d.name.replace(/\.[^.]+$/, ''), path: path.join(folder, d.name) }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  } catch { return []; }
});

ipcMain.handle('file:read', (_e, file) => {
  if (!/\.(md|markdown|mdown)$/i.test(file)) return '';
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
});

ipcMain.handle('fonts:list', () => fontsPromise);

ipcMain.handle('open:external', (_e, url) => {
  if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
});
