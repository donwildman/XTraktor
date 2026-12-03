import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseNml, loadNml, type Playlist } from "./nml";
import { exportPlaylists, findConflicts, paths } from "./exporter";

let win: BrowserWindow;
let nml: { file: string; xml: string; volumeMap: Record<string, string>; playlists: Playlist[] } | null = null;

const summary = () =>
  nml && {
    file: nml.file,
    volumeMap: nml.volumeMap,
    playlists: nml.playlists.map((p) => ({ name: p.name, folder: p.folder, tracks: p.tracks.length, missing: p.missing.length })),
  };

ipcMain.handle("open-nml", async () => {
  const r = await dialog.showOpenDialog(win, { title: "Open Traktor collection", filters: [{ name: "Traktor collection", extensions: ["nml", "xml"] }], properties: ["openFile"] });
  if (r.canceled) return null;
  return load(r.filePaths[0]);
});

function load(file: string) {
  nml = { file, xml: readFileSync(file, "utf8"), ...loadNml(file) };
  return summary();
}

// `playlist path/to/collection.nml` opens that collection at startup.
const argFile = process.argv.slice(1).find((a) => /\.(nml|xml)$/i.test(a));
ipcMain.handle("initial", () => (argFile ? load(argFile) : null));

ipcMain.handle("set-volume", async (_e, volume: string) => {
  if (!nml) return null;
  const r = await dialog.showOpenDialog(win, { title: `Where is Traktor's ${volume} on this machine?`, properties: ["openDirectory"] });
  if (r.canceled) return summary();
  nml.volumeMap = { ...nml.volumeMap, [volume]: r.filePaths[0] };
  nml.playlists = parseNml(nml.xml, nml.volumeMap);
  return summary();
});

ipcMain.handle("list-drives", () =>
  new Promise((resolve) =>
    execFile("lsblk", ["-J", "-o", "NAME,LABEL,MOUNTPOINT,RM,SIZE,FSTYPE"], (err, out) => {
      if (err) return resolve([]);
      const flat = (ds: any[]): any[] => ds.flatMap((d) => [d, ...flat(d.children ?? [])]);
      resolve(
        flat(JSON.parse(out).blockdevices)
          .filter((d) => d.mountpoint && (d.rm || d.mountpoint.startsWith("/media/")))
          .sort((a, b) => Number(b.rm) - Number(a.rm)) // removable drives first
          .map((d) => ({ path: d.mountpoint, label: `${d.label ?? d.name} (${d.size}, ${d.fstype})` })),
      );
    }),
  ),
);

ipcMain.handle("pick-folder", async () => {
  const r = await dialog.showOpenDialog(win, { title: "Choose the USB drive", properties: ["openDirectory"] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle("export", async (_e, names: string[], usbRoot: string) => {
  if (!nml) throw new Error("Open a collection first");
  let selected = nml.playlists.filter((p) => names.includes(p.name));
  const replace: string[] = [];
  for (const name of findConflicts(usbRoot, names)) {
    const { response } = await dialog.showMessageBox(win, {
      type: "question",
      buttons: ["Replace", "Skip this playlist"],
      defaultId: 1,
      cancelId: 1,
      message: `"${name}" already exists on the USB drive.`,
      detail: "Replace the playlist on the drive with this one? Its tracks stay on the drive either way.",
    });
    if (response === 0) replace.push(name);
    else selected = selected.filter((p) => p.name !== name);
  }
  if (!selected.length) return { playlists: 0, tracksAdded: 0, tracksReused: 0, filesCopied: 0, replaced: [], skipped: names };
  const report = await exportPlaylists(usbRoot, selected, replace, (done, total, label) => win.webContents.send("progress", done, total, label));
  return { ...report, skipped: names.filter((n) => !selected.some((p) => p.name === n)) };
});

app.whenReady().then(() => {
  const root = app.getAppPath(); // bundling hard-codes __dirname, so every path hangs off the app path
  // Packaged: the template ships as an extra resource, because electron-builder drops *.pdb files from the app folder.
  paths.template = app.isPackaged ? join(process.resourcesPath, "template") : join(root, "assets", "template");
  const icon = join(root, "assets", "icon.png");

  // Splash for 3 seconds; the main window loads hidden behind it so it opens ready.
  const splash = new BrowserWindow({ width: 560, height: 340, frame: false, resizable: false, center: true, alwaysOnTop: true, skipTaskbar: true, backgroundColor: "#0e1117", icon, title: "XTraktor" });
  splash.loadFile(join(root, "ui", "splash.html"), { query: { v: app.getVersion() } });

  win = new BrowserWindow({
    width: 1000,
    height: 760,
    show: false,
    title: "XTraktor",
    icon,
    backgroundColor: "#15171c",
    webPreferences: { preload: join(root, "dist", "preload.js"), contextIsolation: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(join(root, "ui", "index.html"));

  setTimeout(() => {
    win.show();
    splash.destroy();
  }, 3000);
});
app.on("window-all-closed", () => app.quit());

