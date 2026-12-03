// Scores our generated waveforms against Rekordbox's own analysis of the same track.
// Usage: bun scripts/calibrate-anlz.ts <source audio> <Rekordbox ANLZ0000.DAT>  (EXT/2EX next to it)
// Prints, per section and field: column counts, Pearson correlation, best lag, and the scale that fits ours to theirs.
import { Anlz } from "rbox-js";
import { decode, features, waveforms } from "../src/anlz";

const [src, datPath] = process.argv.slice(2);
const ours = waveforms(features(await decode(src)));
const dat = Anlz.load(datPath), ext = Anlz.load(datPath.replace(/DAT$/, "EXT")), ex2 = Anlz.load(datPath.replace(/DAT$/, "2EX"));
const theirs: Record<string, any[]> = {
  preview: dat.getWaveformPreview()!.data, tiny: dat.getTinyWaveformPreview()!.data,
  detail: ext.getWaveformDetail()!.data, colorDetail: ext.getWaveformColorDetail()!.data, colorPreview: ext.getWaveformColorPreview()!.data,
  band3Detail: ex2.getWaveform3BandDetail()!.data, band3Preview: ex2.getWaveform3BandPreview()!.data,
};

function pearson(a: number[], b: number[]) {
  const n = Math.min(a.length, b.length);
  let sa = 0, sb = 0; for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; }
  const ma = sa / n, mb = sb / n; let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
  return num / Math.sqrt(da * db || 1);
}
const shift = (a: number[], lag: number) => (lag >= 0 ? a.slice(lag) : [...new Array(-lag).fill(0), ...a]);

export const results: Record<string, number> = {};
for (const [section, rows] of Object.entries(theirs)) {
  const mine = (ours as any)[section] as any[];
  console.log(`\n${section}: ours ${mine.length} cols, Rekordbox ${rows.length}`);
  for (const field of Object.keys(rows[0]).filter((k) => typeof rows[0][k] === "number" && !["unused", "lowBits", "fineHeightSubstep"].includes(k))) {
    const a = mine.map((r) => r[field]), b = rows.map((r) => r[field]);
    let best = { lag: 0, r: -2 };
    for (let lag = -40; lag <= 40; lag++) { const r = pearson(shift(a, lag), b); if (r > best.r) best = { lag, r }; }
    const n = Math.min(a.length, b.length);
    let ab = 0, aa = 0; for (let i = 0; i < n; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; }
    results[`${section}.${field}`] = best.r;
    console.log(`  ${field.padEnd(14)} r=${best.r.toFixed(3)} lag=${best.lag} scale→${(ab / (aa || 1)).toFixed(2)}  ours max ${Math.max(...a)} theirs max ${Math.max(...b)}`);
  }
}
