import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { execFile } from "node:child_process";
import { readdirSync, readFileSync, realpathSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { parseNml, loadNml, type Playlist } from "./nml";
import { exportPlaylists, findConflicts, paths } from "./exporter";

// Apps started from Finder get a bare PATH, so add Homebrew's bin folders to find ffmpeg.
if (process.platform === "darwin") process.env.PATH = ["/opt/homebrew/bin", "/usr/local/bin", process.env.PATH].join(":");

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
  // No trailing separator: Traktor's own paths start with one ("E:\" + "/tunes" would double it).
  nml.volumeMap = { ...nml.volumeMap, [volume]: r.filePaths[0].replace(/[\\/]+$/, "") };
  nml.playlists = parseNml(nml.xml, nml.volumeMap);
  return summary();
});

type Drive = { path: string; label: string };

const size = (bytes: number) => {
  const units = ["B", "K", "M", "G", "T"];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
  return `${bytes.toFixed(i && bytes < 10 ? 1 : 0)}${units[i]}`;
};

/** Windows: removable drives (USB sticks, DriveType 2) first, then fixed drives other than the system drive. */
const listWindowsDrives = () =>
  new Promise<Drive[]>((resolve) =>
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,VolumeName,DriveType,Size,FileSystem | ConvertTo-Json -Compress"],
      { windowsHide: true },
      (err, out) => {
        if (err || !out.trim()) return resolve([]);
        const system = (process.env.SystemDrive ?? "C:").toUpperCase();
        const disks: any[] = [JSON.parse(out)].flat();
        resolve(
          disks
            .filter((d) => d.Size && (d.DriveType === 2 || (d.DriveType === 3 && d.DeviceID.toUpperCase() !== system)))
            .sort((a, b) => Number(b.DriveType === 2) - Number(a.DriveType === 2))
            .map((d) => ({ path: `${d.DeviceID}\\`, label: `${d.VolumeName || (d.DriveType === 2 ? "USB drive" : "Local disk")} (${size(d.Size)}, ${d.FileSystem ?? "?"})` })),
        );
      },
    ),
  );

/** macOS: every mounted volume in /Volumes except the boot disk. */
const listMacDrives = (): Drive[] =>
  readdirSync("/Volumes")
    .map((name) => join("/Volumes", name))
    .filter((p) => { try { return realpathSync(p) !== "/"; } catch { return false; } })
    .map((p) => {
      let total = "";
      try { const s = statfsSync(p); total = ` (${size(s.blocks * s.bsize)})`; } catch {}
      return { path: p, label: `${p.slice("/Volumes/".length)}${total}` };
    });

ipcMain.handle("list-drives", () =>
  process.platform === "win32" ? listWindowsDrives() : process.platform === "darwin" ? listMacDrives() : new Promise((resolve) =>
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
  // macOS writes a "._" AppleDouble file beside every file and folder it touches on a FAT stick; remove them.
  if (process.platform === "darwin") await new Promise((r) => execFile("dot_clean", ["-m", usbRoot], r));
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
    checkFfmpeg();
  }, 3000);
});
app.on("window-all-closed", () => app.quit());

/** ffmpeg decodes the audio for the waveforms. The Linux .deb depends on it; on Windows and macOS the user installs it. */
function checkFfmpeg() {
  execFile("ffmpeg", ["-version"], { windowsHide: true }, (err) => {
    if (!err) return;
    dialog
      .showMessageBox(win, {
        type: "warning",
        buttons: ["Open download page", "OK"],
        defaultId: 0,
        cancelId: 1,
        message: "ffmpeg was not found",
        detail: "XTraktor needs ffmpeg to analyse tracks for the decks. Install it, make sure it is on your PATH, then restart XTraktor.\n\nOn Windows: open a terminal and run  winget install ffmpeg\nOn macOS: open Terminal and run  brew install ffmpeg",
      })
      .then(({ response }) => response === 0 && shell.openExternal("https://ffmpeg.org/download.html"));
  });
}

