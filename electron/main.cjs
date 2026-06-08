const { app, BrowserWindow, ipcMain, dialog, shell, session, nativeImage } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');
const { autoUpdater } = require('electron-updater');
const isDev = !app.isPackaged;

// Deeply separate Production and Testing/Homologation user directories
const isTestEnv = app.name === 'ERP Teste' || process.env.VITE_APP_ENV === 'teste';
if (isTestEnv) {
  const customUserDataPath = path.join(app.getPath('appData'), 'LukasfeERP-Teste');
  app.setPath('userData', customUserDataPath);
  console.log('[ENV] TEST/HOMOLOGATION detected. Operating isolated userData:', customUserDataPath);
} else {
  console.log('[ENV] PRODUCTION detected. Operating official userData.');
}

process.on('uncaughtException', (err) => {
  console.error('[FATAL][UNCAUGHT_EXCEPTION]', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[FATAL][UNHANDLED_REJECTION]', reason);
});

function getDebugDumpDir() {
  const dir = path.join(app.getPath('userData'), 'debug_dumps');
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch (err) {
    console.error('[DEBUG-DUMP] Failed to create DEBUG_DUMP_DIR:', err);
  }
  return dir;
}

function rotateFileIfNeeded(filePath, maxSizeBytes = 1000 * 1024, maxBackups = 5) {
  try {
    if (!fs.existsSync(filePath)) return;
    const stats = fs.statSync(filePath);
    if (stats.size < maxSizeBytes) return;

    // Rotate backups! Slide i to i+1
    for (let i = maxBackups - 1; i >= 1; i--) {
      const source = filePath + '.' + i;
      const target = filePath + '.' + (i + 1);
      if (fs.existsSync(source)) {
        try {
          fs.renameSync(source, target);
        } catch (e) {
          // ignore rename collisions
        }
      }
    }
    
    // Rename current active file to file.1
    const backup1 = filePath + '.1';
    fs.renameSync(filePath, backup1);
    console.log(`[LOG-ROTATOR] Rotated ${filePath} to ${backup1} because it exceeded ${maxSizeBytes} bytes.`);
  } catch (err) {
    console.error('[LOG-ROTATOR] Error rotating file:', err);
  }
}

let mainWindow = null;
let kioskWindow = null;
let customerDisplayWindow = null;
let totemControlWindow = null;
let localHttpServer = null;
let localWss = null;
const activeWsClients = new Set();

// Configure auto updater
function setupAutoUpdater(win) {
  if (isDev) return;

  autoUpdater.on('checking-for-update', () => {
    win.webContents.send('update-status', { status: 'checking', message: 'Verificando atualizações...' });
  });
  
  autoUpdater.on('update-available', (info) => {
    win.webContents.send('update-status', { 
      status: 'available', 
      message: 'Nova atualização disponível!', 
      version: info.version 
    });
  });
  
  autoUpdater.on('update-not-available', (info) => {
    win.webContents.send('update-status', { 
      status: 'uptodate', 
      message: 'Sistema já está na versão mais recente.',
      version: info.version 
    });
  });
  
  autoUpdater.on('error', (err) => {
    win.webContents.send('update-status', { 
      status: 'error', 
      message: 'Erro ao verificar atualizações.', 
      error: err.message 
    });
  });
  
  autoUpdater.on('download-progress', (progressObj) => {
    win.webContents.send('update-progress', {
      percent: progressObj.percent,
      bytesPerSecond: progressObj.bytesPerSecond,
      total: progressObj.total,
      transferred: progressObj.transferred
    });
  });
  
  autoUpdater.on('update-downloaded', (info) => {
    win.webContents.send('update-status', { 
      status: 'downloaded', 
      message: 'Atualização baixada e pronta para instalar!',
      version: info.version 
    });
  });

  autoUpdater.checkForUpdatesAndNotify().catch(err => {
    console.error('Error starting updater:', err);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs')
    },
    title: "Lukasfe ERP Core",
    backgroundColor: '#000000',
    show: false
  });

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    console.error('[FATAL][DID_FAIL_LOAD]', { errorCode, errorDescription, validatedURL });
  });

  mainWindow.webContents.on('render-process-gone', (event, details) => {
    console.error('[FATAL][RENDER_PROCESS_GONE]', details);
  });

  mainWindow.webContents.on('unresponsive', () => {
    console.warn('[FATAL][UNRESPONSIVE]');
  });

  mainWindow.webContents.on('dom-ready', () => {
    console.log('[DEBUG][DOM_READY] Main window DOM is fully loaded.');
  });

  if (isDev) {
    mainWindow.webContents.openDevTools();
  }

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    setupAutoUpdater(mainWindow);
  });

  return mainWindow;
}

// IPC Handlers
ipcMain.on('get-env-mode', (event) => {
  event.returnValue = isTestEnv ? 'teste' : 'producao';
});

ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('restart-app', () => {
  autoUpdater.quitAndInstall();
});

ipcMain.handle('check-for-updates', async () => {
  if (isDev) return { success: true, status: 'dev', message: 'Em modo de desenvolvimento' };
  
  return new Promise((resolve) => {
    let completed = false;
    
    const timeout = setTimeout(() => {
      if (!completed) {
        completed = true;
        cleanup();
        resolve({ success: false, error: 'Tempo limite esgotado ao verificar atualizações (15s).' });
      }
    }, 15000);

    const onUpdateAvailable = (info) => {
      if (!completed) {
        completed = true;
        cleanup();
        resolve({ success: true, updateAvailable: true, version: info.version });
      }
    };

    const onUpdateNotAvailable = (info) => {
      if (!completed) {
        completed = true;
        cleanup();
        resolve({ success: true, updateAvailable: false, version: info.version });
      }
    };

    const onError = (err) => {
      if (!completed) {
        completed = true;
        cleanup();
        resolve({ success: false, error: err.message || 'Erro desconhecido ao verificar atualizações.' });
      }
    };

    const cleanup = () => {
      clearTimeout(timeout);
      autoUpdater.removeListener('update-available', onUpdateAvailable);
      autoUpdater.removeListener('update-not-available', onUpdateNotAvailable);
      autoUpdater.removeListener('error', onError);
    };

    autoUpdater.once('update-available', onUpdateAvailable);
    autoUpdater.once('update-not-available', onUpdateNotAvailable);
    autoUpdater.once('error', onError);

    autoUpdater.checkForUpdates().catch(err => {
      if (!completed) {
        completed = true;
        cleanup();
        resolve({ success: false, error: err.message });
      }
    });
  });
});

ipcMain.handle('get-local-ip', async () => {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
});

ipcMain.handle('check-file-exists', async (event, filePath) => {
  try {
    const exists = fs.existsSync(filePath);
    return { success: exists };
  } catch (e) {
    return { success: false };
  }
});

