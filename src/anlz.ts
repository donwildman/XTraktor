// Writes Rekordbox analysis files (ANLZ0000.DAT/.EXT/.2EX) for a track: beatgrid from Traktor's grid marker,
// waveforms computed from the decoded audio. Section set and order copy what Rekordbox writes to a stick.
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Anlz, anlzDirUsb, CueListType } from "rbox-js";
import type { TraktorCue } from "./nml";

const RATE = 44100;
const COLS_PER_SEC = 150; // detail waveforms: one column per 1/150 s, as Rekordbox
const SPC = RATE / COLS_PER_SEC; // samples per detail column (294)

export type Features = { peak: Float32Array; rms: Float32Array; low: Float32Array; mid: Float32Array; high: Float32Array };

/** Decode to mono 44.1 kHz floats with ffmpeg (no shell: argument array). Keeps the MP3 priming samples and pads
 *  4 more columns of silence: measured on 10 tracks, that puts our columns on the Rekordbox and Traktor timeline. */
export function decode(file: string): Promise<Float32Array> {
  const pad = /\.mp3$/i.test(file) ? 4 * SPC : 0;
  return new Promise((resolve, reject) =>
    execFile("ffmpeg", ["-v", "error", "-flags2", "+skip_manual", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"],
      { encoding: "buffer", maxBuffer: 1 << 30 },
      (err, out) => {
        if ((err as NodeJS.ErrnoException | null)?.code === "ENOENT") return reject(new Error("ffmpeg was not found. Install it and make sure it is on your PATH (see the README)."));
        if (err) return reject(new Error(`ffmpeg could not decode ${file}: ${err.message}`));
        const pcm = new Float32Array(pad + (out.byteLength >> 2));
        pcm.set(new Float32Array(out.buffer, out.byteOffset, out.byteLength >> 2), pad);
        resolve(pcm);
      }),
  );
}

/** Per detail column: peak, RMS and three-band RMS (one-pole splits at 200 Hz and 2.5 kHz). */
export function features(pcm: Float32Array): Features {
  const n = Math.floor(pcm.length / SPC);
  const f = { peak: new Float32Array(n), rms: new Float32Array(n), low: new Float32Array(n), mid: new Float32Array(n), high: new Float32Array(n) };
  const aLow = 1 - Math.exp((-2 * Math.PI * 200) / RATE);
  const aHigh = 1 - Math.exp((-2 * Math.PI * 2500) / RATE);
  let lp = 0, lp2 = 0;
  for (let c = 0; c < n; c++) {
    let pk = 0, s = 0, sl = 0, sm = 0, sh = 0;
    for (let i = c * SPC, end = i + SPC; i < end; i++) {
      const x = pcm[i];
      lp += aLow * (x - lp);
      lp2 += aHigh * (x - lp2);
      const hi = x - lp2, md = lp2 - lp;
      const ax = x < 0 ? -x : x;
      if (ax > pk) pk = ax;
      s += x * x; sl += lp * lp; sm += md * md; sh += hi * hi;
    }
    f.peak[c] = pk; f.rms[c] = Math.sqrt(s / SPC);
    f.low[c] = Math.sqrt(sl / SPC); f.mid[c] = Math.sqrt(sm / SPC); f.high[c] = Math.sqrt(sh / SPC);
  }
  return f;
}

const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, Math.round(v)));
/** Reduce detail columns to `count` columns, taking each window's maximum. */
function shrink(a: Float32Array, count: number): Float32Array {
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const s = Math.floor((i * a.length) / count), e = Math.max(s + 1, Math.floor(((i + 1) * a.length) / count));
    for (let j = s; j < e && j < a.length; j++) if (a[j] > out[i]) out[i] = a[j];
  }
  return out;
}

