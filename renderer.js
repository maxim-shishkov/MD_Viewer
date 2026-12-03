const api = window.mdvBridge;
const $ = (id) => document.getElementById(id);

// Показываем ошибки прямо в окне, чтобы было видно, что пошло не так
function showError(msg) {
  const md = document.getElementById('md');
  if (md) md.insertAdjacentHTML('afterbegin', '<pre style="color:#e5534b;white-space:pre-wrap">Ошибка: ' +
    String(msg).replace(/</g, '&lt;') + '</pre>');
}
window.addEventListener('error', (e) => showError(e.message));
window.addEventListener('unhandledrejection', (e) => showError(e.reason && e.reason.message || e.reason));

if (!api) showError('preload не загрузился (window.mdvBridge отсутствует)');

let settings = {};
let files = [];
let currentPath = '';
let lastText = null;
let baseHref = '';

const FALLBACK_FONTS = ['Helvetica Neue', 'Arial', 'Georgia', 'Times New Roman', 'Palatino', 'Avenir',
  'Verdana', 'Optima', 'Menlo', 'Courier New', 'SF Mono', 'Charter'];

// ---------- Настройки ----------
function applySettings() {
  const root = document.documentElement.style;
  root.setProperty('--font', settings.font
    ? `"${settings.font}", -apple-system, sans-serif`
    : '-apple-system, "Helvetica Neue", sans-serif');
  root.setProperty('--size', settings.fontSize + 'px');
  root.setProperty('--alpha', settings.opacity);
  root.setProperty('--text-alpha', settings.textOpacity);
  $('sizeVal').textContent = settings.fontSize;
  $('opVal').textContent = Math.round(settings.opacity * 100) + '%';
  $('txVal').textContent = Math.round(settings.textOpacity * 100) + '%';
  $('folderBtn').textContent = settings.folder
    ? '📁 ' + settings.folder.split('/').filter(Boolean).pop()
    : '📁 Выбрать папку…';
  $('folderBtn').title = settings.folder || '';
}

function setSetting(patch) {
  Object.assign(settings, patch);
  api.setSettings(patch);
  applySettings();
}

function fillFonts(list) {
  const sel = $('font');
  const names = [...new Set(list)];
  if (settings.font && !names.includes(settings.font)) names.unshift(settings.font);
  sel.innerHTML = '<option value="">Системный</option>';
  for (const name of names) {
    const o = document.createElement('option');
    o.value = name; o.textContent = name;
    sel.appendChild(o);
  }
  sel.value = settings.font || '';
}

// ---------- Файлы ----------
function renderFileList() {
  const nav = $('files');
  nav.innerHTML = '';
  if (!files.length) {
    nav.innerHTML = '<div class="empty">' + (settings.folder ? 'Нет .md файлов' : 'Папка не выбрана') + '</div>';
    return;
  }
  for (const f of files) {
    const d = document.createElement('div');
    d.className = 'file' + (f.path === currentPath ? ' active' : '');
    d.textContent = f.name;
    d.title = f.name;
    d.onclick = () => openFile(f);
    nav.appendChild(d);
  }
}

function slug(t) {
  return t.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');
}