ipcMain.handle('clear-debug-dumps', async () => {
  const dumpsDir = getDebugDumpDir();
  try {
    if (fs.existsSync(dumpsDir)) {
      const files = fs.readdirSync(dumpsDir);
      for (const file of files) {
        const filePath = path.join(dumpsDir, file);
        fs.unlinkSync(filePath);
      }
      console.log('[DEBUG-DUMP] All files inside debug_dumps cleared successfully.');
    }
    return { success: true };
  } catch (err) {
    console.error('[DEBUG-DUMP] Failed to clear debug dumps folder:', err);
    return { success: false, error: err.message };
  }
});

// Device pairing persistent variables
let currentPairingPin = null;
let currentPairingPinExpiresAt = 0;
let trustedDevices = null;
let pairingAuditLogs = null;
const pairingBruteForceTracker = {};

function loadTrustedDevices() {
  if (trustedDevices !== null) return;
  const trustedDevicesFilePath = path.join(app.getPath('userData'), 'trusted_devices.json');
  try {
    if (fs.existsSync(trustedDevicesFilePath)) {
      const data = fs.readFileSync(trustedDevicesFilePath, 'utf8');
      trustedDevices = JSON.parse(data);
    } else {
      trustedDevices = [];
    }
  } catch (err) {
    trustedDevices = [];
  }
}

function saveTrustedDevices() {
  if (trustedDevices === null) return;
  const trustedDevicesFilePath = path.join(app.getPath('userData'), 'trusted_devices.json');
  try {
    fs.writeFileSync(trustedDevicesFilePath, JSON.stringify(trustedDevices, null, 2), 'utf8');
  } catch (err) {}
}

function loadPairingAudit() {
  if (pairingAuditLogs !== null) return;
  const auditFilePath = path.join(app.getPath('userData'), 'pairing_audit.json');
  try {
    if (fs.existsSync(auditFilePath)) {
      pairingAuditLogs = JSON.parse(fs.readFileSync(auditFilePath, 'utf8'));
    } else {
      pairingAuditLogs = [];
    }
  } catch (err) {
    pairingAuditLogs = [];
  }
}

function savePairingAudit() {
  if (pairingAuditLogs === null) return;
  const auditFilePath = path.join(app.getPath('userData'), 'pairing_audit.json');
  try {
    fs.writeFileSync(auditFilePath, JSON.stringify(pairingAuditLogs, null, 2), 'utf8');
  } catch (err) {}
}

function addPairingAudit(action, description, details) {
  loadPairingAudit();
  const entry = {
    id: 'pa_' + Math.random().toString(36).substring(2, 9),
    timestamp: Date.now(),
    action,
    description,
    details
  };
  pairingAuditLogs.unshift(entry);
  if (pairingAuditLogs.length > 200) {
    pairingAuditLogs = pairingAuditLogs.slice(0, 200);
  }
  savePairingAudit();
  
  if (mainWindow) {
    mainWindow.webContents.send('new-pairing-audit', entry);
  }
}

let physicalPrintErrors = null;

function loadPhysicalPrintErrors() {
  if (physicalPrintErrors !== null) return;
  const filePath = path.join(app.getPath('userData'), 'physical_print_errors.json');
  try {
    if (fs.existsSync(filePath)) {
      physicalPrintErrors = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } else {
      physicalPrintErrors = [];
    }
  } catch (err) {
    physicalPrintErrors = [];
  }
}

function savePhysicalPrintErrors() {
  if (physicalPrintErrors === null) return;
  const filePath = path.join(app.getPath('userData'), 'physical_print_errors.json');
  try {
    fs.writeFileSync(filePath, JSON.stringify(physicalPrintErrors, null, 2), 'utf8');
  } catch (err) {}
}

function addPhysicalPrintError(printerName, documentName, paperSize, jobId, errorCode, errorMessage, raw) {
  loadPhysicalPrintErrors();
  const entry = {
    id: 'pe_' + Math.random().toString(36).substring(2, 9),
    timestamp: Date.now(),
    printerName: printerName || 'Impressora Desconhecida',
    documentName: documentName || 'Documento',
    paperSize: paperSize || 'Desconhecido',
    jobId: jobId || 'SISTEMA',
    errorCode: errorCode || 'PRINT_FAILED',
    errorMessage: errorMessage || 'Falha de comunicação/driver com a impressora.',
    raw: typeof raw === 'string' ? raw : (raw ? JSON.stringify(raw, null, 2) : '')
  };
  physicalPrintErrors.unshift(entry);
  if (physicalPrintErrors.length > 200) {
    physicalPrintErrors = physicalPrintErrors.slice(0, 200);
  }
  savePhysicalPrintErrors();
}

let syncedERPCollections = null;

function loadSyncedERPCollections() {
  if (syncedERPCollections !== null) return;
  const filePath = path.join(app.getPath('userData'), 'synced_erp_collections.json');
  try {
    if (fs.existsSync(filePath)) {
      syncedERPCollections = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } else {
      syncedERPCollections = {};
    }
  } catch (err) {
    syncedERPCollections = {};
  }
}

function saveSyncedERPCollections() {
  if (syncedERPCollections === null) return;
  const filePath = path.join(app.getPath('userData'), 'synced_erp_collections.json');
  try {
    fs.writeFileSync(filePath, JSON.stringify(syncedERPCollections, null, 2), 'utf8');
  } catch (err) {}
}

ipcMain.handle('generate-pairing-pin', async () => {
  const pin = Math.floor(100000 + Math.random() * 900000).toString();
  currentPairingPin = pin;
  currentPairingPinExpiresAt = Date.now() + 5 * 60 * 1000;
  return { pin, expiresAt: currentPairingPinExpiresAt };
});

ipcMain.handle('get-pairing-pin', async () => {
  return { pin: currentPairingPin, expiresAt: currentPairingPinExpiresAt };
});

ipcMain.handle('get-local-devices', async () => {
  loadTrustedDevices();
  return trustedDevices;
});

ipcMain.handle('get-pairing-audit-logs', async () => {
  loadPairingAudit();
  return pairingAuditLogs;
});

ipcMain.handle('clear-pairing-audit-logs', async () => {
  pairingAuditLogs = [];
  savePairingAudit();
  return { success: true };
});

ipcMain.handle('get-physical-print-errors', async () => {
  loadPhysicalPrintErrors();
  return physicalPrintErrors;
});

ipcMain.handle('clear-physical-print-errors', async () => {
  physicalPrintErrors = [];
  savePhysicalPrintErrors();
  return { success: true };
});