// Mappings fitted against Rekordbox's own analysis of 10 tracks (scripts/calibrate-anlz.ts scores one).
// Absolute, not normalised per track: Rekordbox draws a quiet track small.
export function waveforms(f: Features) {
  const n = f.peak.length, sq = Math.sqrt;
  const white = (i: number, a: Pick<Features, "low" | "mid" | "high"> = f) => (a.high[i] + a.mid[i] * 0.5) / (a.low[i] + a.mid[i] + a.high[i] + 1e-9);
  const height = (i: number) => clamp(25.3 * f.peak[i] - 4.4, 31);
  const detail = Array.from({ length: n }, (_, i) => ({ height: height(i), whiteness: clamp(7 * white(i), 7) }));
  const colorDetail = Array.from({ length: n }, (_, i) => {
    const h = height(i), m = Math.max(f.low[i], f.mid[i], f.high[i], 1e-9); // colour is the band ratio
    // per-channel gains: Rekordbox's mean over ours across 10 tracks (kicks read red, not orange)
    return { red: clamp((5.7 * f.low[i]) / m, 7), green: clamp((4.3 * f.mid[i]) / m, 7), blue: clamp((15.2 * f.high[i]) / m, 7), height: h, lowBits: 0, fineHeightSubstep: 0, fullHeight: h * 4 };
  });
  const band3Detail = Array.from({ length: n }, (_, i) => ({ low: clamp(104 * sq(f.low[i]) - 3.5, 127), mid: clamp(230.5 * f.mid[i] + 3.8, 127), high: clamp(406.4 * f.high[i] - 4.3, 127) }));
  const p = { rms: shrink(f.rms, 400), low: shrink(f.low, 400), mid: shrink(f.mid, 400), high: shrink(f.high, 400) };
  const avgWhite = (i: number) => { // mean detail whiteness across the preview column's window
    const s = Math.floor((i * n) / 400), e = Math.max(s + 1, Math.floor(((i + 1) * n) / 400));
    let sum = 0; for (let j = s; j < e; j++) sum += detail[j].whiteness;
    return sum / (e - s);
  };
  const preview = Array.from({ length: 400 }, (_, i) => ({ height: clamp(23.1 * p.rms[i] - 1.1, 31), whiteness: clamp(avgWhite(i), 7) }));
  const t = shrink(f.rms, 100);
  const tiny = Array.from({ length: 100 }, (_, i) => ({ height: clamp(12 * t[i] + 3.3, 15), unused: 0 }));
  const q = { peak: shrink(f.peak, 1200), low: shrink(f.low, 1200), mid: shrink(f.mid, 1200), high: shrink(f.high, 1200) };
  const colorPreview = Array.from({ length: 1200 }, (_, i) => {
    const m = clamp(86.9 * q.peak[i], 127);
    return { energyLowWide: clamp(101.8 * q.low[i] + 17.9, 127), energyLow: clamp(125.3 * q.low[i] - 1.8, 127), energyMid: clamp(131.4 * q.mid[i], 127), energyHigh: clamp(162.2 * q.high[i] + 2.3, 127), monoMax: m, monoMin: -m };
  });
  const band3Preview = Array.from({ length: 1200 }, (_, i) => ({ low: clamp(39.8 * sq(q.low[i]) - 4.3, 127), mid: clamp(34.3 * q.mid[i] + 12.5, 127), high: clamp(57.4 * sq(q.high[i]) - 2.3, 127) }));
  return { detail, colorDetail, band3Detail, preview, tiny, colorPreview, band3Preview };
}

/** Static grid through Traktor's grid marker, extended back to the start; the marker beat is a downbeat. */
export function beatGrid(bpm: number, markerMs: number, seconds: number) {
  const beatMs = 60000 / bpm;
  const back = Math.floor(markerMs / beatMs);
  const beats = [];
  for (let k = -back, t = markerMs - back * beatMs; t < seconds * 1000; k++, t += beatMs)
    beats.push({ beatNumber: (((k % 4) + 4) % 4) + 1, tempo: Math.round(bpm * 100), time: Math.round(t) });
  return { beats, headerFlags: 524288 }; // flag value Rekordbox writes
}

const emptyCues = (listType: CueListType) => ({ listType, cues: [], memoryCount: -1 });

/** A Rekordbox cue: pad 1–8 (A–H) for a hot cue, 0 for a memory cue. Times in ms; loopEnd null for a point cue. */
export type RbCue = { pad: number; time: number; loopEnd: number | null; comment: string };

/**
 * Traktor cues as Rekordbox lays them out when it converts a Traktor collection itself (84 reference tracks on a
 * Rekordbox-made stick): slot N → pad N+1, time rounded to the ms, "n.n." named "Cue N", a later cue on a taken
 * slot replaces the earlier one, and every distinct hot-cue time is also a memory cue. Traktor memory cues
 * (slot -1) are memory cues too. Fade-in/out and load cues have no Rekordbox type and become point cues.
 */
export function convertCues(cues: TraktorCue[]): { hot: RbCue[]; memory: RbCue[] } {
  const toRb = (c: TraktorCue, pad: number): RbCue => ({
    pad,
    time: Math.round(c.start),
    loopEnd: c.type === 5 && c.len > 0 ? Math.round(c.start + c.len) : null,
    comment: c.name === "n.n." ? (pad ? `Cue ${pad}` : "") : c.name,
  });
  const slots = new Map<number, RbCue>();
  for (const c of cues) if (c.hotcue >= 0 && c.hotcue <= 7) slots.set(c.hotcue, toRb(c, c.hotcue + 1));
  const hot = [...slots.values()].sort((a, b) => a.pad - b.pad);
  const memory: RbCue[] = [];
  const seen = new Set<string>();
  for (const c of [...hot.map((h) => ({ ...h, pad: 0 })), ...cues.filter((c) => c.hotcue === -1).map((c) => toRb(c, 0))]) {
    const k = `${c.time}:${c.loopEnd}`;
    if (!seen.has(k)) { seen.add(k); memory.push(c); }
  }
  return { hot, memory: memory.sort((a, b) => a.time - b.time) };
}

