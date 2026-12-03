// Scores convertCues against Rekordbox's own Traktor→Rekordbox cue conversion on a Rekordbox-made stick.
// Usage: bun scripts/score-cues.ts <collection.nml> <PIONEER/rekordbox dir of a stick> — prints per-track mismatches and a summary.
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { XMLParser } from "fast-xml-parser";
import { Anlz, DeviceLibrary } from "rbox-js";
import { convertCues } from "../src/anlz";

const [nml, dbDir] = process.argv.slice(2);
const root = join(dbDir, "..", "..");
const doc = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "", isArray: (n) => ["ENTRY", "CUE_V2"].includes(n) }).parse(readFileSync(nml, "utf8"));
const byTitle = new Map<string, any>();
for (const e of doc.NML.COLLECTION.ENTRY) byTitle.set(String(e.TITLE ?? "").toLowerCase(), e);

const key = (c: { pad?: number; hotCue?: number; time: number; loopEnd?: number | null; loopTime?: number; comment: string }) =>
  `${c.pad ?? c.hotCue}@${c.time}${(c.loopEnd ?? (c.loopTime === 4294967295 ? null : c.loopTime)) ? "~" + (c.loopEnd ?? c.loopTime) : ""}:${c.comment}`;
let tracks = 0, hotOk = 0, memOk = 0;
for (const c of new DeviceLibrary(dbDir).getContents()) {
  const e = byTitle.get(c.title.toLowerCase());
  if (!e) continue;
  tracks++;
  const ours = convertCues((e.CUE_V2 ?? []).filter((q: any) => q.TYPE !== "4")
    .map((q: any) => ({ type: +q.TYPE, hotcue: +q.HOTCUE, start: +q.START, len: +q.LEN, name: String(q.NAME) })));
  const ext = Anlz.load(join(root, c.analysisPath.replace(/DAT$/, "EXT")));
  const theirsHot = (ext.getExtendedHotCues()?.cues ?? []).map(key).sort();
  const theirsMem = (ext.getExtendedMemoryCues()?.cues ?? []).map((q) => key({ ...q, hotCue: 0 })).sort();
  const oursHot = ours.hot.map(key).sort(), oursMem = ours.memory.map(key).sort();
  const h = JSON.stringify(oursHot) === JSON.stringify(theirsHot), m = JSON.stringify(oursMem) === JSON.stringify(theirsMem);
  hotOk += +h; memOk += +m;
  if (!h || !m) console.log(`✗ ${c.title}\n   hot ours ${oursHot.join(" | ")}\n   hot rb   ${theirsHot.join(" | ")}\n   mem ours ${oursMem.join(" | ")}\n   mem rb   ${theirsMem.join(" | ")}`);
}
console.log(`\n${tracks} tracks: hot cues match ${hotOk}/${tracks}, memory cues match ${memOk}/${tracks}`);