ipcMain.handle('set-device-status', async (event, { deviceId, action, token, name }) => {
  loadTrustedDevices();
  const device = trustedDevices.find(d => d.deviceId === deviceId);
  if (device) {
    if (action === 'approve') {
      device.status = 'trusted';
      const crypto = require('crypto');
      device.token = crypto.randomBytes(32).toString('hex');
      addPairingAudit(
        'device_approved',
        `Dispositivo aprovado por Administrador: ${device.name}`,
        { deviceId, type: device.type, name: device.name }
      );
    } else if (action === 'decline') {
      device.status = 'blocked';
      addPairingAudit(
        'device_declined',
        `Solicitação de pareamento recusada para: ${device.name}`,
        { deviceId, type: device.type, name: device.name }
      );
    } else if (action === 'block') {
      device.status = 'blocked';
      addPairingAudit(
        'device_declined',
        `Dispositivo bloqueado na rede: ${device.name}`,
        { deviceId, type: device.type, name: device.name }
      );
    } else if (action === 'unblock') {
      device.status = 'trusted';
      addPairingAudit(
        'device_approved',
        `Dispositivo reativado/desbloqueado: ${device.name}`,
        { deviceId, type: device.type, name: device.name }
      );
    } else if (action === 'rename') {
      const oldName = device.name;
      device.name = name || device.name;
      addPairingAudit(
        'device_renamed',
        `Dispositivo renomeado de ${oldName} para ${device.name}`,
        { deviceId, oldName, newName: device.name }
      );
    } else if (action === 'delete') {
      trustedDevices = trustedDevices.filter(d => d.deviceId !== deviceId);
      addPairingAudit(
        'token_revoked',
        `Acesso revogado/excluído para: ${device.name}`,
        { deviceId, name: device.name }
      );
    }
    saveTrustedDevices();

    const statusEvent = JSON.stringify({
      event: 'device_status_change',
      data: { deviceId, status: device.status, token: device.token }
    });
    for (const client of activeWsClients) {
      if (client.readyState === 1) {
        client.send(statusEvent);
      }
    }

    return { success: true, devices: trustedDevices };
  } else if (action === 'approve') {
    return { success: false, error: 'Dispositivo pendente não encontrado.' };
  }
  return { success: true, devices: trustedDevices };
});