const NO_LOOP = 4294967295; // loop end Rekordbox writes for a point cue
/** PCOB list (DAT). Memory cues are a linked list in list order: orderFirst = previous index, orderLast = next. */
function cueList(listType: CueListType, cues: RbCue[]) {
  const mem = listType === CueListType.MemoryCues;
  return {
    listType,
    memoryCount: mem ? cues.length - 1 : -1, // what Rekordbox writes: n-1 for memory lists, -1 for hot cues
    cues: cues.map((c, i) => ({
      hotCue: c.pad, status: 0 as any, cueType: (c.loopEnd === null ? 1 : 2) as any, time: c.time, loopTime: c.loopEnd ?? NO_LOOP,
      orderFirst: mem && i > 0 ? i - 1 : 65535, orderLast: mem && i < cues.length - 1 ? i + 1 : 65535,
      headerSize: 28, u4: 0, u5: 0, u6: 0, u7: 0,
    })),
  };
}
/** PCO2 list (EXT): adds the comment; colour left unset (index 0), so the deck uses its default. */
function extendedCueList(listType: CueListType, cues: RbCue[]) {
  return {
    listType,
    cues: cues.map((c) => ({
      hotCue: c.pad, cueType: (c.loopEnd === null ? 1 : 2) as any, time: c.time, loopTime: c.loopEnd ?? NO_LOOP,
      color: 0, loopNumerator: 0, loopDenominator: 0, comment: c.comment,
      hotCueColorIndex: 0, hotCueColorRed: 0, hotCueColorGreen: 0, hotCueColorBlue: 0,
      headerSize: 16, u3: 1, u4: 0, u5: 0, commentTrailingNuls: 1, trailingData: new Array(40).fill(0),
    })),
  };
}

/** Writes the three ANLZ files for a track and returns the DAT path to store in the databases. */
export async function writeAnalysis(usbRoot: string, trackPath: string, sourceFile: string, bpm: number, markerMs: number | null, seconds: number, traktorCues: TraktorCue[] = []): Promise<string> {
  const cues = convertCues(traktorCues);
  const dirRel = anlzDirUsb(trackPath); // Rekordbox's own path hash, e.g. /PIONEER/USBANLZ/P04F/0001DDE7
  const dir = join(usbRoot, dirRel);
  mkdirSync(dir, { recursive: true });
  const w = waveforms(features(await decode(sourceFile)));

  const dat = Anlz.newDat(join(dir, "ANLZ0000.DAT"));
  dat.setPath(trackPath);
  dat.setVbr({ u1: 0, index: new Array(400).fill(0), u2: 0 });
  if (bpm > 0 && markerMs !== null) dat.setBeatGrid(beatGrid(bpm, markerMs, seconds)); // no Traktor grid: no beatgrid
  dat.setWaveformPreview({ data: w.preview });
  dat.setTinyWaveformPreview({ data: w.tiny });
  dat.setHotCues(cueList(CueListType.HotCues, cues.hot));
  dat.setMemoryCues(cueList(CueListType.MemoryCues, cues.memory));
  dat.dump();

  const ext = Anlz.newExt(join(dir, "ANLZ0000.EXT"));
  ext.setPath(trackPath);
  ext.setWaveformDetail({ data: w.detail });
  ext.setHotCues(emptyCues(CueListType.HotCues));
  ext.setMemoryCues(emptyCues(CueListType.MemoryCues));
  ext.setExtendedHotCues(extendedCueList(CueListType.HotCues, cues.hot));
  ext.setExtendedMemoryCues(extendedCueList(CueListType.MemoryCues, cues.memory));
  ext.setWaveformColorDetail({ data: w.colorDetail, unknown: 9831173 }); // header value Rekordbox writes
  ext.setWaveformColorPreview({ data: w.colorPreview });
  ext.dump();

  const ex2 = Anlz.new2ex(join(dir, "ANLZ0000.2EX"));
  ex2.setPath(trackPath);
  ex2.setWaveform3BandDetail({ data: w.band3Detail, unknown: 9830400 }); // header value Rekordbox writes
  ex2.setWaveform3BandPreview({ data: w.band3Preview });
  ex2.setWaveform3BandCalibration({ lowGain: 100, midGain: 100, highGain: 100 });
  ex2.dump();

  return `${dirRel}/ANLZ0000.DAT`;
}
