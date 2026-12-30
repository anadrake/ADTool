// The Mac app: AD Tool in its own window. It runs the same code as src/server.js, but without a server or a port.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { app, BrowserWindow, dialog, Menu, nativeTheme, protocol, screen, session, shell } from 'electron';
import { openApp } from '../src/app.js';
import { openPinterest } from '../src/pinterest.js';
import { addSamples } from '../src/samples.js';
import { hasWebSearch } from '../src/search/index.js';
import { openLook } from '../src/similar/look.js';
import { openSite, readAll } from '../src/site.js';
import { openUpscaler } from '../src/upscale/index.js';

const SCHEME = 'adtool';
const HOME = `${SCHEME}://app/`;

app.setName('AD Tool');
if (process.env.ADTOOL_HOME) app.setPath('userData', process.env.ADTOOL_HOME); // for tests
// On a Mac: ~/Library/Application Support/AD Tool. Projects and pictures are in data, keys in .env.
const FOLDER = app.getPath('userData');
const DATA = join(FOLDER, 'data');
const ENV_FILE = join(FOLDER, '.env');
const WINDOW = join(FOLDER, 'window.json');

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win = null;
let answering = 0; // requests from the page that are still being answered
let tool; // projects, results and services

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('activate', () => tool && show());
  app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
  app.on('before-quit', quit);
  app.whenReady().then(start);
}

async function start() {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  tool = openApp({ folder: DATA, envFile: ENV_FILE, look: openLook(DATA), upscaler: openUpscaler(), pinterest: openPinterest(DATA, { links: hasWebSearch }) });
  await addSamples(DATA, tool).catch((err) => console.error('The sample projects could not be added:', err.message));

  const respond = openSite(tool, { desktop: true });
  protocol.handle(SCHEME, async (request) => {
    answering += 1;
    try {
      const { status, headers, body } = await respond({ method: request.method, url: new URL(request.url), read: (max) => readAll(request.body, max), range: request.headers.get('range') });
      const whole = typeof body === 'string' || Buffer.isBuffer(body);
      // Without its length, a video can't be wound to another moment.
      const all = whole ? { ...headers, 'Content-Length': String(Buffer.byteLength(body)) } : headers;
      return new Response(whole ? body : Readable.toWeb(Readable.from(body)), { status, headers: all });
    } finally {
      answering -= 1;
    }
  });

  // The page may copy and fill the screen, nothing else.
  const allowed = new Set(['clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((_, wants, done) => done(allowed.has(wants)));
  session.defaultSession.setPermissionCheckHandler((_, wants) => allowed.has(wants));

  Menu.setApplicationMenu(menu());
  show();
}

function show() {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.show();
    return win.focus();
  }
  win = new BrowserWindow({
    ...lastPlace(),
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: 'AD Tool',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#2a2b48' : '#e2e6ee',
    // The window buttons sit in the app's own top bar, which is 56 high.
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 20, y: 20 },
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const { webContents: page } = win;
  win.once('ready-to-show', () => win.show());

  // Links to other places open in the browser. The window itself never leaves the app.
  const outside = (url) => /^https?:/.test(url) && shell.openExternal(url);
  page.setWindowOpenHandler(({ url }) => {
    outside(url);
    return { action: 'deny' };
  });
  page.on('will-navigate', (event) => {
    if (event.url.startsWith(HOME)) return;
    event.preventDefault();
    outside(event.url);
  });

  page.on('context-menu', (_, about) => {
    const items = textMenu(page, about);
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });

  // In full screen the window buttons are gone, so the top bar needs no room for them.
  const fill = () => page.executeJavaScript(`document.documentElement.toggleAttribute('data-filled', ${win.isFullScreen()})`).catch(() => {});
  win.on('enter-full-screen', fill);
  win.on('leave-full-screen', fill);
  page.on('did-finish-load', fill);

  win.on('close', (event) => {
    event.preventDefault();
    closeWindow();
  });
  win.loadURL(HOME);
}

/** What a right click on text offers: corrections for a misspelled word first, then the usual copy and paste. */
function textMenu(page, { isEditable, misspelledWord, dictionarySuggestions, selectionText, editFlags }) {
  const line = { type: 'separator' };
  const copy = { role: 'copy', enabled: editFlags.canCopy };
  if (!isEditable) return selectionText.trim() ? [copy] : [];
  const words = dictionarySuggestions.map((word) => ({ label: word, click: () => page.replaceMisspelling(word) }));
  const spelling = !misspelledWord ? [] : [
    ...(words.length ? words : [{ label: 'No Suggestions', enabled: false }]),
    line,
    { label: 'Learn Spelling', click: () => page.session.addWordToSpellCheckerDictionary(misspelledWord) },
    line,
  ];
  return [...spelling, { role: 'cut', enabled: editFlags.canCut }, copy, { role: 'paste', enabled: editFlags.canPaste }, line, { role: 'selectAll' }];
}

/** Closes the window once the page has saved its last change. */
async function closeWindow() {
  if (!win) return;
  const closing = win;
  win = null;
  writeFileSync(WINDOW, JSON.stringify(closing.getNormalBounds()));
  if (closing.isFullScreen()) {
    const left = new Promise((done) => { closing.once('leave-full-screen', done); });
    closing.setFullScreen(false);
    await Promise.race([left, wait(2000)]);
  }
  closing.hide();
  // The page saves right away when it hears this. Hiding the window doesn't always send it.
  await Promise.race([closing.webContents.executeJavaScript("document.dispatchEvent(new Event('visibilitychange'))").catch(() => {}), wait(1000)]);
  await wait(200);
  for (let i = 0; answering && i < 60; i += 1) await wait(50);
  closing.destroy();
}

let leaving = false;
let asking = false;
async function quit(event) {
  if (leaving || !tool) return;
  event.preventDefault();
  if (asking) return;
  if (tool.runs.isWorking()) {
    asking = true;
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      message: 'Something is still being made',
      detail: 'If you quit now, it is lost, but you may still pay for it.',
      buttons: ['Keep AD Tool Open', 'Quit Anyway'],
      defaultId: 0,
      cancelId: 0,
    });
    asking = false;
    if (response === 0) return;
  }
  await closeWindow();
  leaving = true;
  app.quit();
}

/** Where the window was last time, if that is still on a screen. */
function lastPlace() {
  try {
    const place = JSON.parse(readFileSync(WINDOW, 'utf8'));
    const { workArea: area } = screen.getDisplayMatching(place);
    const visible = place.x < area.x + area.width - 100 && place.x + place.width > area.x + 100 && place.y >= area.y - 10 && place.y < area.y + area.height - 100;
    if (visible) return place;
  } catch { /* the first time, or it can't be read */ }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return { width: Math.min(1440, Math.round(width * 0.92)), height: Math.min(940, Math.round(height * 0.94)) };
}

function menu() {
  return Menu.buildFromTemplate([
    {
      role: 'appMenu',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Show Projects in Finder', click: () => shell.openPath(DATA) },
        { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ]);
}

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
