import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('vortexcalc', {
  platform: process.platform
})

