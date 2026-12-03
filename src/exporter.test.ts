import { test, expect, beforeEach, setDefaultTimeout } from "bun:test";

setDefaultTimeout(30_000); // exports decode audio with ffmpeg; 5 s is too tight
import { cpSync, mkdtempSync, existsSync, statSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OneLibrary, DeviceLibrary, Anlz } from "rbox-js";
import { exportPlaylists, findConflicts, contentsPath } from "./exporter";
import { convertCues } from "./anlz";
import { loadNml, type Playlist } from "./nml";

// A copy of a real Rekordbox export (84 tracks, 4 playlists). Never the stick itself.
const FIXTURE = process.env.FIXTURE ?? join(import.meta.dir, "..", "test", "fixture");
const COLLECTION = join(import.meta.dir, "..", "collection.nml");
// collection.nml, its audio and the fixture stick are private and not in the repo; the suite skips without them.
const HAVE = existsSync(COLLECTION) && existsSync(FIXTURE);
const { playlists } = HAVE ? loadNml(COLLECTION) : { playlists: [] };
const small = (name: string, n = 3): Playlist => {
  const p = playlists.find((p) => p.name === name)!;
  return { ...p, tracks: p.tracks.slice(0, n) };
};

let usb: string;
const dir = () => join(usb, "PIONEER", "rekordbox");
const snapshot = () => {
  const dev = new DeviceLibrary(dir());
  return {
    playlists: dev.getPlaylists().map((p) => `${p.id}:${p.name}`).sort(),
    contents: dev.getContents().map((c) => `${c.id}:${c.path}`).sort(),
    entries: dev.getPlaylists().flatMap((p) => dev.getPlaylistEntries(p.id).map((e) => `${p.id}:${e.contentId}:${e.seq}`)).sort(),
    onePlaylists: new OneLibrary(dir()).getPlaylists().map((p) => `${p.id}:${p.name}`).sort(),
  };
};

beforeEach(() => {
  usb = mkdtempSync(join(tmpdir(), "usb-"));
});

test.skipIf(!HAVE)("fresh stick: creates folders and both databases", async () => {
  const r = await exportPlaylists(usb, [small("Big Downtempo")], []);
  expect(r.tracksAdded).toBe(3);
  const one = new OneLibrary(dir());
  const dev = new DeviceLibrary(dir());
  const p1 = one.getPlaylists().find((p) => p.name === "Big Downtempo")!;
  const p2 = dev.getPlaylists().find((p) => p.name === "Big Downtempo")!;
  expect(one.getPlaylistContents(p1.id).length).toBe(3);
  expect(dev.getPlaylistContents(p2.id).length).toBe(3);
  const c = one.getPlaylistContents(p1.id)[0];
  expect(c.title.length).toBeGreaterThan(0);
  expect(c.bpmx100).toBeGreaterThan(0);
  expect(statSync(join(usb, c.path)).size).toBe(c.fileSize);
});

test.skipIf(!HAVE)("every exported track gets analysis files with a beatgrid, linked from both databases", async () => {
  const r = await exportPlaylists(usb, [small("Big Downtempo")], []);
  expect(r.analysed).toBe(3);
  const one = new OneLibrary(dir());
  for (const c of new DeviceLibrary(dir()).getContents()) {
    expect(c.analysisPath).toMatch(/^\/PIONEER\/USBANLZ\/P[0-9A-F]{3}\/[0-9A-F]{8}\/ANLZ0000\.DAT$/);
    expect(one.getContentById(c.id)!.analysisDataFilePath).toBe(c.analysisPath);
    for (const ext of ["DAT", "EXT", "2EX"]) expect(existsSync(join(usb, c.analysisPath.replace(/DAT$/, ext)))).toBe(true);
    const dat = Anlz.load(join(usb, c.analysisPath));
    expect(dat.getBeatGrid()!.beats.length).toBeGreaterThan(100);
    expect(dat.getPath()).toBe(c.path);
    expect(Anlz.load(join(usb, c.analysisPath.replace(/DAT$/, "EXT"))).getWaveformDetail()!.data.length).toBeGreaterThan(c.length * 149);
  }
});