ipcMain.handle('start-local-server', async (event, port) => {
  loadTrustedDevices();
  loadPairingAudit();

  if (localHttpServer) {
    try {
      localHttpServer.close();
    } catch (e) {}
    localHttpServer = null;
  }
  if (localWss) {
    try {
      localWss.close();
    } catch (e) {}
    localWss = null;
  }
  activeWsClients.clear();

  try {
    const express = require('express');
    const http = require('http');
    const { WebSocketServer } = require('ws');

    const app = express();
    app.use(express.json());

    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin && origin !== 'null') {
        try {
          const url = new URL(origin);
          const hostname = url.hostname;
          const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
          const isPrivateIP = /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
                              /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
                              /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname);
          const isCapacitor = url.protocol === 'capacitor:' || url.protocol === 'file:';

          if (isLocalhost || isPrivateIP || isCapacitor) {
            res.setHeader('Access-Control-Allow-Origin', origin);
          } else {
            res.setHeader('Access-Control-Allow-Origin', 'http://localhost');
          }
        } catch (err) {
          res.setHeader('Access-Control-Allow-Origin', 'http://localhost');
        }
      } else {
        // If empty, null origin, or direct local system request from desktop/mobile non-origin sources
        res.setHeader('Access-Control-Allow-Origin', '*');
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
      }
      next();
    });

    const requireToken = (req, res, next) => {
      const ipAddr = req.ip || '';
      const isLocal = ipAddr === '127.0.0.1' || ipAddr === '::1' || ipAddr === '::ffff:127.0.0.1' || ipAddr.includes('127.0.0.1') || ipAddr.includes('localhost');
      if (isLocal) {
        req.device = { deviceId: 'PC_PRINCIPAL', name: 'PC Central (Principal)', operator: 'Operador Principal', status: 'trusted' };
        next();
        return;
      }

      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        addPairingAudit(
          'unauthorized_attempt',
          `Bloqueada requisição sem token Bearer de: ${req.ip || 'IP Desconhecido'}`,
          { ip: req.ip, path: req.path }
        );
        return res.status(401).json({ success: false, error: 'Acesso não autorizado: Token de pareamento ausente.' });
      }
      const token = authHeader.split(' ')[1];
      const device = trustedDevices.find(d => d.token === token && d.status === 'trusted');
      if (!device) {
        addPairingAudit(
          'unauthorized_attempt',
          `Bloqueada requisição com token inválido de: ${req.ip || 'IP Desconhecido'}`,
          { ip: req.ip, path: req.path, attemptedToken: token.substring(0, 8) + '...' }
        );
        return res.status(403).json({ success: false, error: 'Acesso Proibido: Token de pareamento inválido ou revogado.' });
      }
      
      device.lastAccessed = Date.now();
      saveTrustedDevices();
      req.device = device;
      next();
    };

    app.get('/api/health', (req, res) => {
      res.json({ status: 'ok', message: 'Servidor Local Real Ativo - Lucasfe ERP Core' });
    });

    app.get('/api/status', requireToken, (req, res) => {
      res.json({
        success: true,
        status: 'online',
        uptime: process.uptime(),
        connections: activeWsClients.size,
        port: port || 3100,
        env: 'electron-hybrid'
      });
    });

    app.post('/api/pairing/request', async (req, res) => {
      const { deviceId, name, type, operator, pin } = req.body;
      if (!deviceId || !name || !type) {
        return res.status(400).json({ success: false, error: 'Parâmetros deviceId, name e type são obrigatórios.' });
      }

      const clientKey = deviceId || req.ip || 'unknown';
      const now = Date.now();

      if (pairingBruteForceTracker[clientKey]) {
        const lock = pairingBruteForceTracker[clientKey];
        if (lock.attempts >= 5 && now < lock.lockUntil) {
          const timeLeftSec = Math.ceil((lock.lockUntil - now) / 1000);
          addPairingAudit(
            'unauthorized_attempt',
            `Bloqueada tentativa de pareamento por excesso de erros para: ${name || 'Dispositivo'}`,
            { deviceId, ip: req.ip, timeLeftSec }
          );
          return res.status(429).json({ 
            success: false, 
            error: `Muitas tentativas de PIN incorretas. Dispositivo bloqueado temporariamente por mais ${timeLeftSec} segundos.` 
          });
        }
      }

      if (!currentPairingPin || Date.now() > currentPairingPinExpiresAt) {
        if (!pairingBruteForceTracker[clientKey]) {
          pairingBruteForceTracker[clientKey] = { attempts: 0, lockUntil: 0 };
        }
        pairingBruteForceTracker[clientKey].attempts += 1;
        if (pairingBruteForceTracker[clientKey].attempts >= 5) {
          pairingBruteForceTracker[clientKey].lockUntil = Date.now() + 5 * 1000 * 60; // 5 mins
        }

        addPairingAudit(
          'unauthorized_attempt',
          `Falha de pareamento: PIN expirado ou inativo tentado por ${name}`,
          { deviceId, name, type, attemptedPin: pin }
        );
        await new Promise(resolve => setTimeout(resolve, 1500));
        return res.json({ success: false, error: 'PIN de pareamento expirou ou não está ativo no PC Principal.' });
      }

      if (pin !== currentPairingPin) {
        if (!pairingBruteForceTracker[clientKey]) {
          pairingBruteForceTracker[clientKey] = { attempts: 0, lockUntil: 0 };
        }
        pairingBruteForceTracker[clientKey].attempts += 1;
        if (pairingBruteForceTracker[clientKey].attempts >= 5) {
          pairingBruteForceTracker[clientKey].lockUntil = Date.now() + 5 * 1000 * 60; // 5 mins
        }

        addPairingAudit(
          'unauthorized_attempt',
          `Falha de pareamento: PIN incorreto digitado por ${name}`,
          { deviceId, name, type, attemptedPin: pin }
        );
        await new Promise(resolve => setTimeout(resolve, 1500));
        return res.json({ success: false, error: 'PIN de pareamento não confere.' });
      }

      if (pairingBruteForceTracker[clientKey]) {
        delete pairingBruteForceTracker[clientKey];
      }

      let device = trustedDevices.find(d => d.deviceId === deviceId);
      if (device) {
        if (device.status === 'blocked') {
          return res.json({ success: false, status: 'blocked', error: 'Dispositivo bloqueado pelo administrador.' });
        }
        if (device.status === 'trusted') {
          device.lastAccessed = Date.now();
          saveTrustedDevices();
          return res.json({ success: true, status: 'trusted', token: device.token });
        }
        
        device.name = name;
        device.type = type;
        device.operator = operator || device.operator;
        device.status = 'pending';
      } else {
        device = {
          deviceId,
          name,
          type,
          token: '',
          createdAt: Date.now(),
          lastAccessed: Date.now(),
          status: 'pending',
          operator
        };
        trustedDevices.push(device);
      }

      saveTrustedDevices();
      addPairingAudit(
        'pairing_request',
        `Nova solicitação recebida de ${name} (${type})`,
        { deviceId, name, type, operator }
      );

      if (mainWindow) {
        mainWindow.webContents.send('new-pairing-request', device);
      }

      const alertMsg = JSON.stringify({
        event: 'pairing_pending_alert',
        data: device
      });
      for (const client of activeWsClients) {
        if (client.readyState === 1) {
          client.send(alertMsg);
        }
      }

      return res.json({ success: true, status: 'pending', message: 'Pareamento registrado. Aguardando aprovação administrativa no PC.' });
    });

    app.get('/api/pairing/check-status', (req, res) => {
      const { deviceId } = req.query;
      if (!deviceId) {
        return res.status(400).json({ success: false, error: 'deviceId é obrigatório.' });
      }

      const device = trustedDevices.find(d => d.deviceId === deviceId);
      if (!device) {
        return res.json({ success: false, status: 'not_found', error: 'Dispositivo não encontrado.' });
      }

      if (device.status === 'trusted') {
        device.lastAccessed = Date.now();
        saveTrustedDevices();
        return res.json({ 
          success: true, 
          status: 'trusted', 
          token: device.token 
        });
      } else if (device.status === 'blocked') {
        return res.json({ success: true, status: 'blocked', error: 'Acesso recusado ou bloqueado no PC Principal.' });
      }

      return res.json({ success: true, status: 'pending' });
    });

    app.post('/api/broadcast', requireToken, (req, res) => {
      const payload = req.body;
      const messagePacket = JSON.stringify({
        event: payload.event || 'broadcast_event',
        data: payload.data || payload,
        sender: req.device ? req.device.name : 'PC Principal',
        timestamp: new Date().toISOString()
      });
      let notified = 0;
      for (const client of activeWsClients) {
        if (client.readyState === 1 && client.isAuthorized) {
          client.send(messagePacket);
          notified++;
        }
      }
      res.json({ success: true, clientsNotified: notified });
    });

    app.get('/api/sync/pull', requireToken, (req, res) => {
      loadSyncedERPCollections();
      const lastSyncAt = parseInt(req.query.lastSyncAt || '0', 10);
      const changes = {};
      
      for (const [entity, records] of Object.entries(syncedERPCollections)) {
        if (Array.isArray(records)) {
          const filtered = records.filter(r => r && typeof r === 'object' && r.lastUpdated > lastSyncAt);
          if (filtered.length > 0) {
            changes[entity] = filtered;
          }
        }
      }
      
      res.json({
        success: true,
        changes,
        serverTime: Date.now()
      });
    });

    app.post('/api/sync/push', requireToken, (req, res) => {
      loadSyncedERPCollections();
      const { mutations } = req.body;
      if (!Array.isArray(mutations)) {
        return res.status(400).json({ success: false, error: 'Parâmetro mutations deve ser uma lista.' });
      }
      
      const appliedMutations = [];
      const conflictLogs = [];
      
      for (const mutation of mutations) {
        const { entity, recordId, operation, data } = mutation;
        if (!entity || !recordId || !operation) continue;
        
        if (!syncedERPCollections[entity]) {
          syncedERPCollections[entity] = [];
        }
        
        const records = syncedERPCollections[entity];
        const existingIndex = records.findIndex(r => r && r.id === recordId);
        
        if (operation === 'u') {
          if (!data || typeof data !== 'object') continue;
          
          data.lastUpdated = data.lastUpdated || Date.now();
          data.deviceId = data.deviceId || (req.device ? req.device.deviceId : 'PC_PRINCIPAL');
          data.updatedBy = data.updatedBy || (req.device ? req.device.operator : 'Operador');
          data.syncVersion = (data.syncVersion || 0) + 1;
          
          if (existingIndex !== -1) {
            const existingItem = records[existingIndex];
            if (data.lastUpdated > (existingItem.lastUpdated || 0)) {
              records[existingIndex] = data;
              appliedMutations.push(mutation);
            } else if (data.lastUpdated < (existingItem.lastUpdated || 0)) {
              conflictLogs.push({
                entity,
                id: recordId,
                incomingDevice: data.deviceId,
                incomingUpdated: data.lastUpdated,
                existingDevice: existingItem.deviceId || 'PC_PRINCIPAL',
                existingUpdated: existingItem.lastUpdated || 0,
                operator: data.updatedBy
              });
            } else {
              records[existingIndex] = { ...existingItem, ...data };
              appliedMutations.push(mutation);
            }
          } else {
            records.push(data);
            appliedMutations.push(mutation);
          }
        } else if (operation === 'd') {
          if (existingIndex !== -1) {
            records.splice(existingIndex, 1);
            appliedMutations.push(mutation);
          }
        }
      }
      
      if (appliedMutations.length > 0) {
        saveSyncedERPCollections();
        
        if (mainWindow) {
          mainWindow.webContents.send('sync-incoming-mutations', appliedMutations);
        }
        
        const broadcastMsg = JSON.stringify({
          event: 'sync_mutations_received',
          data: { mutations: appliedMutations },
          sender: req.device ? req.device.name : 'Servidor',
          timestamp: Date.now()
        });
        
        for (const tClient of activeWsClients) {
          if (tClient.readyState === 1 && tClient.isAuthorized) {
            tClient.send(broadcastMsg);
          }
        }
      }
      
      for (const conf of conflictLogs) {
        addPairingAudit(
          'unauthorized_attempt',
          `Conflito LWW em ${conf.entity}: ID ${conf.id} (Mantido ${conf.existingDevice}, recusado ${conf.incomingDevice})`,
          conf
        );
      }
      
      res.json({
        success: true,
        appliedCount: appliedMutations.length,
        conflictsResolved: conflictLogs.length,
        serverTime: Date.now()
      });
    });

    localHttpServer = http.createServer(app);

    localWss = new WebSocketServer({ server: localHttpServer });
    localWss.on('connection', (ws, req) => {
      console.log('[Main/WS] Real network device connected:', req.socket.remoteAddress);
      
      const isLoopback = req.socket.remoteAddress === '127.0.0.1' || req.socket.remoteAddress === '::1' || req.socket.remoteAddress === '::ffff:127.0.0.1';
      ws.isAuthorized = isLoopback;
      ws.deviceName = isLoopback ? 'PC Matriz (Local)' : 'Nova Conexão';
      
      activeWsClients.add(ws);

      ws.send(JSON.stringify({
        event: 'system_welcome',
        message: 'Conectado. Autenticação pendente pelo handshake.',
        timestamp: new Date().toISOString()
      }));

      ws.on('message', (message) => {
        const rawContent = message.toString();
        try {
          const parsed = JSON.parse(rawContent);

          if (parsed.event === 'client_handshake') {
            const { deviceId, token } = parsed.data || {};
            const device = trustedDevices.find(d => d.deviceId === deviceId && d.token === token && d.status === 'trusted');
            if (device) {
              ws.isAuthorized = true;
              ws.deviceId = deviceId;
              ws.deviceName = device.name;
              device.lastAccessed = Date.now();
              saveTrustedDevices();
              ws.send(JSON.stringify({
                event: 'handshake_response',
                data: { success: true, message: 'Autenticado com sucesso!' }
              }));
              return;
            } else {
              addPairingAudit(
                'unauthorized_attempt',
                `Acesso WebSocket rejeitado para deviceId: ${deviceId}`,
                { deviceId, ip: req.socket.remoteAddress }
              );
              ws.send(JSON.stringify({
                event: 'handshake_response',
                data: { success: false, error: 'Acesso Proibido: Token inválido.' }
              }));
              ws.close();
              return;
            }
          }

          if (!ws.isAuthorized) {
            ws.send(JSON.stringify({
              event: 'unauthorized',
              error: 'Conexão não autorizada. Handshake requerido.'
            }));
            ws.close();
            return;
          }

          const outbound = JSON.stringify({
            event: parsed.event || 'broadcast_event',
            data: parsed.data || parsed,
            sender: ws.deviceName,
            timestamp: new Date().toISOString()
          });

          for (const client of activeWsClients) {
            if (client.readyState === 1 && client.isAuthorized) {
              client.send(outbound);
            }
          }
        } catch (e) {
          if (!ws.isAuthorized) {
            ws.close();
            return;
          }
          const outboundRaw = JSON.stringify({
            event: 'raw_broadcast',
            data: rawContent,
            sender: ws.deviceName,
            timestamp: new Date().toISOString()
          });
          for (const client of activeWsClients) {
            if (client.readyState === 1 && client.isAuthorized) {
              client.send(outboundRaw);
            }
          }
        }
      });

      ws.on('close', () => {
        activeWsClients.delete(ws);
      });

      ws.on('error', (err) => {
        activeWsClients.delete(ws);
      });
    });

    const getIP = () => {
      const os = require('os');
      const interfaces = os.networkInterfaces();
      for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
          if (iface.family === 'IPv4' && !iface.internal) {
            return iface.address;
          }
        }
      }
      return '127.0.0.1';
    };

    const resolvedIP = getIP();

    return new Promise((resolve) => {
      localHttpServer.listen(port || 3100, '0.0.0.0', () => {
        console.log(`[Main/Server] Electron Express Server listening on http://0.0.0.0:${port || 3100}`);
        resolve({
          success: true,
          port: port || 3100,
          ip: resolvedIP
        });
      });

      localHttpServer.on('error', (err) => {
        resolve({
          success: false,
          error: `Erro ao iniciar servidor na porta ${port || 3100}: ${err.message}`
        });
      });
    });

  } catch (error) {
    return { success: false, error: error.message };
  }
});

