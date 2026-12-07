import { readFileSync, existsSync } from "node:fs";
import { XMLParser } from "fast-xml-parser";

export type Track = {
  key: string; // Traktor primary key, e.g. "D:/:tunes/:new/:file.mp3"
  sourcePath: string | null; // local path after the volume map; null when the file is missing
  fileName: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  label: string;
  comment: string;
  keyName: string; // Camelot, e.g. "8A"
  bpm: number;
  gridMs: number | null; // first Traktor grid marker (CUE_V2 TYPE=4), ms
  cues: TraktorCue[]; // every CUE_V2 except grid markers
  seconds: number;
  bitrate: number; // kbps
  rating: number; // 0-5
  trackNo: number;
  year: number;
};

/** Traktor CUE_V2. type: 0 cue, 1 fade-in, 2 fade-out, 3 load, 5 loop. hotcue: pad 0–7, or -1 for a memory cue. Times in ms. */
export type TraktorCue = { type: number; hotcue: number; start: number; len: number; name: string };

export type Playlist = { name: string; folder: string[]; tracks: Track[]; missing: string[] };

// Traktor MUSICAL_KEY VALUE 0-11 = C..B major, 12-23 = Cm..Bm, as Camelot.
const CAMELOT = [
  "8B", "3B", "10B", "5B", "12B", "7B", "2B", "9B", "4B", "11B", "6B", "1B",
  "5A", "12A", "7A", "2A", "9A", "4A", "11A", "6A", "1A", "8A", "3A", "10A",
];

const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function localPath(volume: string, dir: string, file: string, volumeMap: Record<string, string>): string {
  const root = volumeMap[volume] ?? volume;
  return root + dir.replace(/\/:/g, "/") + file;
}

/** Guess where each Traktor volume lives on this machine: the first candidate that holds most of its files. */
export function guessVolumeMap(xml: string, candidates: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const byVolume = new Map<string, string[]>();
  for (const m of xml.matchAll(/<LOCATION DIR="([^"]*)" FILE="([^"]*)" VOLUME="([^"]*)"/g)) {
    const list = byVolume.get(m[3]) ?? [];
    if (list.length < 20) list.push(decode(m[1]) + decode(m[2]));
    byVolume.set(m[3], list);
  }
  for (const [volume, samples] of byVolume) {
    if (volume.startsWith("/")) { map[volume] = ""; continue; } // already a Unix path
    // A macOS volume name ("Macintosh HD", "Music SSD"): the boot volume is "/" itself, other disks sit in /Volumes.
    const macVolume = !volume.includes(":");
    if (macVolume) map[volume] = "";
    // On Windows a drive letter is tried as itself first, then on every other drive (a collection from another PC).
    const roots = macVolume ? ["", ...candidates]
      : process.platform === "win32" && /^[a-z]:$/i.test(volume) ? [volume, ...candidates.filter((c) => c !== volume)] : candidates;
    for (const root of roots) {
      const hits = samples.filter((s) => existsSync(root + s.replace(/\/:/g, "/"))).length;
      if (hits * 2 > samples.length) { map[volume] = root; break; }
    }
  }
  return map;
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export function parseNml(xml: string, volumeMap: Record<string, string>): Playlist[] {
  const doc = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    parseAttributeValue: false,
    isArray: (name) => ["ENTRY", "NODE", "CUE_V2"].includes(name),
  }).parse(xml);

  const tracks = new Map<string, Track>();
  for (const e of asArray<any>(doc.NML.COLLECTION?.ENTRY)) {
    const loc = e.LOCATION ?? {};
    const key = str(loc.VOLUME) + str(loc.DIR) + str(loc.FILE);
    const path = localPath(str(loc.VOLUME), str(loc.DIR), str(loc.FILE), volumeMap);
    const info = e.INFO ?? {};
    const keyValue = e.MUSICAL_KEY?.VALUE;
    tracks.set(key, {
      key,
      sourcePath: existsSync(path) ? path : null,
      fileName: str(loc.FILE),
      title: str(e.TITLE),
      artist: str(e.ARTIST),
      album: str(e.ALBUM?.TITLE),
      genre: str(info.GENRE),
      label: str(info.LABEL),
      comment: str(info.COMMENT),
      keyName: keyValue === undefined ? "" : CAMELOT[num(keyValue)] ?? "",
      bpm: num(e.TEMPO?.BPM),
      gridMs: ((m) => (m ? num(m.START) : null))(asArray<any>(e.CUE_V2).find((c) => str(c.TYPE) === "4")),
      cues: asArray<any>(e.CUE_V2).filter((c) => str(c.TYPE) !== "4")
        .map((c) => ({ type: num(c.TYPE), hotcue: num(c.HOTCUE), start: num(c.START), len: num(c.LEN), name: str(c.NAME) })),
      seconds: Math.round(num(info.PLAYTIME_FLOAT || info.PLAYTIME)),
      bitrate: Math.round(num(info.BITRATE) / 1000),
      rating: Math.round(num(info.RANKING) / 51),
      trackNo: num(e.ALBUM?.TRACK),
      year: num(str(info.RELEASE_DATE).split("/")[0]),
    });
  }

  const playlists: Playlist[] = [];
  const walk = (nodes: any[], folder: string[]) => {
    for (const n of nodes) {
      if (n.TYPE === "FOLDER") {
        const next = n.NAME === "$ROOT" ? folder : [...folder, str(n.NAME)];
        walk(asArray(n.SUBNODES?.NODE), next);
      } else if (n.TYPE === "PLAYLIST") {
        const keys = asArray<any>(n.PLAYLIST?.ENTRY).map((x) => str(x.PRIMARYKEY?.KEY));
        const found = keys.map((k) => tracks.get(k)).filter((t): t is Track => !!t);
        playlists.push({
          name: str(n.NAME),
          folder,
          tracks: found.filter((t) => t.sourcePath),
          missing: [...keys.filter((k) => !tracks.has(k)), ...found.filter((t) => !t.sourcePath).map((t) => t.key)],
        });
      }
    }
  };
  walk(asArray(doc.NML.PLAYLISTS?.NODE), []);
  return playlists;
}

export function loadNml(file: string, candidates = defaultCandidates()) {
  const xml = readFileSync(file, "utf8");
  const volumeMap = guessVolumeMap(xml, candidates);
  return { volumeMap, playlists: parseNml(xml, volumeMap) };
}

/** Where a Traktor volume might be mounted: drive letters on Windows, /Volumes on macOS, mount folders on Linux. */
function defaultCandidates(): string[] {
  if (process.platform === "win32") return [..."CDEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => `${l}:`).filter((d) => existsSync(`${d}/`));
  if (process.platform === "darwin") return listDirs("/Volumes");
  return ["/mnt", "/media/" + (process.env.USER ?? "")].flatMap(listDirs);
}

function listDirs(dir: string): string[] {
  try {
    return require("node:fs").readdirSync(dir, { withFileTypes: true }).filter((d: any) => d.isDirectory()).map((d: any) => `${dir}/${d.name}`);
  } catch { return []; }
}
