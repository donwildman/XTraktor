import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("api", {
  initial: () => ipcRenderer.invoke("initial"),
  openNml: () => ipcRenderer.invoke("open-nml"),
  setVolume: (volume: string) => ipcRenderer.invoke("set-volume", volume),
  listDrives: () => ipcRenderer.invoke("list-drives"),
  pickFolder: () => ipcRenderer.invoke("pick-folder"),
  export: (names: string[], usbRoot: string) => ipcRenderer.invoke("export", names, usbRoot),
  onProgress: (fn: (done: number, total: number, label: string) => void) => ipcRenderer.on("progress", (_e, d, t, l) => fn(d, t, l)),
});