const nfcService = {
  lastReadUid: '',
  lastReadTime: 0,
  isListening: false,

  initialize() {
    this.isListening = true;
    console.log('[Main/NFC] nfcService inicializado.');

    try {
      const NFC_PKG_NAME = 'nfc-pcsc';
      if (require.resolve && require.resolve(NFC_PKG_NAME)) {
        const { NFC } = require(NFC_PKG_NAME);
        const nfc = new NFC();
        nfc.on('reader', reader => {
          reader.on('card', card => {
            const rawUid = card.uid || '';
            const normalized = rawUid.toUpperCase();
            nfcService.sendNFCEvent(normalized);
          });
        });
      }
    } catch (_) {}
  },

  sendNFCEvent(uid) {
    if (!uid) return;
    const now = Date.now();
    const cleanUid = uid.trim().replace(/[:\s-]/g, '').toUpperCase();

    if (cleanUid === this.lastReadUid && (now - this.lastReadTime < 2000)) {
      return;
    }

    this.lastReadUid = cleanUid;
    this.lastReadTime = now;

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('nfc-tag-read', cleanUid);
    }
  }
};

ipcMain.handle('simulate-nfc-scan', (event, uid) => {
  nfcService.sendNFCEvent(uid);
  return { success: true, uid: uid };
});