test.skipIf(!HAVE)("tracks on the stick without analysis are backfilled when exported again", async () => {
  await exportPlaylists(usb, [small("Big Downtempo")], []);
  const dev = new DeviceLibrary(dir());
  for (const c of dev.getContents()) dev.updateContent(c.id, { analysisPath: "" });
  dev.save();
  const r = await exportPlaylists(usb, [{ ...small("Big Downtempo"), name: "Again" }], []);
  expect(r.analysed).toBe(3);
  expect(new DeviceLibrary(dir()).getContents().every((c) => c.analysisPath)).toBe(true);
});

test.skipIf(!HAVE)("existing stick: keeps every existing playlist, track and entry", async () => {
  cpSync(FIXTURE, usb, { recursive: true });
  const before = snapshot();
  await exportPlaylists(usb, [small("Big Downtempo")], []);
  const after = snapshot();
  for (const k of ["playlists", "contents", "entries", "onePlaylists"] as const)
    for (const row of before[k]) expect(after[k]).toContain(row);
  expect(after.playlists.length).toBe(before.playlists.length + 1);
});

test.skipIf(!HAVE)("a track already on the stick is reused, not duplicated", async () => {
  await exportPlaylists(usb, [small("Big Downtempo")], []);
  const n = new DeviceLibrary(dir()).getContents().length;
  const r = await exportPlaylists(usb, [{ ...small("Big Downtempo"), name: "Again" }], []);
  expect(r.tracksReused).toBe(3);
  expect(new DeviceLibrary(dir()).getContents().length).toBe(n);
  expect(new OneLibrary(dir()).getContents().length).toBe(n);
});

test.skipIf(!HAVE)("same name: conflict reported; replace swaps the playlist", async () => {
  cpSync(FIXTURE, usb, { recursive: true });
  expect(findConflicts(usb, ["temple", "Big Downtempo"])).toEqual(["temple"]);
  const r = await exportPlaylists(usb, [small("temple", 2)], ["temple"]);
  expect(r.replaced).toEqual(["temple"]);
  const dev = new DeviceLibrary(dir());
  const temples = dev.getPlaylists().filter((p) => p.name === "temple");
  expect(temples.length).toBe(1);
  expect(dev.getPlaylistContents(temples[0].id).length).toBe(2);
  const one = new OneLibrary(dir());
  const oneTemples = one.getPlaylists().filter((p) => p.name === "temple");
  expect(oneTemples.length).toBe(1);
  expect(one.getPlaylistContents(oneTemples[0].id).length).toBe(2);
});

test.skipIf(!HAVE)("a failed export restores the databases", async () => {
  cpSync(FIXTURE, usb, { recursive: true });
  const before = snapshot();
  const broken = small("Big Downtempo");
  broken.tracks = [...broken.tracks, { ...broken.tracks[0], fileName: "gone.mp3", sourcePath: "/nonexistent/gone.mp3" }];
  await expect(exportPlaylists(usb, [broken], [])).rejects.toThrow();
  expect(snapshot()).toEqual(before);
});

test.skipIf(!HAVE)("contentsPath matches Rekordbox naming", () => {
  const t = { ...playlists[0].tracks[0], artist: "Ka:lu", album: "", fileName: "x".repeat(60) + ".mp3" };
  expect(contentsPath(t)).toBe(`/Contents/Ka_lu/UnknownAlbum/${"x".repeat(44)}.mp3`);
});

test.skipIf(!HAVE)("exported tracks carry their Traktor cues in DAT and EXT", async () => {
  const pl = small("Big Downtempo", 5);
  await exportPlaylists(usb, [pl], []);
  const dev = new DeviceLibrary(dir());
  let withCues = 0;
  for (const t of pl.tracks) {
    const c = dev.getContents().find((c) => c.path === contentsPath(t))!;
    const want = convertCues(t.cues);
    const dat = Anlz.load(join(usb, c.analysisPath)), ext = Anlz.load(join(usb, c.analysisPath.replace(/DAT$/, "EXT")));
    expect(dat.getHotCues()!.cues.map((q) => `${q.hotCue}@${q.time}`)).toEqual(want.hot.map((q) => `${q.pad}@${q.time}`));
    expect(dat.getMemoryCues()!.cues.map((q) => q.time)).toEqual(want.memory.map((q) => q.time));
    expect(ext.getExtendedHotCues()!.cues.map((q) => q.comment)).toEqual(want.hot.map((q) => q.comment));
    expect(ext.getExtendedMemoryCues()!.cues.length).toBe(want.memory.length);
    if (want.hot.length) withCues++;
  }
  expect(withCues).toBeGreaterThan(0);
});
