const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const Module = require('node:module');

const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const WEB_DATA_DIR = path.join(ROOT_DIR, '.web-data');
const UPLOAD_DIR = path.join(WEB_DATA_DIR, 'uploads');
const DOWNLOAD_DIR = path.join(WEB_DATA_DIR, 'downloads');
const PORT = Number(process.env.YIBIAO_WEB_PORT || process.env.PORT || 17860);
const HOST = process.env.YIBIAO_WEB_HOST || '127.0.0.1';

fs.mkdirSync(WEB_DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

const clients = new Set();
let activeDialogSelection = null;

function sendEvent(channel, payload) {
  const data = JSON.stringify({ channel, payload });
  for (const res of clients) {
    res.write(`data: ${data}\n\n`);
  }
}

class FakeWebContents extends EventEmitter {
  constructor() {
    super();
    this.id = 1;
    this.debugger = {
      isAttached: () => false,
      attach: () => undefined,
      sendCommand: async () => ({}),
    };
  }

  isDestroyed() { return false; }
  isLoading() { return false; }
  send(channel, payload) { sendEvent(channel, payload); }
  loadURL() { return Promise.resolve(); }
  setWindowOpenHandler() { return undefined; }
  openDevTools() { return undefined; }
}

const webContents = new FakeWebContents();

class FakeBrowserWindow extends EventEmitter {
  constructor() {
    super();
    this.webContents = webContents;
  }

  static getAllWindows() { return [mainWindow]; }
  static fromWebContents() { return mainWindow; }
  isDestroyed() { return false; }
  loadURL() { return Promise.resolve(); }
  loadFile() { return Promise.resolve(); }
  setMenuBarVisibility() { return undefined; }
  show() { return undefined; }
  close() { this.emit('closed'); }
}

const mainWindow = new FakeBrowserWindow();

const ipcHandlers = new Map();
const ipcListeners = new Map();

const ipcMain = {
  handle(channel, handler) { ipcHandlers.set(channel, handler); },
  removeHandler(channel) { ipcHandlers.delete(channel); },
  on(channel, listener) {
    const listeners = ipcListeners.get(channel) || new Set();
    listeners.add(listener);
    ipcListeners.set(channel, listeners);
  },
  removeAllListeners(channel) {
    if (channel) ipcListeners.delete(channel);
    else ipcListeners.clear();
  },
};

function emitIpc(channel, args = []) {
  const event = { sender: webContents };
  for (const listener of ipcListeners.get(channel) || []) {
    listener(event, ...args);
  }
}

async function invokeIpc(channel, args = []) {
  const handler = ipcHandlers.get(channel);
  if (!handler) throw new Error(`未注册的接口：${channel}`);
  return handler({ sender: webContents }, ...args);
}

const app = Object.assign(new EventEmitter(), {
  isPackaged: false,
  getVersion: () => require(path.join(ROOT_DIR, 'package.json')).version || '0.0.0',
  getAppPath: () => ROOT_DIR,
  getPath(name) {
    const paths = {
      userData: WEB_DATA_DIR,
      downloads: DOWNLOAD_DIR,
      documents: path.join(WEB_DATA_DIR, 'documents'),
      temp: path.join(WEB_DATA_DIR, 'temp'),
    };
    const target = paths[name] || WEB_DATA_DIR;
    fs.mkdirSync(target, { recursive: true });
    return target;
  },
  whenReady: () => Promise.resolve(),
  relaunch: () => undefined,
  exit: () => undefined,
  quit: () => undefined,
});

const nativeImage = {
  createFromBuffer(buffer) {
    let size = { width: 1, height: 1 };
    try {
      const { imageSize } = require('image-size');
      const measured = imageSize(buffer);
      size = { width: measured.width || 1, height: measured.height || 1 };
    } catch {}
    return {
      isEmpty: () => !buffer?.length,
      getSize: () => size,
      toPNG: () => buffer,
      toBitmap: () => buffer,
    };
  },
  createFromBitmap(buffer, size) {
    return {
      isEmpty: () => !buffer?.length,
      getSize: () => size || { width: 1, height: 1 },
      toPNG: () => buffer,
      toBitmap: () => buffer,
    };
  },
};

const electronShim = {
  app,
  BrowserWindow: FakeBrowserWindow,
  clipboard: { writeText: () => undefined },
  dialog: {
    async showOpenDialog() {
      if (activeDialogSelection?.length) {
        return { canceled: false, filePaths: activeDialogSelection };
      }
      return { canceled: true, filePaths: [] };
    },
    async showSaveDialog(options = {}) {
      const filePath = options.defaultPath || path.join(DOWNLOAD_DIR, `yibiao-${Date.now()}.docx`);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      return { canceled: false, filePath };
    },
  },
  ipcMain,
  nativeImage,
  shell: {
    openExternal: async () => undefined,
    openPath: async () => '',
  },
  utilityProcess: {
    fork() { throw new Error('Web 模式暂不支持 Electron utilityProcess'); },
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'electron') return electronShim;
  if (request === 'better-sqlite3') return require('./sqliteCompat.cjs');
  return originalLoad.call(this, request, parent, isMain);
};

const { registerIpcHandlers } = require('../electron/ipc/index.cjs');
const { getGeneratedImagesDir, getImportedImagesDir } = require('../electron/utils/paths.cjs');

registerIpcHandlers({
  app,
  mainWindow,
  checkAndDownloadUpdate: async () => ({ enabled: false, updateAvailable: false, message: 'Web 模式暂不支持自动更新' }),
  triggerUpdateDownload: async () => ({ enabled: false, updateAvailable: false, message: 'Web 模式暂不支持自动更新' }),
  quitAndInstall: async () => ({ success: false, message: 'Web 模式暂不支持安装更新' }),
  getLatestVersion: async () => ({ version: app.getVersion(), name: app.getVersion(), body: '', published_at: '', html_url: '' }),
  getUpdateDownloadUrl: async () => '',
  openDeveloperTokenStatsWindow: async () => ({ success: true }),
  closeDeveloperTokenStatsWindow: () => undefined,
  openDeveloperAgentMonitorWindow: async () => ({ success: true }),
  closeDeveloperAgentMonitorWindow: () => undefined,
});

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function getBody(req, maxBytes = 100 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('请求内容太大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function safeFileName(value) {
  return String(value || 'upload.bin').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim() || 'upload.bin';
}

function splitBuffer(buffer, separator) {
  const parts = [];
  let start = 0;
  let index = buffer.indexOf(separator, start);
  while (index !== -1) {
    parts.push(buffer.subarray(start, index));
    start = index + separator.length;
    index = buffer.indexOf(separator, start);
  }
  parts.push(buffer.subarray(start));
  return parts;
}

async function handleUpload(req, res) {
  const contentType = req.headers['content-type'] || '';
  const boundary = /boundary=(?:(?:"([^"]+)")|([^;]+))/i.exec(contentType)?.[1] || /boundary=(?:(?:"([^"]+)")|([^;]+))/i.exec(contentType)?.[2];
  if (!boundary) return sendJson(res, 400, { success: false, message: '缺少上传边界' });

  const body = await getBody(req);
  const marker = Buffer.from(`--${boundary}`);
  const files = [];
  for (const part of splitBuffer(body, marker)) {
    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) continue;
    const header = part.subarray(0, headerEnd).toString('utf-8');
    const filename = /filename="([^"]*)"/i.exec(header)?.[1];
    if (!filename) continue;
    let content = part.subarray(headerEnd + 4);
    if (content.subarray(0, 2).toString() === '\r\n') content = content.subarray(2);
    if (content.subarray(-2).toString() === '\r\n') content = content.subarray(0, -2);
    if (content.subarray(-2).toString() === '--') content = content.subarray(0, -2);

    const originalName = safeFileName(filename);
    const ext = path.extname(originalName);
    const storedName = `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`;
    const filePath = path.join(UPLOAD_DIR, storedName);
    await fsp.writeFile(filePath, content);
    files.push({ name: originalName, path: filePath, size: content.length });
  }
  return sendJson(res, 200, { success: true, files });
}