ipcMain.handle('get-system-printers', async () => {
  try {
    const win = mainWindow || BrowserWindow.getAllWindows()[0];
    if (win && win.webContents) {
      if (typeof win.webContents.getPrintersAsync === 'function') {
        const printers = await win.webContents.getPrintersAsync();
        return { success: true, printers };
      } else if (typeof win.webContents.getPrinters === 'function') {
        const printers = win.webContents.getPrinters();
        return { success: true, printers };
      }
    }
    return { success: false, error: 'No active window found to query printers or webContents API unavailable.' };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('list-printers', async () => {
  try {
    const win = mainWindow || BrowserWindow.getAllWindows()[0];
    if (win && win.webContents) {
      if (typeof win.webContents.getPrintersAsync === 'function') {
        const printers = await win.webContents.getPrintersAsync();
        return { success: true, printers };
      } else if (typeof win.webContents.getPrinters === 'function') {
        const printers = win.webContents.getPrinters();
        return { success: true, printers };
      }
    }
    return { success: false, error: 'No active window found to query printers or webContents API unavailable.' };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('get-printer-media-options', async (event, printerName) => {
  console.log(`[PRINTER-MEDIA] Querying media sizes for printer "${printerName}"`);
  if (!printerName) {
    return { success: false, error: 'Name of the printer is required.' };
  }

  try {
    const { exec } = require('child_process');
    const { promisify } = require('util');
    const execAsync = promisify(exec);

    if (process.platform === 'win32') {
      const command = `powershell -NoProfile -Command "Add-Type -AssemblyName System.Drawing; $ps = New-Object System.Drawing.Printing.PrinterSettings; $ps.PrinterName = '${printerName.replace(/'/g, "''")}'; $ps.PaperSizes | Select-Object -ExpandProperty PaperName"`;
      try {
        const { stdout } = await execAsync(command, { timeout: 3000 });
        if (stdout && stdout.trim()) {
          const sizes = stdout
            .split(/[\r\n]+/)
            .map(line => line.trim())
            .filter(line => line.length > 0);
          console.log(`[PRINTER-MEDIA] Windows PowerShell returned sizes:`, sizes);
          return { success: true, mediaOptions: sizes };
        }
      } catch (cmdErr) {
        console.warn(`[PRINTER-MEDIA] Windows PowerShell command failed:`, cmdErr.message);
        // Fallback to Get-PrintConfiguration if PrinterSettings failed
        const fallbackCommand = `powershell -NoProfile -Command "(Get-PrintConfiguration -PrinterName '${printerName.replace(/'/g, "''")}').PaperSize"`;
        try {
          const { stdout } = await execAsync(fallbackCommand, { timeout: 2000 });
          if (stdout && stdout.trim()) {
            const sizes = stdout
              .split(/[\r\n]+/)
              .map(line => line.trim())
              .filter(line => line.length > 0);
            return { success: true, mediaOptions: sizes };
          }
        } catch (fallErr) {
          console.warn(`[PRINTER-MEDIA] Fallback powershell failed:`, fallErr.message);
        }
      }
    } else if (process.platform === 'darwin' || process.platform === 'linux') {
      const command = `lpoptions -p "${printerName.replace(/"/g, '\\"')}" -l`;
      try {
        const { stdout } = await execAsync(command, { timeout: 3000 });
        if (stdout) {
          const lines = stdout.split(/[\r\n]+/);
          const pageSizeLine = lines.find(line => line.toLowerCase().includes('pagesize') || line.toLowerCase().includes('media size'));
          if (pageSizeLine) {
            const parts = pageSizeLine.split(':');
            if (parts.length > 1) {
              const sizes = parts[1]
                .trim()
                .split(/\s+/)
                .map(s => s.replace(/^\*/, ''))
                .filter(s => s.length > 0);
              console.log(`[PRINTER-MEDIA] Unix lpoptions returned sizes:`, sizes);
              return { success: true, mediaOptions: sizes };
            }
          }
        }
      } catch (cmdErr) {
        console.warn(`[PRINTER-MEDIA] CUPS lpoptions command failed:`, cmdErr.message);
      }
    }

    return { success: true, mediaOptions: [] };
  } catch (err) {
    console.error(`[PRINTER-MEDIA] Exception in get-printer-media-options handler:`, err);
    return { success: false, error: err.message, mediaOptions: [] };
  }
});

ipcMain.handle('print-pdf', async (event, options) => {
  const { printerName, driverPaperName, orientation, marginMm, scale, pdfBase64, html, paperWidthMm, paperHeightMm } = options;
  const isHtml = typeof html === 'string' && html.trim().length > 0;
  console.log(`[PRINT-PDF] Silent print request to printer "${printerName}". Paper Name: "${driverPaperName}". Format: ${isHtml ? 'HTML' : 'PDF'}`);
  
  let tempFilePath = '';
  try {
    if (isHtml) {
      tempFilePath = path.join(app.getPath('temp'), `print_temp_${Date.now()}_${Math.floor(Math.random() * 1000)}.html`);
      fs.writeFileSync(tempFilePath, html, 'utf8');
    } else {
      tempFilePath = path.join(app.getPath('temp'), `print_temp_${Date.now()}_${Math.floor(Math.random() * 1000)}.pdf`);
      const buffer = Buffer.from(pdfBase64.replace(/^data:application\/pdf;base64,/, ''), 'base64');
      fs.writeFileSync(tempFilePath, buffer);
    }
    
    return new Promise((resolve) => {
      const printWin = new BrowserWindow({
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          plugins: !isHtml // Only enable plugins if loading a PDF
        }
      });
      
      if (isHtml) {
        printWin.loadFile(tempFilePath);
      } else {
        printWin.loadURL(`file://${tempFilePath}`);
      }
      
      printWin.webContents.once('did-finish-load', async () => {
        // Wait briefly for rendering to complete (shorter for HTML, longer for PDF)
        await new Promise(r => setTimeout(r, isHtml ? 200 : 600));
        
        try {
          let safePageSize = undefined;
          const allowedStandard = ['A3', 'A4', 'A5', 'A6', 'Letter', 'Legal', 'Tabloid'];
          let standardMatch = undefined;

          if (typeof driverPaperName === 'string' && driverPaperName.trim().length > 0) {
            standardMatch = allowedStandard.find(s => s.toLowerCase() === driverPaperName.trim().toLowerCase());
          }

          if (standardMatch) {
            safePageSize = standardMatch;
          } else if (paperWidthMm) {
            const widthMicrons = Math.round(paperWidthMm * 1000);
            const rawHeight = (paperHeightMm === 'auto' || !paperHeightMm) ? 297 : paperHeightMm;
            const heightMicrons = Math.round(Number(rawHeight) * 1000);
            safePageSize = {
              width: widthMicrons,
              height: heightMicrons
            };
          } else if (typeof driverPaperName === 'string' && driverPaperName.trim().length > 0) {
            // Fallback: Parse the driverPaperName string dynamically inside main.cjs if paperWidthMm is somehow missing
            const normalized = driverPaperName.toLowerCase().replace(/\s+/g, '');
            let parsedWidth = 80;
            let parsedHeight = 297;
            
            if (normalized.includes('80mm') || normalized.includes('bobina80') || normalized.includes('roll80')) {
              parsedWidth = 80;
              parsedHeight = 200;
            } else if (normalized.includes('58mm') || normalized.includes('bobina58') || normalized.includes('roll58')) {
              parsedWidth = 58;
              parsedHeight = 200;
            } else if (normalized.includes('10x15') || normalized.includes('4x6') || normalized.includes('100x150')) {
              parsedWidth = 101.6;
              parsedHeight = 152.4;
            } else {
              const cleanStr = normalized.replace(/,/g, '.');
              const decimalRegex = /(\d+(?:\.\d+)?)\s*(?:mm|cm)?\s*(?:[x*_]|by)\s*(\d+(?:\.\d+)?)\s*(?:mm|cm)?/i;
              const match = decimalRegex.exec(cleanStr);
              if (match) {
                parsedWidth = parseFloat(match[1]);
                parsedHeight = parseFloat(match[2]);
                const isCm = cleanStr.includes('cm') || (!cleanStr.includes('mm') && parsedWidth < 30 && parsedHeight < 30);
                if (isCm) {
                  parsedWidth = parsedWidth * 10;
                  parsedHeight = parsedHeight * 10;
                }
              }
            }
            safePageSize = {
              width: Math.round(parsedWidth * 1000),
              height: Math.round(parsedHeight * 1000)
            };
          } else {
            safePageSize = 'A4';
          }
 
          printWin.webContents.print({
            silent: true,
            deviceName: printerName,
            printBackground: true,
            margins: { marginType: 'none' }, // modern API: explicit 0 margins
            marginsType: 1, // none (compatibility mode)
            landscape: orientation === 'landscape',
            pageSize: safePageSize
          }, (success, failureReason) => {
            printWin.destroy();
            try { if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath); } catch (_) {}
            
            if (success) {
              resolve({ success: true });
            } else {
              const errMsg = `Falha na impressora física: ${failureReason || 'Cancelado ou indisponível.'}`;
              addPhysicalPrintError(
                printerName,
                options.documentName,
                typeof safePageSize === 'string' ? safePageSize : (options.paperWidthMm ? `${options.paperWidthMm}mm` : 'A4'),
                options.jobId,
                failureReason || 'PRINT_FAILED',
                errMsg,
                JSON.stringify({ options, failureReason })
              );
              resolve({ success: false, error: errMsg });
            }
          });
        } catch (err) {
          printWin.destroy();
          try { if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath); } catch (_) {}
          addPhysicalPrintError(
            printerName,
            options.documentName,
            options.paperWidthMm ? `${options.paperWidthMm}mm` : 'A4',
            options.jobId,
            'PRINT_EXCEPTION',
            err.message,
            err.stack || String(err)
          );
          resolve({ success: false, error: err.message });
        }
      });
      
      printWin.webContents.once('did-fail-load', (errCode, errDesc) => {
        printWin.destroy();
        try { if (fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath); } catch (_) {}
        const errorText = `Erro ao renderizar arquivo de impressão: ${errDesc}`;
        addPhysicalPrintError(
          printerName,
          options.documentName,
          options.paperWidthMm ? `${options.paperWidthMm}mm` : 'A4',
          options.jobId,
          String(errCode) || 'LOAD_FAILED',
          errorText,
          errDesc
        );
        resolve({ success: false, error: errorText });
      });
    });
  } catch (err) {
    console.error('[PRINT-PDF] Exception in print-pdf handler:', err);
    try { if (tempFilePath && fs.existsSync(tempFilePath)) fs.unlinkSync(tempFilePath); } catch (_) {}
    addPhysicalPrintError(
      printerName,
      options.documentName,
      options.paperWidthMm ? `${options.paperWidthMm}mm` : 'A4',
      options.jobId,
      'RUNTIME_EXCEPTION',
      err.message,
      err.stack || String(err)
    );
    return { success: false, error: err.message };
  }
});

ipcMain.handle('generate-pdf-from-html', async (event, { html, paperSize, orientation, paperWidthMm, paperHeightMm }) => {
  console.log(`[GEN-PDF] Generating PDF from html with webContents.printToPDF. Size: "${paperSize}", Orientation: "${orientation}", Width: ${paperWidthMm}, Height: ${paperHeightMm}`);
  let tempHtmlPath = '';
  try {
    tempHtmlPath = path.join(app.getPath('temp'), `pdf_gen_temp_${Date.now()}_${Math.floor(Math.random() * 1000)}.html`);
    fs.writeFileSync(tempHtmlPath, html, 'utf8');
    
    return new Promise((resolve) => {
      const pdfWin = new BrowserWindow({
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true
        }
      });
      
      pdfWin.loadFile(tempHtmlPath);
      
      pdfWin.webContents.once('did-finish-load', async () => {
        await new Promise(r => setTimeout(r, 400));
        
        try {
          const options = {
            printBackground: true,
            marginsType: 1, // none (uses @page in HTML)
            landscape: orientation === 'landscape',
            preferCSSPageSize: true
          };
          
          const allowedStandard = ['A3', 'A4', 'A5', 'A6', 'Letter', 'Legal', 'Tabloid'];
          if (typeof paperSize === 'string' && allowedStandard.includes(paperSize)) {
            options.pageSize = paperSize;
          } else if (typeof paperSize === 'string' && allowedStandard.some(s => s.toLowerCase() === paperSize.toLowerCase())) {
            options.pageSize = allowedStandard.find(s => s.toLowerCase() === paperSize.toLowerCase());
          } else {
            // For custom sizes (e.g. Bobina 80mm, custom labels like 10x15cm),
            // we omit options.pageSize and let preferCSSPageSize: true fetch the exact dimensions 
            // from `@page { size: W H; }` in CSS, which is stable and crash-free in Electron.
          }
          
          const pdfBuffer = await pdfWin.webContents.printToPDF(options);
          pdfWin.destroy();
          try { if (fs.existsSync(tempHtmlPath)) fs.unlinkSync(tempHtmlPath); } catch (_) {}
          
          resolve({ success: true, pdfBase64: pdfBuffer.toString('base64') });
        } catch (err) {
          pdfWin.destroy();
          try { if (fs.existsSync(tempHtmlPath)) fs.unlinkSync(tempHtmlPath); } catch (_) {}
          resolve({ success: false, error: err.message });
        }
      });
      
      pdfWin.webContents.once('did-fail-load', (errCode, errDesc) => {
        pdfWin.destroy();
        try { if (fs.existsSync(tempHtmlPath)) fs.unlinkSync(tempHtmlPath); } catch (_) {}
        resolve({ success: false, error: `Erro ao carregar HTML: ${errDesc}` });
      });
    });
  } catch (err) {
    console.error('[GEN-PDF] Exception in generate-pdf-from-html handler:', err);
    try { if (tempHtmlPath && fs.existsSync(tempHtmlPath)) fs.unlinkSync(tempHtmlPath); } catch (_) {}
    return { success: false, error: err.message };
  }
});

ipcMain.handle('save-pdf-dialog', async (event, { pdfBase64, defaultFilename }) => {
  try {
    const { filePath } = await dialog.showSaveDialog({
      title: 'Salvar Documento PDF',
      defaultPath: defaultFilename || 'documento.pdf',
      filters: [
        { name: 'Documentos PDF (*.pdf)', extensions: ['pdf'] }
      ]
    });
    
    if (filePath) {
      const buffer = Buffer.from(pdfBase64.replace(/^data:application\/pdf;base64,/, ''), 'base64');
      fs.writeFileSync(filePath, buffer);
      return { success: true, filePath };
    }
    return { success: false, error: 'Usuário cancelou o salvamento.' };
  } catch (err) {
    console.error('[SAVE-PDF-DIALOG] Exception in save-pdf-dialog:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('get-desktop-environment', () => {
  return {
    isElectron: true,
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.versions.node,
    chromeVersion: process.versions.chrome,
    electronVersion: process.versions.electron,
    osRelease: os.release(),
    osType: os.type()
  };
});

ipcMain.handle('open-kiosk-window', async () => {
  if (kioskWindow && !kioskWindow.isDestroyed()) {
    kioskWindow.focus();
    return { success: true, alreadyOpen: true };
  }

  kioskWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    frame: false,
    autoHideMenuBar: true,
    resizable: true,
    minimizable: false,
    maximizable: true,
    closable: false,
    movable: true,
    backgroundColor: '#070707',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs')
    },
    title: "Terminal Autoatendimento",
    show: false
  });

  kioskWindow.setMenu(null);

  kioskWindow.webContents.on('devtools-opened', () => {
    if (!isDev) {
      kioskWindow.webContents.closeDevTools();
    }
  });

  kioskWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://')) {
      e.preventDefault();
    }
  });

  if (isDev) {
    kioskWindow.loadURL('http://localhost:3000/#/pdv-totem/kiosk');
  } else {
    kioskWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: '/pdv-totem/kiosk' });
  }

  kioskWindow.once('ready-to-show', () => {
    kioskWindow.show();
  });

  kioskWindow.on('closed', () => {
    kioskWindow = null;
  });

  return { success: true };
});

