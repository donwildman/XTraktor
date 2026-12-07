<p align="center"><img src="assets/icon.png" width="128" alt="XTraktor logo"></p>

<h1 align="center">XTraktor</h1>

<p align="center">Traktor playlists to a Rekordbox USB stick, on Linux, Windows and macOS.</p>

XTraktor reads your Traktor `collection.nml`, shows its playlists, and exports the ones you tick to a USB stick that Pioneer decks can play. It writes the Rekordbox device library in both formats, so newer and older players can read the same stick:

| Format | Files | Read by |
|---|---|---|
| OneLibrary | `PIONEER/rekordbox/exportLibrary.db` | CDJ-3000X, OPUS-QUAD, XDJ-AZ and other OneLibrary devices |
| Device Library | `PIONEER/rekordbox/export.pdb` + `exportExt.pdb` | CDJ-2000NXS2, CDJ-3000, XDJ and older Pioneer players |

Each exported track also gets Rekordbox analysis files with Traktor's beatgrid, hot cues and memory cues, and waveforms (overview, blue, RGB and 3-band), so the decks show a waveform and your cues without analysing anything.

## Features

- Opens a Traktor collection and lists its playlists, grouped by Traktor folder, with a filter and per-playlist track counts.
- Finds your music from Traktor's drive letters automatically. On Linux it maps them to mount points (for example `D:` to `/mnt/Data`); on Windows it uses the same drive, or another drive letter if the collection came from a different PC. Click a mapping to change it, and any track that can't be found is counted and shown, never silently dropped.
- Copies the audio to `Contents/<Artist>/<Album>/` on the stick, using the same naming Rekordbox uses (`:` becomes `_`, file names are capped at 44 characters and folders at 48).
- Adds to an existing Rekordbox export without touching what is already there. A track already on the stick is reused, not copied twice.
- If a playlist with the same name is already on the stick, it asks whether to replace it. Answer no and that playlist is left out of the export.
- Backs up the stick's databases before every export and restores them if anything fails.
- Writes analysis files (`ANLZ0000.DAT`, `.EXT`, `.2EX`) at Rekordbox's own `PIONEER/USBANLZ` paths. Exporting again fills them in for any track on the stick that has none.
- Converts Traktor cues the way Rekordbox does when it imports a Traktor collection: hot cue 1–8 become pads A–H, loops keep their length, cue names carry over (Traktor's unnamed "n.n." becomes "Cue 2" and so on), and every hot cue is also a memory cue. Traktor memory cues stay memory cues. On a Rekordbox-converted reference stick this matches Rekordbox's cues exactly on every track whose cues hadn't changed since (81 of 83).

## Install

### Linux

On Linux Mint, Ubuntu or Debian (x64), download the `.deb` from the [latest release](https://github.com/donwildman/XTraktor/releases/latest) and install it:

```sh
wget https://github.com/donwildman/XTraktor/releases/download/v0.4.0/xtraktor_0.4.0_amd64.deb
sudo apt install ./xtraktor_0.4.0_amd64.deb
```

Without a terminal: download `xtraktor_0.4.0_amd64.deb` from the [release page](https://github.com/donwildman/XTraktor/releases/latest), double-click it in your file manager, and click **Install** in the package installer that opens.

To check the download, get `xtraktor_0.4.0_amd64.deb.sha256` from the same page and run `sha256sum -c xtraktor_0.4.0_amd64.deb.sha256` in the folder holding both files.

Or build it from source:

```sh
git clone https://github.com/donwildman/XTraktor.git && cd XTraktor
bun install && bun run dist
sudo apt install ./release/xtraktor_0.4.0_amd64.deb
```

Either way, this installs XTraktor to `/opt/XTraktor`, adds it to the menu under Sound & Video, and installs `ffmpeg` if it is missing. Run it from the menu or with `xtraktor`. To remove it: `sudo apt remove xtraktor`.

### Windows

Requires Windows 10 or 11 (x64) and [ffmpeg](https://ffmpeg.org/download.html), which is not included in the installer.

**1. Install ffmpeg.** XTraktor uses it to read your audio for the waveforms. The easiest way is winget, which comes with Windows 10 and 11. Open **Terminal** (or PowerShell) and run:

```powershell
winget install ffmpeg
```

Then close the terminal, open a new one, and check it works with `ffmpeg -version`.

Without winget: download a Windows build linked from [ffmpeg.org/download.html](https://ffmpeg.org/download.html) (for example the "release essentials" zip from gyan.dev), extract it to a folder such as `C:\ffmpeg`, and add its `bin` folder (`C:\ffmpeg\bin`) to your PATH: Start → *Edit environment variables for your account* → select **Path** → **Edit** → **New** → paste the folder → **OK**.

If XTraktor can't find ffmpeg it says so when it starts. Restart XTraktor after installing it.

**2. Install XTraktor.** Download `XTraktor-Setup-0.4.0.exe` from the [latest release](https://github.com/donwildman/XTraktor/releases/latest) and run it. To check the download, get `XTraktor-Setup-0.4.0.exe.sha256` from the same page and compare it with the output of `Get-FileHash XTraktor-Setup-0.4.0.exe` in PowerShell. The installer isn't code-signed, so Windows SmartScreen may warn about it: click **More info**, then **Run anyway**. It installs for your user only (no administrator rights needed) and adds Start menu and desktop shortcuts. To remove it: *Settings → Apps → Installed apps → XTraktor → Uninstall*.

Or build it from source (needs [Bun](https://bun.sh) and [Git](https://git-scm.com)):

```powershell
git clone https://github.com/donwildman/XTraktor.git; cd XTraktor
bun install; bun run dist:win
.\release\XTraktor-Setup-0.4.0.exe
```

### macOS

Requires macOS 11 or later, on Apple Silicon or Intel, and [ffmpeg](https://ffmpeg.org/download.html). The easiest way to get ffmpeg is [Homebrew](https://brew.sh): open **Terminal** and run `brew install ffmpeg`. If XTraktor can't find ffmpeg it says so when it starts.

Download `XTraktor-0.4.0-arm64.dmg` (Apple Silicon) or `XTraktor-0.4.0-x64.dmg` (Intel) from the [latest release](https://github.com/donwildman/XTraktor/releases/latest), open it and drag XTraktor to Applications. To check the download, run `shasum -a 256 -c XTraktor-0.4.0-arm64.dmg.sha256` with both files in the same folder.

Or build it from source (needs [Bun](https://bun.sh)):

```sh
git clone https://github.com/donwildman/XTraktor.git && cd XTraktor
bun install && bun run dist:mac
open release/XTraktor-0.4.0-arm64.dmg   # or XTraktor-0.4.0-x64.dmg on an Intel Mac
```

The app isn't signed with an Apple developer ID, so the first time you open it, right-click it in Applications and choose **Open**, then **Open** again. A downloaded copy may instead be blocked as "damaged"; run `xattr -dr com.apple.quarantine /Applications/XTraktor.app` once to allow it.

On a Mac, Traktor's volume names map to the startup disk or to `/Volumes/<name>`, and USB sticks are listed from `/Volumes`. After each export XTraktor removes the `._` files macOS leaves on FAT32 sticks.

## Use

1. Click **Open Traktor collection…** and choose your `collection.nml` (in Traktor: *File → Export Collection*, or the one in Traktor's root folder, on Windows usually `Documents\Native Instruments\Traktor <version>`). On Linux you can also start the app with a path: `xtraktor ~/collection.nml`.
2. Check the drive mappings in the header. They should point to where Traktor's music folder lives on this machine.
3. Tick the playlists you want. Ticking a folder ticks every playlist in it.
4. Choose the USB stick in the drive list. Removable drives are listed first (on Windows, other drives except the system drive follow, for external hard drives), and **Other folder…** picks any folder.
5. Click **Export**. The status line reports playlists, new tracks, files copied and tracks analysed.

Eject the stick properly before you unplug it (on Windows: right-click the drive in File Explorer → **Eject**).

## How it works

```
collection.nml ──► parser (src/nml.ts) ──► playlists + tracks + Traktor beatgrid
                                              │
USB stick ◄── exporter (src/exporter.ts) ◄────┤  copies audio, writes OneLibrary + .pdb
          ◄── analysis (src/anlz.ts)     ◄────┘  ffmpeg decode → beatgrid + waveforms
```

- Reading and writing the Rekordbox files goes through [rbox](https://github.com/dylanljones/rbox) (`rbox-js` 0.3.2).
- A blank stick gets empty databases copied from `assets/template/`, which are Rekordbox-written files with every row removed. rbox's own `create()` writes a OneLibrary schema it cannot read back.
- The waveforms are fitted to Rekordbox's own analysis of 10 tracks, with zero time offset. The detail waveform scores a correlation of 0.96 against Rekordbox's on the reference track. `scripts/calibrate-anlz.ts` re-runs that comparison.

## Known limits

- Cue colours are not carried over (Traktor colours cues by type and has no per-cue colour), so the decks show their default colour. Fade-in, fade-out and load cues have no Rekordbox equivalent and become ordinary cues.
- Cues are written to the analysis files only. Tracks already on a stick keep the analysis they have, so tracks exported before cue support have no cues until they are exported to a fresh stick.
- Playlists are written flat at the top level of the stick, not inside Traktor's folders. Smartlists are not exported.
- The beatgrid has a constant tempo, from Traktor's first grid marker and BPM.
- Phrase analysis (song structure) and vocal detection are not generated.
- The VBR seek index is all zeros, which is what Rekordbox writes for constant-bitrate MP3s. Seeking in variable-bitrate MP3s may be less precise.
- The waveform timing is calibrated for MP3; other formats have not been measured.
- Tested against a Rekordbox-made stick and read back with rbox. It has not yet been tested on CDJ hardware.

## Development

Requires [Bun](https://bun.sh) and `ffmpeg` on your PATH.

```sh
bun install          # dependencies
bun start            # build and run the app (bun start -- path/to/collection.nml to open one)
bun test             # parser, exporter and analysis tests
bun run dist         # build the .deb into release/ (on Linux)
bun run dist:mac     # build the Apple Silicon and Intel .dmg and .zip into release/ (on macOS)
bun run dist:win     # build the Windows installer into release/ (on Windows)
```

| Path | What it is |
|---|---|
| `src/nml.ts` | Traktor NML parser: playlists, tracks, key (Camelot), grid marker, drive mapping |
| `src/exporter.ts` | Writes OneLibrary + Device Library, copies audio, handles merging, replacing and rollback |
| `src/anlz.ts` | Analysis files: ffmpeg decode, beatgrid, all waveform sections |
| `src/main.ts`, `src/preload.ts`, `ui/` | Electron app: splash screen, main window |
| `assets/` | Logo (`logo.svg`, `icon.png`) and the empty database template |
| `scripts/make-template.ts` | Rebuilds the template from a real Rekordbox export |
| `scripts/calibrate-anlz.ts` | Scores our waveforms against Rekordbox's for one track |
| `scripts/score-cues.ts` | Scores our cue conversion against Rekordbox's on a Rekordbox-made stick |
| `scripts/render-icon.ts` | Renders `logo.svg` to `icon.png` with Electron's Chromium |
| `test/fixture/` | A copy of a Rekordbox-made stick's databases and analysis files, used by the tests |

Most tests need private data that is not in the repo: a Traktor `collection.nml` in the project root, its audio, and `test/fixture/` (a copy of a Rekordbox-made stick's `PIONEER` folder). Without them those tests are skipped, so a fresh clone reports 4 passed and 14 skipped. The tests only ever write to temporary copies, never to a real stick.

The empty database template in `assets/template/` was VACUUMed after its rows were removed, so it carries nothing from the stick it was built from. Re-run that step if you rebuild it with `scripts/make-template.ts`.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for what changed in each release.

## License

GPL-3.0-only, the same licence as rbox. XTraktor is not affiliated with Native Instruments, Pioneer DJ or AlphaTheta. Traktor and Rekordbox are their owners' trademarks.