async function handleInvoke(req, res) {
  try {
    const body = JSON.parse((await getBody(req)).toString('utf-8') || '{}');
    let { channel, args = [] } = body;
    if (!channel || !Array.isArray(args)) throw new Error('请求格式不正确');

    if (channel === 'knowledge-base:upload-documents-web') {
      activeDialogSelection = Array.isArray(args[1]) ? args[1].map(String).filter(Boolean) : [];
      channel = 'knowledge-base:upload-documents';
      args = [args[0]];
    } else {
      activeDialogSelection = null;
    }

    const data = await invokeIpc(channel, args);
    activeDialogSelection = null;
    return sendJson(res, 200, { success: true, data });
  } catch (error) {
    activeDialogSelection = null;
    return sendJson(res, 500, { success: false, message: error?.message || String(error) });
  }
}

async function handleSend(req, res) {
  try {
    const body = JSON.parse((await getBody(req)).toString('utf-8') || '{}');
    emitIpc(body.channel, Array.isArray(body.args) ? body.args : []);
    return sendJson(res, 200, { success: true });
  } catch (error) {
    return sendJson(res, 500, { success: false, message: error?.message || String(error) });
  }
}

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }[ext] || 'application/octet-stream';
}

function isInside(baseDir, targetPath) {
  const relative = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return relative === '' || (relative && !relative.startsWith('..') && !path.isAbsolute(relative));
}

async function serveFile(res, filePath) {
  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error('not file');
    res.writeHead(200, { 'Content-Type': contentTypeFor(filePath), 'Content-Length': stat.size });
    fs.createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }
}

async function handleAsset(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean);
  const host = decodeURIComponent(parts[1] || '');
  const relativePath = decodeURIComponent(parts.slice(2).join('/'));
  const roots = {
    'generated-images': getGeneratedImagesDir(app),
    'imported-images': getImportedImagesDir(app),
  };
  const root = roots[host];
  if (!root || !relativePath) return serveFile(res, '');
  const target = path.resolve(root, relativePath);
  if (!isInside(root, target)) return serveFile(res, '');
  return serveFile(res, target);
}

async function handleStatic(req, res, url) {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<h2>Web 版本还没有构建</h2><p>请先在 client 目录运行 npm run build，然后再运行 npm run web。</p>');
    return;
  }
  const rawPath = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const target = path.resolve(DIST_DIR, rawPath.replace(/^\/+/, ''));
  if (!isInside(DIST_DIR, target)) return serveFile(res, '');
  if (fs.existsSync(target) && fs.statSync(target).isFile()) return serveFile(res, target);
  return serveFile(res, path.join(DIST_DIR, 'index.html'));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
  try {
    if (req.method === 'GET' && url.pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write('\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/invoke') return handleInvoke(req, res);
    if (req.method === 'POST' && url.pathname === '/api/send') return handleSend(req, res);
    if (req.method === 'POST' && url.pathname === '/api/upload') return handleUpload(req, res);
    if (req.method === 'GET' && url.pathname.startsWith('/yibiao-asset/')) return handleAsset(req, res, url);
    if (req.method === 'GET') return handleStatic(req, res, url);
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
  } catch (error) {
    sendJson(res, 500, { success: false, message: error?.message || String(error) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`易标 Web 版本已启动：http://${HOST}:${PORT}`);
  console.log(`本地数据目录：${WEB_DATA_DIR}`);
});

process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});
