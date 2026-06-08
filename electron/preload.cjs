const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  isTestEnvironment: ipcRenderer.sendSync('get-env-mode') === 'teste',
  checkFileExists: (filePath) => ipcRenderer.invoke('check-file-exists', filePath),
  clearDebugDumps: () => ipcRenderer.invoke('clear-debug-dumps'),
  getLocalIP: () => ipcRenderer.invoke('get-local-ip'),
  startLocalServer: (port) => ipcRenderer.invoke('start-local-server', port),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  getSystemPrinters: () => ipcRenderer.invoke('get-system-printers'),
  listPrinters: () => ipcRenderer.invoke('list-printers'),
  getPrinterMediaOptions: (printerName) => ipcRenderer.invoke('get-printer-media-options', printerName),
  printPdf: (options) => ipcRenderer.invoke('print-pdf', options),
  generatePdfFromHtml: (options) => ipcRenderer.invoke('generate-pdf-from-html', options),
  savePdfDialog: (options) => ipcRenderer.invoke('save-pdf-dialog', options),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  restartApp: () => ipcRenderer.invoke('restart-app'),
  generatePairingPin: () => ipcRenderer.invoke('generate-pairing-pin'),
  getPairingPin: () => ipcRenderer.invoke('get-pairing-pin'),
  getLocalDevices: () => ipcRenderer.invoke('get-local-devices'),
  setDeviceStatus: (deviceId, action, token, name) => ipcRenderer.invoke('set-device-status', { deviceId, action, token, name }),
  getPairingAuditLogs: () => ipcRenderer.invoke('get-pairing-audit-logs'),
  clearPairingAuditLogs: () => ipcRenderer.invoke('clear-pairing-audit-logs'),
  onNewPairingRequest: (callback) => {
    ipcRenderer.on('new-pairing-request', (_, data) => callback(data));
  },
  onNewPairingAudit: (callback) => {
    ipcRenderer.on('new-pairing-audit', (_, data) => callback(data));
  },
  onSyncIncomingMutations: (callback) => {
    ipcRenderer.on('sync-incoming-mutations', (_, data) => callback(data));
  },
  onUpdateStatus: (callback) => {
    ipcRenderer.on('update-status', (_, data) => callback(data));
  },
  onUpdateProgress: (callback) => {
    ipcRenderer.on('update-progress', (_, data) => callback(data));
  },
  onNfcTagRead: (callback) => {
    ipcRenderer.on('nfc-tag-read', (_, uid) => callback(uid));
  },
  simulateNFCScan: (uid) => ipcRenderer.invoke('simulate-nfc-scan', uid),
  openKioskWindow: () => ipcRenderer.invoke('open-kiosk-window'),
  closeKioskWindow: () => ipcRenderer.invoke('close-kiosk-window'),
  reloadKioskWindow: () => ipcRenderer.invoke('reload-kiosk-window'),
  toggleKioskFullscreen: () => ipcRenderer.invoke('toggle-kiosk-fullscreen'),
  getKioskStatus: () => ipcRenderer.invoke('get-kiosk-status'),
  openTotemControlWindow: () => ipcRenderer.invoke('open-totem-control-window'),
  openCustomerDisplayWindow: () => ipcRenderer.invoke('open-customer-display-window'),
  getPhysicalPrintErrors: () => ipcRenderer.invoke('get-physical-print-errors'),
  clearPhysicalPrintErrors: () => ipcRenderer.invoke('clear-physical-print-errors')
});

window.addEventListener('DOMContentLoaded', () => {
  const replaceText = (selector, text) => {
    const element = document.getElementById(selector)
    if (element) element.innerText = text
  }

  for (const type of ['chrome', 'node', 'electron']) {
    replaceText(`${type}-version`, process.versions[type])
  }
});
