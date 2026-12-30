const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');

let mainWindow = null;
const secretsPath = () => path.join(app.getPath('userData'), 'yarbiz-secrets.bin');
const configPath = () => path.join(app.getPath('userData'), 'yarbiz-desktop.json');

function loadDesktopConfig() {
  try {
    if (fs.existsSync(configPath())) {
      return JSON.parse(fs.readFileSync(configPath(), 'utf-8'));
    }
  } catch {}
  return { workspaceDir: path.join(app.getPath('documents'), 'YarbizProjects') };
}

function saveDesktopConfig(cfg) {
  fs.mkdirSync(path.dirname(configPath()), { recursive: true });
  fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2), 'utf-8');
}

function resolveSafe(baseDir, relPath) {
  const normalizedBase = path.resolve(baseDir);
  const target = path.resolve(normalizedBase, relPath || '.');
  if (!target.startsWith(normalizedBase)) {
    throw new Error('Ruta fuera del workspace permitido');
  }
  return target;
}

function walkDir(dir, baseDir, out = [], depth = 0) {
  if (depth > 6 || out.length > 500) return out;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  const ignore = new Set(['node_modules', '.git', 'dist', 'release', 'build', '.cache']);
  for (const entry of entries) {
    if (ignore.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      walkDir(full, baseDir, out, depth + 1);
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(full);
        out.push({ path: rel, size: stat.size, modified: stat.mtimeMs });
      } catch {}
    }
  }
  return out;
}

function createWindow() {
  Menu.setApplicationMenu(null);
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0a0d14',
    title: 'Yarbiz AI',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC: Platform info & Workspace
ipcMain.handle('app:info', () => {
  const cfg = loadDesktopConfig();
  return {
    isElectron: true,
    platform: process.platform,
    version: app.getVersion(),
    workspaceDir: cfg.workspaceDir,
    userDataDir: app.getPath('userData'),
  };
});

function resolveProjectBase(cfg, projectRef) {
  if (!projectRef) return path.resolve(cfg.workspaceDir);
  if (path.isAbsolute(projectRef)) return path.resolve(projectRef);
  return resolveSafe(cfg.workspaceDir, projectRef);
}

const TEXT_EXT_RE = /\.(html?|css|scss|less|js|mjs|cjs|ts|tsx|jsx|json|md|txt|svg|xml|yml|yaml|py|java|kt|go|rs|php|sql|env|gitignore|sh|bat|ps1)$/i;

ipcMain.handle('fs:pickWorkspace', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Seleccionar carpeta de proyectos para Yarbiz AI',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const cfg = loadDesktopConfig();
  cfg.workspaceDir = res.filePaths[0];
  saveDesktopConfig(cfg);
  return cfg.workspaceDir;
});

ipcMain.handle('fs:pickProjectFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Seleccionar o crear carpeta para el proyecto',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const folderPath = path.resolve(res.filePaths[0]);
  const entries = walkDir(folderPath, folderPath);
  const files = {};
  let loadedCount = 0;
  for (const entry of entries) {
    if (loadedCount >= 60) break;
    if (entry.size > 256 * 1024) continue;
    if (!TEXT_EXT_RE.test(entry.path)) continue;
    try {
      const full = path.join(folderPath, entry.path);
      files[entry.path] = fs.readFileSync(full, 'utf-8');
      loadedCount++;
    } catch {}
  }
  return {
    path: folderPath,
    name: path.basename(folderPath) || 'Proyecto Local',
    files,
    totalFound: entries.length,
    loadedCount,
  };
});

ipcMain.handle('fs:list', (_e, projectRef) => {
  const cfg = loadDesktopConfig();
  const base = resolveProjectBase(cfg, projectRef);
  if (!fs.existsSync(base)) return [];
  return walkDir(base, base);
});

ipcMain.handle('fs:read', (_e, projectRef, relPath) => {
  const cfg = loadDesktopConfig();
  const base = resolveProjectBase(cfg, projectRef);
  const target = resolveSafe(base, relPath);
  if (!fs.existsSync(target)) throw new Error(`Archivo no encontrado: ${relPath}`);
  return fs.readFileSync(target, 'utf-8');
});

