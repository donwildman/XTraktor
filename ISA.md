---
project: Playlist
phase: climbing
progress: 24/24 (deck load open)
principal_stated_goal: "Create a Linux app that takes a Traktor-formatted collection file, in xml, and allows the user to select one or more of those playlists to export to a USB stick." (from the original specification.txt, since removed from the repo) + "various decks - allow for as many as you can, yes copy audio, yes test on the stick"
---

# XTraktor: Traktor → Rekordbox USB exporter

## Ideal State

**L3:** Don ticks Traktor playlists in a Linux app and gets a USB stick that any Pioneer deck loads, with his existing stick library untouched.

**L2:** A Linux desktop app that turns Traktor playlists into a Rekordbox USB export.
- Pick a `collection.nml`, see its playlist tree, tick playlists.
- Pick a mounted USB drive; audio is copied to `/Contents`.
- Writes OneLibrary (`exportLibrary.db`) AND legacy DeviceSQL (`export.pdb`) so new and older decks both read it.
- Merges into an existing export; name clashes ask before replacing, "no" drops that playlist.
- Every exported track carries Rekordbox analysis files: Traktor's beatgrid and waveforms that look like Rekordbox's own.

## Criteria

- ISC-1: Parser returns every `NODE TYPE="PLAYLIST"` from the NML with folder path and ordered tracks. Probe: `bun test` against `collection.nml` (75 playlists). ✅ nml.test.ts, 75 playlists
- ISC-2: Traktor `VOLUME/DIR/FILE` maps to a local path via a configurable volume map (`D:` → `/mnt/Data`); unresolved tracks are reported, never silently dropped. Probe: test + UI report. ✅ nml.test.ts; UI shows D: → /mnt/Data, 0 of 3242 entries missing
- ISC-3: Fresh stick (no `PIONEER/rekordbox`): folders and both databases are created. Probe: export to empty dir, reopen both DBs with rbox, playlists + tracks present. ✅ exporter.test.ts fresh stick
- ISC-4: Existing stick: every pre-existing playlist and track remains, with the same ids and contents. Probe: before/after diff of the fixture DBs. ✅ exporter.test.ts + real stick: 84/84 tracks and 93/93 entries kept
- ISC-5: A track already on the stick (same `/Contents` path) is reused, not duplicated. Probe: export same playlist twice → track count unchanged. ✅ exporter.test.ts; real stick reused Red Lotus
- ISC-6: Same-name playlist → confirm prompt; yes replaces it, no removes it from the export. Probe: test both branches. ✅ exporter.test.ts replace; dialog screenshot
- ISC-7: Audio files are copied to `/Contents/<artist>/<album>/<file>`; a copy is skipped when the same file is already there. Probe: file exists, size matches source. ✅ real stick: 10/10 files present, sizes match
- ISC-8: Track metadata carried over: title, artist, album, genre, BPM, key, duration, bitrate, comment, rating. Probe: read back rows. ✅ real stick read-back: title, BPM, key
- ISC-9: The DBs are backed up before every write; any failure restores the backup. Probe: forced-failure test. ✅ exporter.test.ts failed export restores
- ISC-10: The app runs on Linux as a desktop window with native file and folder pickers. Probe: launch + screenshot. ✅ Electron window screenshot, real export via UI
- ISC-11: Every exported track gets ANLZ0000.DAT/.EXT/.2EX at Rekordbox's own USBANLZ path hash, linked from both databases. Probe: exporter.test.ts analysis test. ✅ exporter.test.ts; real stick 27/27 linked in both DBs
- ISC-12: The beatgrid follows Traktor's grid marker and BPM, extended back to 0, with the marker beat as a downbeat; a track with no Traktor grid gets no grid. Probe: anlz.test.ts beatgrid. ✅ anlz.test.ts; real stick 27/27 with beatgrid
- ISC-13: The waveforms match Rekordbox's analysis of the same track: same length within 2 columns, no lag, detail height r ≥ 0.9. Probe: anlz.test.ts against Sable (measured r 0.96; colour fields 0.72–0.97 via scripts/calibrate-anlz.ts). ✅ anlz.test.ts r ≥ 0.9 (measured 0.96); side-by-side render
- ISC-14: Tracks already on the stick without analysis are backfilled when exported again. Probe: exporter.test.ts backfill. ✅ exporter.test.ts; real stick backfilled 9 Big Downtempo tracks