function setBase(filePath) {
  const dir = filePath.slice(0, filePath.lastIndexOf('/') + 1);
  baseHref = 'file://' + encodeURI(dir).replace(/[#?]/g, encodeURIComponent);
  let b = document.querySelector('base');
  if (!b) { b = document.createElement('base'); document.head.prepend(b); }
  b.href = baseHref;
}

async function openFile(f, { keepScroll = false } = {}) {
  const text = await api.readFile(f.path);
  const same = f.path === currentPath;
  currentPath = f.path;
  renderFileList();
  if (same && text === lastText) return;
  lastText = text;

  const content = $('content');
  const top = content.scrollTop;
  setBase(f.path);
  $('md').innerHTML = window.marked ? marked.parse(text) : '<pre>' + text.replace(/</g, '&lt;') + '</pre>';
  $('md').querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h => { h.id = slug(h.textContent); });
  content.scrollTop = keepScroll && same ? top : 0;

  if (settings.selected !== f.path) setSetting({ selected: f.path });
}

async function refreshFiles() {
  if (!settings.folder) {
    $('md').innerHTML = '<p class="hint">👉 Выберите папку с .md файлами в панели справа (кнопка «Выбрать папку…»).</p>';
    files = []; renderFileList();
    return;
  }
  files = await api.listFiles(settings.folder);
  const cur = files.find(f => f.path === currentPath)
           || files.find(f => f.path === settings.selected)
           || files[0];
  if (cur) await openFile(cur, { keepScroll: true });
  else {
    currentPath = ''; lastText = null;
    $('md').innerHTML = '<p class="hint">В выбранной папке нет .md файлов.</p>';
    renderFileList();
  }
}

// ---------- Ссылки в документе ----------
$('md').addEventListener('click', (e) => {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href') || '';
  if (href.startsWith('#')) {
    const raw = decodeURIComponent(href.slice(1));
    const el = document.getElementById(raw.toLowerCase()) || document.getElementById(raw);
    if (el) el.scrollIntoView();
  } else if (/^(https?:|mailto:)/i.test(href)) {
    api.openExternal(href);
  } else {
    try {
      const p = decodeURIComponent(new URL(href, baseHref).pathname);
      const f = files.find(x => x.path === p);
      if (f) openFile(f);
    } catch {}
  }
});

// ---------- Выезжающая панель ----------
const panel = $('panel');
let hovering = false, pinned = false, dragging = false, startup = true, closeTimer = null;

function updatePanel() {
  clearTimeout(closeTimer);
  if (hovering || pinned || dragging || startup) panel.classList.add('open');
  else closeTimer = setTimeout(() => panel.classList.remove('open'), 250);
}
panel.addEventListener('mouseenter', () => { hovering = true; startup = false; updatePanel(); });
panel.addEventListener('mouseleave', () => { hovering = false; updatePanel(); });
// запасной вариант: мышь у самого правого края окна
document.addEventListener('mousemove', (e) => {
  if (!hovering && e.clientX >= window.innerWidth - 24) { hovering = true; updatePanel(); }
});
document.documentElement.addEventListener('mouseleave', () => { hovering = false; updatePanel(); });
// пока тянем ползунок или открыт выпадающий список — не сворачиваем
panel.addEventListener('pointerdown', () => { dragging = true; startup = false; updatePanel(); });
window.addEventListener('pointerup', () => { dragging = false; updatePanel(); });
$('font').addEventListener('focus', () => { pinned = true; updatePanel(); });
$('font').addEventListener('blur', () => { pinned = false; updatePanel(); });

// ---------- Инициализация ----------
async function init() {
  settings = await api.getSettings();

  fillFonts(FALLBACK_FONTS);           // сразу, не дожидаясь списка системных шрифтов
  api.listFonts().then(list => { if (list && list.length) fillFonts(list); }).catch(() => {});

  $('size').value = settings.fontSize;
  $('opacity').value = Math.round(settings.opacity * 100);
  $('textOpacity').value = Math.round(settings.textOpacity * 100);
  $('blur').checked = !!settings.blur;
  $('top').checked = !!settings.alwaysOnTop;
  applySettings();

  $('font').onchange = (e) => { setSetting({ font: e.target.value }); e.target.blur(); };
  $('size').oninput = (e) => setSetting({ fontSize: +e.target.value });
  $('opacity').oninput = (e) => setSetting({ opacity: +e.target.value / 100 });
  $('textOpacity').oninput = (e) => setSetting({ textOpacity: +e.target.value / 100 });
  $('blur').onchange = (e) => setSetting({ blur: e.target.checked });
  $('top').onchange = (e) => setSetting({ alwaysOnTop: e.target.checked });
  $('folderBtn').onclick = async () => {
    const p = await api.pickFolder();
    if (p) {
      currentPath = ''; lastText = null;
      setSetting({ folder: p, selected: '' });
      await refreshFiles();
      setTimeout(() => { startup = false; updatePanel(); }, 1500);
    }
  };

  window.addEventListener('focus', refreshFiles);   // подхватываем правки файлов
  await refreshFiles();

  // при запуске панель показана; если папка уже выбрана — уберём через пару секунд
  if (settings.folder) setTimeout(() => { startup = false; updatePanel(); }, 3000);
}
init().catch(e => showError(e.message || e));
