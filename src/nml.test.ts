import { test, expect } from "bun:test";
import { existsSync } from "node:fs";
import { loadNml, parseNml, localPath, guessVolumeMap } from "./nml";

// collection.nml is the developer's own Traktor collection and is not in the repo; these tests skip without it.
const COLLECTION = `${import.meta.dir}/../collection.nml`;
const HAVE = existsSync(COLLECTION);
const { volumeMap, playlists } = HAVE ? loadNml(COLLECTION) : { volumeMap: {}, playlists: [] };

test.skipIf(!HAVE)("guesses D: lives at /mnt/Data", () => {
  expect(volumeMap["D:"]).toBe("/mnt/Data");
});

test.skipIf(!HAVE)("returns every static playlist with its folder", () => {
  expect(playlists.length).toBe(75);
  const big = playlists.find((p) => p.name === "Big Downtempo")!;
  expect(big.folder).toEqual(["Downtempo"]);
  expect(big.tracks.length + big.missing.length).toBe(10);
  expect(big.tracks[0].title.length).toBeGreaterThan(0);
});

test("reports tracks it cannot find instead of dropping them", () => {
  const xml = `<NML><COLLECTION></COLLECTION><PLAYLISTS><NODE TYPE="FOLDER" NAME="$ROOT"><SUBNODES><NODE TYPE="PLAYLIST" NAME="x"><PLAYLIST><ENTRY><PRIMARYKEY TYPE="TRACK" KEY="Z:/:nope.mp3"/></ENTRY></PLAYLIST></NODE></SUBNODES></NODE></PLAYLISTS></NML>`;
  expect(parseNml(xml, {})[0].missing).toEqual(["Z:/:nope.mp3"]);
});

test.skipIf(!HAVE)("maps metadata: key, bpm, rating, bitrate", () => {
  const t = playlists.flatMap((p) => p.tracks).find((t) => t.title === "Maryaly");
  if (!t) return; // Maryaly may sit in no playlist
  expect(t.keyName).toBe("10A"); // MUSICAL_KEY 23 = Bm
  expect(Math.round(t.bpm)).toBe(102);
  expect(t.rating).toBe(3); // RANKING 153
  expect(t.bitrate).toBe(320);
});

test("localPath joins volume map and Traktor dir syntax", () => {
  expect(localPath("D:", "/:tunes/:new/:", "a.mp3", { "D:": "/mnt/Data" })).toBe("/mnt/Data/tunes/new/a.mp3");
});

test("macOS volume names: boot volume is /, other disks are found in /Volumes-style candidates", () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = require("node:fs");
  const { join } = require("node:path");
  const volumes = mkdtempSync(join(require("node:os").tmpdir(), "vols-"));
  mkdirSync(join(volumes, "Music SSD", "tunes"), { recursive: true });
  writeFileSync(join(volumes, "Music SSD", "tunes", "a.mp3"), "");
  const xml = `<LOCATION DIR="/:tunes/:" FILE="a.mp3" VOLUME="Music SSD"><LOCATION DIR="/:nowhere/:" FILE="b.mp3" VOLUME="Macintosh HD">`;
  const map = guessVolumeMap(xml, [join(volumes, "Other"), join(volumes, "Music SSD")]);
  expect(map["Music SSD"]).toBe(join(volumes, "Music SSD"));
  expect(map["Macintosh HD"]).toBe("");
});
