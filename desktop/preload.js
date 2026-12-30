'use strict';
// همان رابطی که اپ اندروید (Capacitor) دارد، اینجا با Electron پیاده می‌شود تا کد برنامه یکی بماند
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('Capacitor', {
  getPlatform: () => 'electron-windows',
  Plugins: {
    CrmHttp: { request: o => ipcRenderer.invoke('crm', o) },
    LocalNotifications: {
      requestPermissions: async () => ({ display: 'granted' }),
      schedule: o => ipcRenderer.invoke('notif-schedule', o),
      cancel: o => ipcRenderer.invoke('notif-cancel', o)
    }
  }
});