ipcMain.handle('close-kiosk-window', async () => {
  if (kioskWindow && !kioskWindow.isDestroyed()) {
    kioskWindow.destroy();
    kioskWindow = null;
    return { success: true };
  }
  return { success: false, error: 'Kiosk window is not open.' };
});

ipcMain.handle('reload-kiosk-window', async () => {
  if (kioskWindow && !kioskWindow.isDestroyed()) {
    kioskWindow.webContents.reload();
    return { success: true };
  }
  return { success: false, error: 'Kiosk window is not open.' };
});

ipcMain.handle('toggle-kiosk-fullscreen', async () => {
  if (kioskWindow && !kioskWindow.isDestroyed()) {
    const isCurrentlyKiosk = kioskWindow.isKiosk();
    const nextState = !isCurrentlyKiosk;
    kioskWindow.setKiosk(nextState);
    if (nextState) {
      kioskWindow.setFullScreen(true);
    } else {
      kioskWindow.setFullScreen(false);
    }
    return { success: true, isKiosk: nextState };
  }
  return { success: false, error: 'Kiosk window is not open.' };
});

ipcMain.handle('get-kiosk-status', async () => {
  const isOpen = kioskWindow !== null && !kioskWindow.isDestroyed();
  return {
    isOpen,
    isKiosk: isOpen ? kioskWindow.isKiosk() : false,
    isFullscreen: isOpen ? kioskWindow.isFullScreen() : false
  };
});