ipcMain.handle('fs:write', (_e, projectRef, relPath, content) => {
  const cfg = loadDesktopConfig();
  const base = resolveProjectBase(cfg, projectRef);
  const target = resolveSafe(base, relPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf-8');
  return { ok: true, fullPath: target };
});

ipcMain.handle('fs:delete', (_e, projectRef, relPath) => {
  const cfg = loadDesktopConfig();
  const base = resolveProjectBase(cfg, projectRef);
  const target = resolveSafe(base, relPath);
  if (fs.existsSync(target)) {
    fs.rmSync(target, { recursive: true, force: true });
  }
  return { ok: true };
});

ipcMain.handle('fs:openWorkspace', (_e, projectRef) => {
  const cfg = loadDesktopConfig();
  const base = resolveProjectBase(cfg, projectRef);
  fs.mkdirSync(base, { recursive: true });
  shell.openPath(base);
  return { ok: true, path: base };
});

// IPC: Shell Execution (Windows PowerShell / POSIX sh)
ipcMain.handle('shell:exec', (_e, command, projectRef, timeoutMs = 60000) => {
  return new Promise((resolve) => {
    const cfg = loadDesktopConfig();
    const cwd = resolveProjectBase(cfg, projectRef);
    fs.mkdirSync(cwd, { recursive: true });
    exec(
      command,
      {
        cwd,
        timeout: Math.min(Math.max(timeoutMs, 1000), 180000),
        maxBuffer: 2 * 1024 * 1024,
        shell: process.platform === 'win32' ? 'powershell.exe' : '/bin/bash',
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          exitCode: error ? error.code ?? 1 : 0,
          stdout: (stdout || '').slice(0, 64000),
          stderr: (stderr || (error ? error.message : '')).slice(0, 64000),
          cwd,
        });
      }
    );
  });
});

// IPC: CORS-free fetch proxy
ipcMain.handle('net:fetch', async (_e, url, options = {}) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 90000);
  try {
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers: options.headers || {},
      body: options.body,
      signal: controller.signal,
    });
    const text = await res.text();
    const headers = {};
    res.headers.forEach((v, k) => {
      headers[k] = v;
    });
    return { ok: res.ok, status: res.status, statusText: res.statusText, headers, body: text };
  } catch (err) {
    return { ok: false, status: 0, statusText: err?.message || 'Network error', headers: {}, body: '' };
  } finally {
    clearTimeout(timeout);
  }
});

// IPC: Encrypted Secret Storage (DPAPI on Windows)
ipcMain.handle('secrets:save', (_e, jsonString) => {
  try {
    const p = secretsPath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    if (safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(jsonString);
      fs.writeFileSync(p, encrypted);
      return { ok: true, encrypted: true };
    }
    fs.writeFileSync(p + '.json', jsonString, 'utf-8');
    return { ok: true, encrypted: false };
  } catch (err) {
    return { ok: false, error: err?.message };
  }
});

ipcMain.handle('secrets:load', () => {
  try {
    const p = secretsPath();
    if (fs.existsSync(p) && safeStorage.isEncryptionAvailable()) {
      const buf = fs.readFileSync(p);
      return safeStorage.decryptString(buf);
    }
    if (fs.existsSync(p + '.json')) {
      return fs.readFileSync(p + '.json', 'utf-8');
    }
  } catch {}
  return null;
});

ipcMain.handle('shell:openExternal', (_e, url) => {
  if (/^https?:\/\//i.test(url)) {
    return shell.openExternal(url);
  }
});

// IPC: Safe In-Place Desktop Updater (preserves %APPDATA%\yarbiz-ai data!)
ipcMain.handle('updater:downloadAndInstall', async (event, downloadUrl, filename) => {
  const allowedHosts = ['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];
  let parsed;
  try {
    parsed = new URL(downloadUrl);
  } catch {
    return { ok: false, error: 'URL de actualización inválida.' };
  }
  if (parsed.protocol !== 'https:' || !allowedHosts.includes(parsed.hostname)) {
    return { ok: false, error: 'Origen de actualización no autorizado.' };
  }

  const safeName = path.basename(String(filename || 'YarbizAI-Update.exe')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const destPath = path.join(app.getPath('downloads'), safeName);

  try {
    const res = await fetch(downloadUrl, { redirect: 'follow' });
    if (!res.ok || !res.body) {
      return { ok: false, error: `Error descargando actualización (HTTP ${res.status}).` };
    }
    const total = Number(res.headers.get('content-length') || 0);
    let received = 0;
    const reader = res.body.getReader();
    const outStream = fs.createWriteStream(destPath);

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        outStream.write(Buffer.from(value));
        const percent = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0;
        event.sender.send('updater:progress', { received, total, percent });
      }
    } finally {
      outStream.end();
      await new Promise((resolve) => outStream.on('finish', resolve));
    }

    const openErr = await shell.openPath(destPath);
    if (openErr) {
      return { ok: false, error: `Archivo guardado en ${destPath}, pero no se pudo abrir: ${openErr}` };
    }
    // Quit shortly after launching installer so Setup can overwrite cleanly without touching userData
    setTimeout(() => app.quit(), 1200);
    return { ok: true, path: destPath };
  } catch (err) {
    return { ok: false, error: err?.message || 'Error descargando actualización.' };
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