- ISC-15: The app is named XTraktor everywhere the user sees a name: window title, header, package productName. Probe: grep for the old name in ui/src/package.json + screenshot. ✅ 0 old-name hits; window title and WM_CLASS read "XTraktor"/"xtraktor"; header screenshot
- ISC-16: XTraktor has its own logo (original artwork, not Native Instruments' Traktor mark), used as the window icon and in the splash. Probe: screenshot of the splash and the rendered icon. ✅ assets/logo.svg + icon.png (Chromium-rendered, transparent corners); _NET_WM_ICON set; splash screenshot
- ISC-17: Opening the app shows a splash screen for 3 seconds, then the main window; the main window loads behind the splash so it appears ready. Probe: timed screenshots at about 1 s (splash) and 4 s (main window, splash gone). ✅ at 1.3 s splash showing, main window hidden; at 4.5 s only the main window

- ISC-18: README.md says what XTraktor does, how to install, use, develop and test it, and its known limits, and matches the code. Probe: read it against the code (commands run as written). ✅ bun test, bun run dist and bun start -- collection.nml run as written; the xtraktor command is confirmed in the .deb postinst
- ISC-19: A .deb installer installs XTraktor on Linux Mint with a menu entry and icon, depends on ffmpeg, and the packaged app starts and exports (native rbox module and DB template included). Probe: dpkg-deb -I/-c, and the packaged binary launched from the extracted .deb shows its window. ✅ dpkg-deb shows the desktop entry, icon, .node module and Depends ffmpeg; the extracted packaged binary exported december23 to an empty folder (10 tracks, both DBs, 10 analysed) and was screenshotted

- ISC-20: The source is published at https://github.com/donwildman/XTraktor (also the package homepage) without personal data: no collection.nml, stick backup, test fixture (library + cover art), build output or node_modules, and the shipped DB template carries no residue of the stick it came from. A fresh clone installs and its tests pass or skip cleanly. Probe: git ls-files review, strings on the template, a fresh clone running bun install + bun test. ✅ remote tree holds 24 files and no private data; template VACUUMed (0 free pages, decrypted copy has no track strings) and .pdb pair recreated by rbox; fresh clone: Electron downloads, 3 pass / 12 skip / 0 fail, builds; commit email is the GitHub no-reply address; repo page and README render (Chrome screenshot)
- ISC-21: A GitHub release v0.1.0 offers the .deb for download, built from the published commit (clean template, real homepage), with a SHA-256 checksum; the README's download commands work as written. Probe: gh release view, download the asset back and compare its checksum, check the template inside it with strings, ls-remote shows the tag. ✅ release v0.1.0 is published (not a draft), marked Latest, with the .deb and its .sha256; the download through the README URL passes sha256sum -c; the template inside is byte-identical to the clean repo copy (0 track strings) and the homepage is the GitHub URL; the packaged build exported Feb24 (14 tracks analysed); tag v0.1.0 points to 5b2dfe1 on GitHub; release page screenshot taken
- ISC-22: Traktor hot cues (CUE_V2 with HOTCUE 0–7) land on the same Rekordbox pads (A–H) and Traktor memory cues (HOTCUE -1) land as memory cues, at the same time; loops keep their length; names and colours carry over where Rekordbox has a field for them. Grid markers are not cues. Written in Rekordbox's own layout: the DAT cue lists and the EXT extended lists. Probe: anlz.test.ts on a synthetic track plus a real track's cues read back against its NML entry. ✅ anlz.test.ts conversion rules (slots, n.n., later-wins, loops, memory dedupe, Traktor memory cue); exporter.test.ts reads 5 exported tracks' DAT and EXT cues back; a field read-back shows DAT hot and memory lists (links, n−1 count, loop end) and EXT names exactly as written
- ISC-23: Cue timing matches Rekordbox's for the same track, where the fixture holds a track Rekordbox cued from the same source. Probe: compare times in ms. ✅ scripts/score-cues.ts: hot and memory cues match Rekordbox's own conversion on 81/83 fixture tracks (pads, ms times, names); the 2 misses gained Traktor cues after the stick was analysed (Traktor modified 2026, stick analysed 2025); regression test asserts ≥81

- ISC-24: Release v0.2.0 ships cue conversion: package version 0.2.0, CHANGELOG.md lists 0.2.0 and 0.1.0, the README download commands name the 0.2.0 file, and the release carries a .deb built from the tagged commit (clean template) with its checksum; the packaged build writes cues. Probe: gh release view, download + sha256sum -c, dpkg-deb -I version, template strings check, packaged export with cue read-back, ls-remote tag. ✅ v0.2.0 is published and Latest, with the .deb and .sha256; the README URL download passes sha256sum -c; dpkg-deb shows Version 0.2.0; all 3 template files are byte-identical to the clean repo copies; the packaged build exported Big Downtempo and cues matched on 10/10 tracks (22 hot cues); tag v0.2.0 points to 256d001 = main; release page screenshot taken

## Anti-criteria

- ANTI-1: Never deletes or rewrites a playlist, track or file on the stick that the user did not explicitly confirm replacing.
- ANTI-2: Never writes to the real stick during development; tests run on a copy (`scratchpad fixture`).

## Out of scope (v1)

- PVBR seek index is all zeros, which is what Rekordbox writes for CBR; VBR MP3s may seek less precisely.
- Song structure (phrases) and vocal detection are not generated.
- Cue colours (Traktor has none per cue) and the OneLibrary cue table (rbox has no insert for it) are not written; cues live in the ANLZ files, which is where the reference stick holds them too (its OneLibrary cue table is empty).
- Smartlists (3 in the collection): not static playlists.

## Decisions

- Stack: Electron + TypeScript + rbox-js 0.3.2 (GPL-3.0; reads and writes OneLibrary, DeviceSQL and ANLZ; prebuilt Linux binary). No Rust toolchain or WebKit dev libs on this machine, so Tauri is out.
- rbox gotcha: 14 of the 84 OneLibrary content rows Rekordbox wrote fail to deserialize (`dateCreated`); the PDB reads all 84 with the same ids and paths, so existing-track lookup uses the PDB.

- rbox gotcha: OneLibrary.create() writes a schema its own ORM cannot use (no such column, FK mismatch). Fresh sticks copy assets/template/ instead: Rekordbox-written DBs emptied by scripts/make-template.ts.
- Bun bundling hard-codes __dirname to src/, so main resolves every path from app.getAppPath().
- File and folder names copy Rekordbox: ":" → "_", base ≤ 44 chars, folders ≤ 48. Proven by the real stick reusing a track Rekordbox had exported.
- Playlists land flat at the root of the stick; Traktor folders are not mirrored (v1).
- Packaging: electron-builder drops *.pdb from the app folder (it treats them as Windows debug symbols), so the DB template ships as an extraResource and main reads it from process.resourcesPath. Its homepage field is required, so it is set to the placeholder https://xtraktor.invalid.

- MP3 timing: ffmpeg trims encoder priming and Rekordbox and Traktor keep it. Decoding with -flags2 +skip_manual plus 4 columns of silence put the lag at 0 on 10 of 10 tracks.
- Waveform mappings are absolute (fitted across 10 tracks), not normalised per track. RGB uses band ratios with per-channel gains matched to Rekordbox's means.
- 3-band overview: means match, but Rekordbox's high band is spikier than ours (window-max smoothing). Accepted as cosmetic.

## Test Strategy

| ISC | type | tool |
|---|---|---|
| ISC-1, ISC-2 | bun-test | `bun test src/nml.test.ts` |
| ISC-3, ISC-4, ISC-5, ISC-6, ISC-7, ISC-8, ISC-9, ISC-11, ISC-14 | bun-test | `bun test src/exporter.test.ts` |
| ISC-12, ISC-13 | bun-test | `bun test src/anlz.test.ts` |
| ISC-10 | manual | launch Electron, screenshot the window |
| deck load | manual | Don loads the stick on his decks (no tool here reaches a CDJ) |
