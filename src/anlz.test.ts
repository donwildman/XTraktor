import { test, expect, setDefaultTimeout } from "bun:test";

setDefaultTimeout(30_000); // decoding a whole track with ffmpeg
import { existsSync } from "node:fs";
import { Anlz } from "rbox-js";
import { beatGrid, convertCues, decode, features, waveforms } from "./anlz";

test("beatgrid runs back from Traktor's marker to the start, marker beat is a downbeat", () => {
  const g = beatGrid(120, 1250, 10); // 500 ms beats; marker at 1250 → beats at 250, 750, 1250...
  expect(g.beats[0].time).toBe(250);
  expect(g.beats.find((b) => b.time === 1250)!.beatNumber).toBe(1);
  expect(g.beats[0].beatNumber).toBe(3); // two beats before a downbeat
  expect(g.beats.at(-1)!.time).toBeLessThan(10000);
  expect(g.beats[0].tempo).toBe(12000);
});

// Regression floor against Rekordbox's own analysis of the same track (fixture copy of the stick).
const SRC = "/mnt/Data/tunes/C/Catatonique - Sable_pn.mp3";
const REF = `${import.meta.dir}/../test/fixture/PIONEER/USBANLZ/P04F/0001DDE7/ANLZ0000.EXT`;
test.skipIf(!existsSync(SRC) || !existsSync(REF))("detail waveform tracks Rekordbox's: same length, r ≥ 0.9, no lag", async () => {
  const ours = waveforms(features(await decode(SRC))).detail.map((c) => c.height);
  const theirs = Anlz.load(REF).getWaveformDetail()!.data.map((c) => c.height);
  expect(Math.abs(ours.length - theirs.length)).toBeLessThanOrEqual(2);
  const n = Math.min(ours.length, theirs.length);
  const mean = (a: number[]) => a.slice(0, n).reduce((s, v) => s + v, 0) / n;
  const ma = mean(ours), mb = mean(theirs);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const x = ours[i] - ma, y = theirs[i] - mb; num += x * y; da += x * x; db += y * y; }
  expect(num / Math.sqrt(da * db)).toBeGreaterThanOrEqual(0.9);
});

test("cues convert as Rekordbox converts Traktor cues", () => {
  const { hot, memory } = convertCues([
    { type: 0, hotcue: 0, start: 95.4, len: 0, name: "AutoGrid" },
    { type: 0, hotcue: 1, start: 8465.1, len: 0, name: "n.n." },
    { type: 5, hotcue: 2, start: 1000, len: 1920.4, name: "n.n." }, // loop keeps its length
    { type: 0, hotcue: 3, start: 500, len: 0, name: "old" },
    { type: 0, hotcue: 3, start: 600, len: 0, name: "new" }, // a later cue on a taken slot wins
    { type: 0, hotcue: 4, start: 95.4, len: 0, name: "dup" }, // same time as A: one memory cue
    { type: 3, hotcue: -1, start: 30000, len: 0, name: "n.n." }, // Traktor memory (load) cue
  ]);
  expect(hot.map((c) => `${c.pad}@${c.time}${c.loopEnd ? "~" + c.loopEnd : ""}:${c.comment}`)).toEqual([
    "1@95:AutoGrid", "2@8465:Cue 2", "3@1000~2920:Cue 3", "4@600:new", "5@95:dup",
  ]);
  expect(memory.map((c) => `${c.pad}@${c.time}`)).toEqual(["0@95", "0@600", "0@1000", "0@8465", "0@30000"]);
  expect(memory.find((c) => c.time === 30000)!.comment).toBe("");
  expect(convertCues([])).toEqual({ hot: [], memory: [] });
});

// Regression floor against Rekordbox's own Traktor→Rekordbox conversion on the fixture stick. 2 of its 83 tracks
// gained Traktor cues after that stick was made, so 81 is a full match.
const FIXTURE_DB = `${import.meta.dir}/../test/fixture/PIONEER/rekordbox`, NML = `${import.meta.dir}/../collection.nml`;
test.skipIf(!existsSync(FIXTURE_DB) || !existsSync(NML))("cues match Rekordbox's conversion on the fixture stick", () => {
  const out = Bun.spawnSync(["bun", `${import.meta.dir}/../scripts/score-cues.ts`, NML, FIXTURE_DB]).stdout.toString();
  const m = /(\d+) tracks: hot cues match (\d+)\/\d+, memory cues match (\d+)/.exec(out)!;
  expect(+m[2]).toBeGreaterThanOrEqual(81);
  expect(+m[3]).toBeGreaterThanOrEqual(81);
});
