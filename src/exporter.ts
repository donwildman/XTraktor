import { existsSync, mkdirSync, mkdtempSync, statSync, copyFileSync, cpSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { copyFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { OneLibrary, DeviceLibrary } from "rbox-js";
import type { Playlist, Track } from "./nml";
import { writeAnalysis } from "./anlz";

const DB_FILES = ["exportLibrary.db", "export.pdb", "exportExt.pdb"];
const PDB_FILES = ["export.pdb", "exportExt.pdb"];
// Empty Rekordbox-written databases for a fresh stick. The Electron main process repoints this at the app path,
// because bundling hard-codes __dirname to the source folder.
export const paths = { template: join(__dirname, "..", "assets", "template") };

export type Report = { playlists: number; tracksAdded: number; tracksReused: number; filesCopied: number; analysed: number; replaced: string[] };
export type Progress = (done: number, total: number, label: string) => void;

const dbDir = (usbRoot: string) => join(usbRoot, "PIONEER", "rekordbox");

// rbox's DeviceLibrary keeps its files open until the process exits (it has no close()), and save() renames a temp file
// over export.pdb. On a FAT32 stick under Windows that rename fails while the file is open, and the stick is left with
// no export.pdb. So the stick's .pdb pair is never opened by rbox: it is copied to a local folder, opened and saved
// there, and copied back. Leftover folders from earlier runs are cleared when they are no longer open.
const removeQuietly = (d: string) => { try { rmSync(d, { recursive: true, force: true }); } catch {} };
function localPdbCopy(dir: string): string {
  for (const d of readdirSync(tmpdir())) if (d.startsWith("xtraktor-")) removeQuietly(join(tmpdir(), d));
  const work = mkdtempSync(join(tmpdir(), "xtraktor-"));
  for (const f of PDB_FILES) if (existsSync(join(dir, f))) copyFileSync(join(dir, f), join(work, f));
  return work;
}

/** Names of the given playlists that already exist on the stick. */
export function findConflicts(usbRoot: string, names: string[]): string[] {
  const dir = dbDir(usbRoot);
  if (!existsSync(join(dir, "export.pdb"))) return [];
  const existing = new Set(new DeviceLibrary(localPdbCopy(dir)).getPlaylists().filter((p) => p.attribute === 0).map((p) => p.name));
  return names.filter((n) => existing.has(n));
}

// FAT-safe and truncated the way Rekordbox does it: base name ≤ 44 chars, folder ≤ 48.
const clip = (s: string, n: number) => [...s].slice(0, n).join("");
const fat = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "") || "_";
export function contentsPath(t: Track): string {
  const ext = extname(t.fileName);
  const base = fat(clip(t.fileName.slice(0, -ext.length || undefined), 44));
  return `/Contents/${fat(clip(t.artist || "UnknownArtist", 48))}/${fat(clip(t.album || "UnknownAlbum", 48))}/${base}${ext}`;
}

const ANALYSED_BITS = 105; // the value Rekordbox writes for an analysed track (meaning of the bits unknown)
const FILE_TYPE: Record<string, number> = { ".mp3": 1, ".m4a": 4, ".aac": 4, ".flac": 5, ".wav": 11, ".aif": 12, ".aiff": 12 };

export async function exportPlaylists(usbRoot: string, playlists: Playlist[], replace: string[], onProgress: Progress = () => {}): Promise<Report> {
  const dir = dbDir(usbRoot);
  const fresh = !existsSync(join(dir, "export.pdb"));
  const backup = join(usbRoot, "PIONEER", ".playlist-backup");
  if (!fresh) {
    rmSync(backup, { recursive: true, force: true });
    mkdirSync(backup, { recursive: true });
    for (const f of DB_FILES) if (existsSync(join(dir, f))) copyFileSync(join(dir, f), join(backup, f));
  }

  let one: OneLibrary | undefined;
  try {
    // Fresh stick: start from empty Rekordbox-written databases (scripts/make-template.ts). rbox 0.3.2's own
    // create() writes a OneLibrary schema its ORM can't use ("no such column", FK mismatch).
    if (fresh) cpSync(paths.template, dir, { recursive: true });
    const work = localPdbCopy(dir); // see localPdbCopy: the .pdb pair is edited off the stick
    const dev = new DeviceLibrary(work);
    one = new OneLibrary(dir);
    const report: Report = { playlists: 0, tracksAdded: 0, tracksReused: 0, filesCopied: 0, analysed: 0, replaced: [] };

    // Existing tracks by path. The PDB reads every row; rbox fails on some OneLibrary rows Rekordbox wrote
    // (dateCreated), and Rekordbox gives a track the same id in both, so unreadable rows fall back to the PDB id.
    const devIds = new Map(dev.getContents().map((c) => [c.path, c.id]));
    const analysed = new Set(dev.getContents().filter((c) => c.analysisPath).map((c) => c.path));
    const analyse = async (t: Track, path: string) => { report.analysed++; return writeAnalysis(usbRoot, path, t.sourcePath!, t.bpm, t.gridMs, t.seconds, t.cues); };
    const today = () => new Date().toISOString().slice(0, 10);
    const oneIds = new Map<string, number>();
    for (const [path, id] of devIds) {
      try { oneIds.set(one.getContentById(id)?.path ?? path, id); } catch { oneIds.set(path, id); }
    }

    const lookup = <T extends { id: number }>(get: () => T | null, create: () => T) => get()?.id ?? create().id;
    const ids = (name: string, kind: "artist" | "album" | "genre" | "label") => {
      if (!name) return [0, 0];
      const cap = kind[0].toUpperCase() + kind.slice(1);
      return [
        lookup(() => (one as any)[`get${cap}ByName`](name), () => (one as any)[`create${cap}`](name)),
        lookup(() => (dev as any)[`get${cap}ByName`](name), () => (dev as any)[`create${cap}`](name)),
      ];
    };
    const keyIds = (name: string) => {
      if (!name) return [0, 0];
      const nextDev = Math.max(0, ...dev.getKeys().map((k) => k.id)) + 1;
      return [
        lookup(() => one!.getKeyByName(name), () => one!.createKey(name)),
        lookup(() => dev.getKeyByName(name), () => dev.createKey(name, nextDev)),
      ];
    };

    const total = playlists.reduce((n, p) => n + p.tracks.length, 0);
    let done = 0;
    for (const pl of playlists) {
      if (replace.includes(pl.name)) {
        for (const p of one.getPlaylists().filter((p) => p.name === pl.name && p.attribute === 0)) {
          one.deletePlaylistContents(one.getPlaylistContents(p.id).map((c) => [p.id, c.id] as [number, number]));
          one.deletePlaylist(p.id);
        }
        for (const p of dev.getPlaylists().filter((p) => p.name === pl.name && p.attribute === 0)) dev.deletePlaylist(p.id);
        report.replaced.push(pl.name);
      }

      const oneList = one.createPlaylist(pl.name);
      const devList = dev.createPlaylist(pl.name);
      const seen = new Set<string>();
      for (const t of pl.tracks) {
        onProgress(++done, total, `${pl.name}: ${t.artist} - ${t.title}`);
        const path = contentsPath(t);
        if (seen.has(path)) continue; // a playlist may list a track twice; one entry per content row
        seen.add(path);

        const dest = join(usbRoot, path);
        const size = statSync(t.sourcePath!).size;
        if (!existsSync(dest) || statSync(dest).size !== size) {
          mkdirSync(dirname(dest), { recursive: true });
          await copyFile(t.sourcePath!, dest);
          report.filesCopied++;
        }

        let oneId = oneIds.get(path);
        let devId = devIds.get(path);
        if (oneId && devId) {
          report.tracksReused++;
          if (!analysed.has(path)) { // added before analysis existed: backfill its waveforms and beatgrid
            const anlz = await analyse(t, path);
            dev.updateContent(devId, { analysisPath: anlz, analysisDate: today() });
            const row = one.getContentById(oneId);
            if (row) one.updateContent({ ...row, analysisDataFilePath: anlz, analysedBits: ANALYSED_BITS });
          }
        } else {
          const anlz = await analyse(t, path);
          const [oneArtist, devArtist] = ids(t.artist, "artist");
          const [oneAlbum, devAlbum] = ids(t.album, "album");
          const [oneGenre, devGenre] = ids(t.genre, "genre");
          const [oneLabel, devLabel] = ids(t.label, "label");
          const [oneKey, devKey] = keyIds(t.keyName);
          const fileName = path.split("/").pop()!;
          const common = {
            path, title: t.title, fileName, fileSize: size, bitrate: t.bitrate, bpmx100: Math.round(t.bpm * 100),
            length: t.seconds, trackNo: t.trackNo, releaseYear: t.year, rating: t.rating,
            fileType: FILE_TYPE[extname(path).toLowerCase()] ?? 0, sampleRate: 44100,
          };
          const now = new Date();
          oneId ??= one.insertContent({
            ...common, samplingRate: 44100, dateCreated: now, dateAdded: now, djComment: t.comment,
            artistId: oneArtist, albumId: oneAlbum, genreId: oneGenre, labelId: oneLabel, keyId: oneKey,
            analysisDataFilePath: anlz, analysedBits: ANALYSED_BITS,
          }).id;
          devId ??= dev.insertContent({
            ...common, comment: t.comment, dateAdded: now.toISOString().slice(0, 10),
            artistId: devArtist, albumId: devAlbum, genreId: devGenre, labelId: devLabel, keyId: devKey,
            analysisPath: anlz, analysisDate: today(),
          }).id;
          analysed.add(path);
          oneIds.set(path, oneId);
          devIds.set(path, devId);
          report.tracksAdded++;
        }
        one.createPlaylistContent(oneList.id, oneId);
        dev.createPlaylistContent(devList.id, devId);
      }
      report.playlists++;
    }

    const prop = one.getFirstProperty();
    if (prop) { prop.numberOfContents = devIds.size; one.updateProperty(prop); }
    const devProp = dev.getFirstProperty();
    if (devProp) { devProp.trackCount = devIds.size; dev.updateProperty(devProp); }
    dev.save();
    one.close();
    for (const f of PDB_FILES) if (existsSync(join(work, f))) copyFileSync(join(work, f), join(dir, f));
    rmSync(backup, { recursive: true, force: true });
    return report;
  } catch (err) {
    try { one?.close(); } catch {}
    if (fresh) rmSync(dir, { recursive: true, force: true });
    else for (const f of readdirSync(backup)) cpSync(join(backup, f), join(dir, f));
    throw err;
  }
}