ipcMain.handle('open-totem-control-window', async () => {
  if (totemControlWindow && !totemControlWindow.isDestroyed()) {
    totemControlWindow.focus();
    return { success: true, alreadyOpen: true };
  }

  totemControlWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    frame: true,
    autoHideMenuBar: true,
    resizable: true,
    backgroundColor: '#070707',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs')
    },
    title: "Painel de Controle Assistido (Operador)"
  });

  totemControlWindow.setMenu(null);

  if (isDev) {
    totemControlWindow.loadURL('http://localhost:3000/#/pdv-totem/kiosk?control=true');
  } else {
    totemControlWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: '/pdv-totem/kiosk', query: { control: 'true' } });
  }

  totemControlWindow.on('closed', () => {
    totemControlWindow = null;
  });

  return { success: true };
});

ipcMain.handle('open-customer-display-window', async () => {
  if (customerDisplayWindow && !customerDisplayWindow.isDestroyed()) {
    customerDisplayWindow.focus();
    return { success: true, alreadyOpen: true };
  }

  customerDisplayWindow = new BrowserWindow({
    width: 1024,
    height: 768,
    frame: true,
    autoHideMenuBar: true,
    resizable: true,
    backgroundColor: '#070707',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs')
    },
    title: "Exibição do Cliente - Lukasfe ERP"
  });

  customerDisplayWindow.setMenu(null);

  if (isDev) {
    customerDisplayWindow.loadURL('http://localhost:3000/#/pdv/customer-display');
  } else {
    customerDisplayWindow.loadFile(path.join(__dirname, '../dist/index.html'), { hash: '/pdv/customer-display' });
  }

  customerDisplayWindow.on('closed', () => {
    customerDisplayWindow = null;
  });

  return { success: true };
});

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'WebRTCPipeWireCapturer');
}

app.whenReady().then(() => {
  nfcService.initialize();
  if (session && session.defaultSession) {
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      if (['media', 'camera', 'video', 'microphone', 'audio', 'notifications'].includes(permission)) {
        callback(true);
        return;
      }
      callback(false);
    });

    session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
      if (['media', 'camera', 'video', 'microphone', 'audio'].includes(permission)) {
        return true;
      }
      return false;
    });

    session.defaultSession.setDevicePermissionHandler((details) => {
      if (['camera', 'media', 'microphone', 'video', 'audio'].includes(details.deviceType)) {
        return true;
      }
      return false;
    });
  }

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
