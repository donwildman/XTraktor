import { test, expect, setDefaultTimeout } from "bun:test";

setDefaultTimeout(30_000); // decoding a whole track with ffmpeg
import { existsSync } from "node:fs";
import { Anlz } from "rbox-js";
import { beatGrid, decode, features, waveforms } from "./anlz";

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
